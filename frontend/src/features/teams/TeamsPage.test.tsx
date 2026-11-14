import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TeamsPage } from './TeamsPage';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Team } from '../../api/teams';
import controls from '../../styles/controls.module.css';

function team(
  name: string,
  leaderEmail = 'lead@example.com',
  memberCount = 1,
  leaderName = 'Lead',
): Team {
  return {
    id: `id-${name}`,
    name,
    board: { id: `board-${name}`, name, schedule: null },
    leader: { id: `leader-${name}`, email: leaderEmail, display_name: leaderName },
    member_count: memberCount,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

/** The error body shape the API uses: a code to translate, English for a dev. */
function fieldError(code: string, message: string, status = 409, field = 'name') {
  return jsonResponse({ errors: [{ field, code, message }] }, status);
}

/** Open the registration section, fill in both fields and submit, in whichever language is active. */
async function register(catalogue: typeof en | typeof pl, name: string, leaderEmail: string) {
  await userEvent.click(screen.getByRole('button', { name: catalogue.teams.register }));
  const section = within(screen.getByRole('region', { name: catalogue.teams.register }));
  await userEvent.type(section.getByLabelText(catalogue.teams.nameLabel), name);
  await userEvent.type(section.getByLabelText(catalogue.teams.leaderEmailLabel), leaderEmail);
  await userEvent.click(section.getByRole('button', { name: catalogue.teams.registerSubmit }));
}

const DUPLICATE_MESSAGE = "A team named 'Platform' already exists.";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('TeamsPage in English', () => {
  it('renders the teams in the order the API returned them', async () => {
    fetchMock.mockResolvedValue(jsonResponse([team('alpha'), team('Platform'), team('Quality')]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });

    const items = await screen.findAllByRole('listitem');
    expect(items.map((item) => within(item).getByText(/ — board: /).textContent)).toEqual([
      'alpha — board: alpha',
      'Platform — board: Platform',
      'Quality — board: Quality',
    ]);
  });

  it("shows each team's leader, member count and a link to its members page", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([team('Platform', 'anna@example.com', 3, 'Anna Nowak')]),
    );

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });

    const item = await screen.findByRole('listitem');
    expect(item).toHaveTextContent('leader: Anna Nowak');
    expect(item).toHaveTextContent('Members: 3');
    expect(within(item).getByRole('link', { name: 'Members of Platform' })).toHaveAttribute(
      'href',
      '/teams/id-Platform/members',
    );
  });

  // Scenario: The team list links to a team's projects and products (projects-and-products).
  it('links each team to its projects and products, after Board, Meetings and Members', async () => {
    fetchMock.mockResolvedValue(jsonResponse([team('Platform')]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });

    const item = await screen.findByRole('listitem');
    expect(
      within(item)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Board', 'Meetings', 'Members', 'Projects and products']);
    expect(
      within(item).getByRole('link', { name: 'Projects and products of Platform' }),
    ).toHaveAttribute('href', '/teams/id-Platform/projects-and-products');
  });

  it("shows each team's schedule, or that it has none, and a link to its meetings", async () => {
    const scheduled = {
      ...team('Alpha'),
      board: { id: 'b-a', name: 'Alpha', schedule: { weekday: 3, time: '13:00' } },
    };
    fetchMock.mockResolvedValue(jsonResponse([scheduled, team('Beta')]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });

    const [alpha, beta] = await screen.findAllByRole('listitem');
    expect(alpha).toHaveTextContent('meets Wednesday at 13:00');
    expect(beta).toHaveTextContent('no schedule');
    expect(within(alpha!).getByRole('link', { name: 'Meetings of Alpha' })).toHaveAttribute(
      'href',
      '/teams/id-Alpha/meetings',
    );
    expect(within(alpha!).getByRole('link', { name: 'Board of Alpha' })).toHaveAttribute(
      'href',
      '/teams/id-Alpha',
    );
  });

  it('reports when no teams are registered yet', async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });

    expect(await screen.findByText(en.teams.empty)).toBeInTheDocument();
  });

  it('reports when the list could not be loaded', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ errors: [] }, 500));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });

    expect(await screen.findByText(en.teams.loadFailed)).toBeInTheDocument();
  });

  it('shows a newly registered team without a manual reload', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse(team('Platform'), 201))
      .mockResolvedValue(jsonResponse([team('Platform')]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByText(en.teams.empty);

    await register(en, 'Platform', 'lead@example.com');

    expect(await screen.findByRole('listitem')).toHaveTextContent('Platform — board: Platform');
  });
});

describe('Members are managed from the team page', () => {
  it('A team is registered with its leader from the page', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(
        jsonResponse(team('Platform', 'jan.kowalski@example.com', 1, 'Jan Kowalski'), 201),
      )
      .mockResolvedValue(
        jsonResponse([team('Platform', 'jan.kowalski@example.com', 1, 'Jan Kowalski')]),
      );

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByText(en.teams.empty);

    await register(en, 'Platform', 'jan.kowalski@example.com');

    const item = await screen.findByRole('listitem');
    expect(item).toHaveTextContent('leader: Jan Kowalski');
    expect(item).not.toHaveTextContent('jan.kowalski@example.com');
    expect(item).toHaveTextContent('Members: 1');
    // Registered: the section has closed.
    expect(screen.queryByRole('region', { name: en.teams.register })).not.toBeInTheDocument();

    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      name: 'Platform',
      leader_email: 'jan.kowalski@example.com',
    });
  });

  it('A rejected leader email is shown on its field', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValue(
        fieldError('employee_email.invalid', 'Not an email address.', 422, 'leader_email'),
      );

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByText(en.teams.empty);

    await register(en, 'Platform', 'not-an-email');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(en.errors['employee_email.invalid']);
    const leaderEmail = screen.getByLabelText(en.teams.leaderEmailLabel);
    expect(leaderEmail).toHaveAttribute('aria-invalid', 'true');
    expect(leaderEmail).toHaveAttribute('aria-describedby', alert.id);
    // The name was fine: it is kept, and not marked as the problem.
    const name = screen.getByLabelText(en.teams.nameLabel);
    expect(name).toHaveValue('Platform');
    expect(name).toHaveAttribute('aria-invalid', 'false');
  });
});

describe('A team is registered from a section of the teams page', () => {
  it('The form is hidden until asked for', async () => {
    fetchMock.mockResolvedValue(jsonResponse([team('Platform')]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByRole('listitem');

    const button = screen.getByRole('button', { name: en.teams.register });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText(en.teams.nameLabel)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(en.teams.leaderEmailLabel)).not.toBeInTheDocument();
  });

  it('The form opens in the page', async () => {
    fetchMock.mockResolvedValue(jsonResponse([team('Platform')]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByRole('listitem');
    const button = screen.getByRole('button', { name: en.teams.register });
    await userEvent.click(button);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const section = screen.getByRole('region', { name: en.teams.register });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-controls', section.id);
    expect(within(section).getByLabelText(en.teams.leaderEmailLabel)).toBeInTheDocument();
    expect(within(section).getByLabelText(en.teams.nameLabel)).toHaveFocus();
    // The list stays in view beside the form.
    expect(screen.getByRole('listitem')).toHaveTextContent('Platform');
  });

  it('A team is registered from the section', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse(team('Platform'), 201))
      .mockResolvedValue(jsonResponse([team('Platform')]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByText(en.teams.empty);

    await register(en, 'Platform', 'lead@example.com');

    expect(await screen.findByRole('listitem')).toHaveTextContent('Platform — board: Platform');
    expect(screen.queryByRole('region', { name: en.teams.register })).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: en.teams.register });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('A rejection keeps the section open', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse([team('Platform')]))
      .mockResolvedValue(fieldError('team_name.duplicate', DUPLICATE_MESSAGE));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByRole('listitem');

    await register(en, 'Platform', 'lead@example.com');

    const section = within(screen.getByRole('region', { name: en.teams.register }));
    expect(await section.findByRole('alert')).toHaveTextContent(en.errors['team_name.duplicate']);
    expect(section.getByLabelText(en.teams.nameLabel)).toHaveValue('Platform');
    expect(section.getByLabelText(en.teams.leaderEmailLabel)).toHaveValue('lead@example.com');
    expect(screen.getByRole('button', { name: en.teams.register })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('Cancelling closes the section', async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByText(en.teams.empty);
    const button = screen.getByRole('button', { name: en.teams.register });

    // Cancel.
    await userEvent.click(button);
    await userEvent.type(screen.getByLabelText(en.teams.nameLabel), 'Platform');
    await userEvent.click(screen.getByRole('button', { name: en.teams.cancel }));
    expect(screen.queryByRole('region', { name: en.teams.register })).not.toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();

    // Escape, which also discards what was typed.
    await userEvent.click(button);
    expect(screen.getByLabelText(en.teams.nameLabel)).toHaveValue('');
    await userEvent.type(screen.getByLabelText(en.teams.nameLabel), 'Platform');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: en.teams.register })).not.toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();

    // Only the list was ever fetched: nothing was registered.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('Register team is a disclosure', () => {
  it('A disclosure is filled while it is open', async () => {
    // specs/appearance/spec.md. controls.button fills under aria-expanded, so
    // the state it announces is the state it shows.
    fetchMock.mockResolvedValue(jsonResponse([team('Platform')]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByRole('listitem');
    const button = screen.getByRole('button', { name: en.teams.register });
    expect(button).toHaveClass(controls.default!);
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(button);
    expect(button).toHaveClass(controls.default!);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(button);
    expect(button).toHaveClass(controls.default!);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: en.teams.register })).not.toBeInTheDocument();
  });

  it("makes the section's submit the default and Cancel an ordinary button", async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByText(en.teams.empty);
    await userEvent.click(screen.getByRole('button', { name: en.teams.register }));

    const section = within(screen.getByRole('region', { name: en.teams.register }));
    expect(section.getByRole('button', { name: en.teams.registerSubmit })).toHaveClass(
      controls.default!,
    );
    const cancel = section.getByRole('button', { name: en.teams.cancel });
    expect(cancel).toHaveClass(controls.button!);
    expect(cancel).not.toHaveClass(controls.default!);
  });
});

describe('TeamsPage in Polish', () => {
  it('renders every string in Polish', async () => {
    fetchMock.mockResolvedValue(jsonResponse([team('Platform')]));

    await renderWithLanguage(<TeamsPage />, 'pl', { auth: { isAdmin: true } });

    // A team name is data, not text to translate, but the label around it is.
    const item = await screen.findByRole('listitem');
    expect(item).toHaveTextContent('Platform — tablica: Platform');
    expect(item).toHaveTextContent('lider zespołu: Lead');
    expect(item).toHaveTextContent('Liczba członków: 1');
    expect(within(item).getByRole('link', { name: 'Członkowie zespołu Platform' })).toBeVisible();
    expect(within(item).getByRole('link', { name: 'Spotkania zespołu Platform' })).toBeVisible();
    expect(item).toHaveTextContent('brak harmonogramu');
    expect(screen.getByRole('heading', { name: pl.teams.heading })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: pl.teams.register }));
    expect(screen.getByLabelText(pl.teams.nameLabel)).toBeInTheDocument();
    expect(screen.getByLabelText(pl.teams.leaderEmailLabel)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: pl.teams.registerSubmit })).toBeInTheDocument();
    expect(screen.queryByText(en.teams.heading)).not.toBeInTheDocument();
  });

  it('reports an empty list in Polish', async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));

    await renderWithLanguage(<TeamsPage />, 'pl', { auth: { isAdmin: true } });

    expect(await screen.findByText(pl.teams.empty)).toBeInTheDocument();
  });

  it('reports a failed load in Polish', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ errors: [] }, 500));

    await renderWithLanguage(<TeamsPage />, 'pl', { auth: { isAdmin: true } });

    expect(await screen.findByText(pl.teams.loadFailed)).toBeInTheDocument();
  });
});

describe('an error the API reports against a field', () => {
  it('is shown in English, using our wording and not the API text', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValue(fieldError('team_name.duplicate', DUPLICATE_MESSAGE));

    await renderWithLanguage(<TeamsPage />, 'en', { auth: { isAdmin: true } });
    await screen.findByText(en.teams.empty);

    await register(en, 'Platform', 'lead@example.com');

    expect(await screen.findByRole('alert')).toHaveTextContent(en.errors['team_name.duplicate']);
    expect(screen.queryByText(DUPLICATE_MESSAGE)).not.toBeInTheDocument();
    expect(screen.getByLabelText(en.teams.nameLabel)).toHaveAttribute('aria-invalid', 'true');
  });

  it('is shown in Polish, and the API English text appears nowhere', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValue(fieldError('team_name.duplicate', DUPLICATE_MESSAGE));

    await renderWithLanguage(<TeamsPage />, 'pl', { auth: { isAdmin: true } });
    await screen.findByText(pl.teams.empty);

    await register(pl, 'Platform', 'lead@example.com');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(pl.errors['team_name.duplicate']);
    expect(document.body.textContent).not.toContain(DUPLICATE_MESSAGE);
    expect(document.body.textContent).not.toContain(en.errors['team_name.duplicate']);
  });

  it('falls back to a generic message in the active language for an unknown code', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValue(fieldError('team_name.cursed', 'A reason this build never heard of.'));

    await renderWithLanguage(<TeamsPage />, 'pl', { auth: { isAdmin: true } });
    await screen.findByText(pl.teams.empty);

    await register(pl, 'Platform', 'lead@example.com');

    expect(await screen.findByRole('alert')).toHaveTextContent(pl.errors.generic);
    expect(document.body.textContent).not.toContain('A reason this build never heard of.');
    // The error is still attributed to the field the API named.
    expect(screen.getByLabelText(pl.teams.nameLabel)).toHaveAttribute('aria-invalid', 'true');
  });
});
