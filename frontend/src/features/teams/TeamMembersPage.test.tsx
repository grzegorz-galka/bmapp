/**
 * The members page. One test per scenario of "Members are managed from the
 * team page" in specs/team-membership/spec.md that concerns this page; the
 * two registration scenarios are in TeamsPage.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { TeamMembersPage } from './TeamMembersPage';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';
import type { Member, TeamDetail } from '../../api/teams';
import type { EmployeeSuggestion } from '../../api/employees';
import controls from '../../styles/controls.module.css';

const TEAM_ID = 'team-1';
const LEADER = member('anna@example.com', true);
const BARTEK = member('bartek@example.com');
const CELINA = member('celina@example.com');
const DORA = member('dora@example.com', false, true);

/** Named as the API names someone with nothing stored: from the email. */
function nameFrom(email: string): string {
  const local = email.split('@')[0] ?? email;
  return local.charAt(0).toUpperCase() + local.slice(1);
}

function member(email: string, isLeader = false, isDeputy = false): Member {
  return {
    employee_id: `emp-${email.split('@')[0]}`,
    email,
    display_name: nameFrom(email),
    is_leader: isLeader,
    is_deputy: isDeputy,
  };
}

function detail(...members: Member[]): TeamDetail {
  return {
    id: TEAM_ID,
    name: 'Platform',
    board: { id: 'board-1', name: 'Platform', schedule: null },
    members,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

function errorResponse(status: number, field: string | null, code: string, message: string) {
  return jsonResponse({ errors: [{ field, code, message }] }, status);
}

/**
 * Answers the page's requests: GET with `team`, a search for employees with
 * `found`, and each mutation with whatever the test queued for its method.
 */
function serve(
  team: Response,
  mutations: Partial<Record<string, Response>> = {},
  found: EmployeeSuggestion[] = [],
) {
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.startsWith('/api/employees')) {
      return Promise.resolve(jsonResponse(found));
    }
    return Promise.resolve(method === 'GET' ? team : mutations[method]);
  });
}

/** What the new-member field suggests, as [email, display name] pairs. */
function suggested(): [string, string][] {
  return [...document.querySelectorAll('#member-email-suggestions option')].map((option) => [
    option.getAttribute('value') ?? '',
    option.textContent ?? '',
  ]);
}

/** Choosing a suggestion fills the field with its email, as the browser does. */
function choose(field: HTMLElement, email: string) {
  fireEvent.change(field, { target: { value: email } });
}

/** The one request sent with `method`, failing if there was not exactly one. */
function onlyRequest(method: string): { url: string; body: unknown } {
  const sent = (fetchMock.mock.calls as [string, RequestInit | undefined][]).filter(
    ([, init]) => (init?.method ?? 'GET') === method,
  );
  expect(sent).toHaveLength(1);
  const [url, init] = sent[0] ?? ['', undefined];
  return { url, body: init?.body ? JSON.parse(String(init.body)) : undefined };
}

/**
 * Render the members page for a given viewer.
 *
 * An administrator by default: these tests are about what the page does, and
 * the controls that do it are offered only to someone permitted to use them.
 * The tests about *who* is offered what name their viewer explicitly.
 */
async function renderPage(
  language: Language = 'en',
  teamId = TEAM_ID,
  auth: { email?: string | null; isAdmin?: boolean } = { isAdmin: true },
) {
  await renderWithLanguage(
    <Routes>
      <Route path="/teams/:teamId/members" element={<TeamMembersPage />} />
      <Route path="/teams" element={<p>the team list</p>} />
    </Routes>,
    language,
    { route: `/teams/${teamId}/members`, auth },
  );
}

function memberList() {
  return screen.getByRole('list', { name: en.members.listLabel });
}

function rowOf(email: string) {
  const row = within(memberList())
    .getAllByRole('listitem')
    .find((item) => item.textContent?.includes(email));
  if (!row) throw new Error(`no row for ${email}`);
  return row;
}

/** The address each row shows beside the name, in the list's order. */
function emails() {
  return within(memberList())
    .getAllByRole('listitem')
    .map((item) => within(item).getByText(/@example\.com$/).textContent);
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('Members are managed from the team page', () => {
  it('A member is added from the members page', async () => {
    serve(jsonResponse(detail(LEADER)), { POST: jsonResponse(detail(LEADER, BARTEK), 201) });
    await renderPage();
    await screen.findByRole('heading', { name: 'Members of Platform' });

    await userEvent.type(screen.getByLabelText(en.members.emailLabel), 'bartek@example.com');
    await userEvent.click(screen.getByRole('button', { name: en.members.add }));

    // By display name, the email beside it.
    const row = await screen.findByText('bartek@example.com');
    expect(row).toBeInTheDocument();
    expect(rowOf('bartek@example.com')).toHaveTextContent(/^Bartek/);
    expect(within(rowOf('bartek@example.com')).getByText('Bartek')).toBeInTheDocument();
    expect(rowOf('bartek@example.com')).not.toHaveTextContent(en.members.leader);
    expect(rowOf('bartek@example.com')).not.toHaveTextContent(en.members.deputy);
    expect(screen.getByLabelText(en.members.emailLabel)).toHaveValue('');
    expect(onlyRequest('POST')).toEqual({
      url: `/api/teams/${TEAM_ID}/members`,
      body: { email: 'bartek@example.com' },
    });
  });

  it('A duplicate member is reported', async () => {
    serve(jsonResponse(detail(LEADER, BARTEK)), {
      POST: errorResponse(409, 'email', 'team_member.duplicate', 'Already a member.'),
    });
    await renderPage();
    await screen.findByRole('heading', { name: 'Members of Platform' });

    await userEvent.type(screen.getByLabelText(en.members.emailLabel), 'BARTEK@example.com');
    await userEvent.click(screen.getByRole('button', { name: en.members.add }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(en.errors['team_member.duplicate']);
    expect(document.body.textContent).not.toContain('Already a member.');
    const field = screen.getByLabelText(en.members.emailLabel);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAttribute('aria-describedby', alert.id);
    expect(emails()).toEqual(['anna@example.com', 'bartek@example.com']);
  });

  it('A member is removed from the members page', async () => {
    serve(jsonResponse(detail(LEADER, BARTEK, CELINA)), {
      DELETE: jsonResponse(detail(LEADER, CELINA)),
    });
    await renderPage();
    await screen.findByText('bartek@example.com');

    await userEvent.click(screen.getByRole('button', { name: 'Remove from team: Bartek' }));

    expect(await screen.findByText('celina@example.com')).toBeInTheDocument();
    expect(screen.queryByText('bartek@example.com')).not.toBeInTheDocument();
    expect(onlyRequest('DELETE').url).toBe(`/api/teams/${TEAM_ID}/members/${BARTEK.employee_id}`);
  });

  it('The leader offers no remove action', async () => {
    serve(jsonResponse(detail(LEADER, BARTEK, CELINA, DORA)));
    await renderPage();
    await screen.findByText('anna@example.com');

    // No remove, make-leader, appoint or revoke action on the leader's row.
    expect(within(rowOf('anna@example.com')).queryAllByRole('button')).toHaveLength(0);
    expect(rowOf('anna@example.com')).toHaveTextContent(en.members.leader);
    expect(rowOf('anna@example.com')).not.toHaveTextContent(en.members.deputy);
    for (const email of ['bartek@example.com', 'celina@example.com', 'dora@example.com']) {
      const row = within(rowOf(email));
      expect(
        row.getByRole('button', { name: `Remove from team: ${nameFrom(email)}` }),
      ).toBeVisible();
      expect(row.getByRole('button', { name: `Make leader: ${nameFrom(email)}` })).toBeVisible();
      expect(rowOf(email)).not.toHaveTextContent(en.members.leader);
    }
    // An ordinary member may be appointed; a deputy may be revoked.
    for (const email of ['bartek@example.com', 'celina@example.com']) {
      expect(
        within(rowOf(email)).getByRole('button', { name: `Make deputy: ${nameFrom(email)}` }),
      ).toBeVisible();
      expect(rowOf(email)).not.toHaveTextContent(en.members.deputy);
    }
    const dora = within(rowOf('dora@example.com'));
    expect(rowOf('dora@example.com')).toHaveTextContent(en.members.deputy);
    expect(dora.getByRole('button', { name: 'Revoke deputy: Dora' })).toBeVisible();
    expect(dora.queryByRole('button', { name: /^Make deputy/ })).not.toBeInTheDocument();
  });

  it('A deputy is appointed from the members page', async () => {
    serve(jsonResponse(detail(LEADER, BARTEK, CELINA)), {
      PUT: jsonResponse(detail(LEADER, { ...BARTEK, is_deputy: true }, CELINA)),
    });
    await renderPage();
    await screen.findByText('bartek@example.com');

    await userEvent.click(screen.getByRole('button', { name: 'Make deputy: Bartek' }));

    const bartek = within(rowOf('bartek@example.com'));
    expect(await bartek.findByRole('button', { name: 'Revoke deputy: Bartek' })).toBeVisible();
    expect(rowOf('bartek@example.com')).toHaveTextContent(en.members.deputy);
    expect(bartek.queryByRole('button', { name: /^Make deputy/ })).not.toBeInTheDocument();
    expect(rowOf('anna@example.com')).toHaveTextContent(en.members.leader);
    expect(rowOf('anna@example.com')).not.toHaveTextContent(en.members.deputy);
    expect(rowOf('celina@example.com')).not.toHaveTextContent(en.members.deputy);
    expect(onlyRequest('PUT')).toEqual({
      url: `/api/teams/${TEAM_ID}/deputies/${BARTEK.employee_id}`,
      body: undefined,
    });
  });

  it('A deputy is revoked from the members page', async () => {
    serve(jsonResponse(detail(LEADER, BARTEK, DORA)), {
      DELETE: jsonResponse(detail(LEADER, BARTEK, { ...DORA, is_deputy: false })),
    });
    await renderPage();
    await screen.findByText('dora@example.com');

    await userEvent.click(screen.getByRole('button', { name: 'Revoke deputy: Dora' }));

    const dora = within(rowOf('dora@example.com'));
    expect(await dora.findByRole('button', { name: 'Make deputy: Dora' })).toBeVisible();
    expect(rowOf('dora@example.com')).not.toHaveTextContent(en.members.deputy);
    expect(dora.queryByRole('button', { name: /^Revoke deputy/ })).not.toBeInTheDocument();
    // Revoked, not removed.
    expect(emails()).toEqual(['anna@example.com', 'bartek@example.com', 'dora@example.com']);
    expect(onlyRequest('DELETE').url).toBe(`/api/teams/${TEAM_ID}/deputies/${DORA.employee_id}`);
  });

  it('Leadership is handed over from the members page', async () => {
    const bartekLeads = detail({ ...LEADER, is_leader: false }, { ...BARTEK, is_leader: true });
    serve(jsonResponse(detail(LEADER, BARTEK)), { PUT: jsonResponse(bartekLeads) });
    await renderPage();
    await screen.findByText('bartek@example.com');

    await userEvent.click(screen.getByRole('button', { name: 'Make leader: Bartek' }));

    expect(await screen.findByRole('button', { name: 'Remove from team: Anna' })).toBeVisible();
    expect(rowOf('bartek@example.com')).toHaveTextContent(en.members.leader);
    expect(within(rowOf('bartek@example.com')).queryAllByRole('button')).toHaveLength(0);
    expect(rowOf('anna@example.com')).not.toHaveTextContent(en.members.leader);
    expect(
      within(rowOf('anna@example.com')).getByRole('button', {
        name: 'Make leader: Anna',
      }),
    ).toBeVisible();
    expect(onlyRequest('PUT')).toEqual({
      url: `/api/teams/${TEAM_ID}/leader`,
      body: { employee_id: BARTEK.employee_id },
    });
  });

  it('The members page of a missing team', async () => {
    serve(errorResponse(404, null, 'team.not_found', 'No such team.'));
    await renderPage();

    expect(await screen.findByRole('heading', { name: en.members.notFound })).toBeInTheDocument();
    expect(screen.queryByLabelText(en.members.emailLabel)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: en.members.back }));

    expect(await screen.findByText('the team list')).toBeInTheDocument();
  });

  it('The members page reads in Polish', async () => {
    serve(jsonResponse(detail(LEADER, BARTEK, DORA)), {
      POST: errorResponse(409, 'email', 'team_member.duplicate', 'Already a member.'),
    });
    await renderPage('pl');

    expect(
      await screen.findByRole('heading', { name: 'Członkowie zespołu Platform' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: pl.members.back })).toBeVisible();
    expect(screen.getByRole('list', { name: pl.members.listLabel })).toBeVisible();
    expect(screen.getByText(pl.members.leader)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Usuń z zespołu: Bartek' })).toHaveTextContent(
      pl.members.remove,
    );
    expect(screen.getByRole('button', { name: 'Ustaw jako lidera: Bartek' })).toHaveTextContent(
      pl.members.makeLeader,
    );
    expect(screen.getByText(pl.members.deputy)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mianuj zastępcą: Bartek' })).toHaveTextContent(
      pl.members.makeDeputy,
    );
    expect(screen.getByRole('button', { name: 'Odwołaj zastępcę: Dora' })).toHaveTextContent(
      pl.members.revokeDeputy,
    );

    await userEvent.type(screen.getByLabelText(pl.members.emailLabel), 'bartek@example.com');
    await userEvent.click(screen.getByRole('button', { name: pl.members.add }));

    expect(await screen.findByRole('alert')).toHaveTextContent(pl.errors['team_member.duplicate']);
    for (const english of [
      en.members.heading.replace('{{name}}', 'Platform'),
      en.members.back,
      en.members.leader,
      en.members.emailLabel,
      en.members.add,
      en.members.remove,
      en.members.makeLeader,
      en.members.deputy,
      en.members.makeDeputy,
      en.members.revokeDeputy,
      en.errors['team_member.duplicate'],
    ]) {
      expect(document.body.textContent).not.toContain(english);
    }
  });
});

describe('the members page otherwise', () => {
  it('says it is loading before the team arrives', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    await renderPage();

    expect(screen.getByText(en.members.loading)).toBeInTheDocument();
  });

  it('reports a failed load, distinct from a missing team', async () => {
    serve(jsonResponse({ errors: [] }, 500));
    await renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(en.members.loadFailed);
    expect(screen.queryByText(en.members.notFound)).not.toBeInTheDocument();
  });

  it('treats a malformed team identifier as a missing team', async () => {
    serve(errorResponse(422, 'team_id', 'request.invalid_field', 'Not a UUID.'));
    await renderPage('en', 'not-a-uuid');

    expect(await screen.findByRole('heading', { name: en.members.notFound })).toBeInTheDocument();
  });

  it('shows a rejected action next to the member it concerns', async () => {
    serve(jsonResponse(detail(LEADER, BARTEK, CELINA)), {
      PUT: errorResponse(409, 'employee_id', 'team_leader.not_member', 'Not a member.'),
    });
    await renderPage();
    await screen.findByText('celina@example.com');

    await userEvent.click(screen.getByRole('button', { name: 'Make leader: Celina' }));

    const alert = await within(rowOf('celina@example.com')).findByRole('alert');
    expect(alert).toHaveTextContent(en.errors['team_leader.not_member']);
    expect(within(rowOf('bartek@example.com')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a rejected appointment next to the member it concerns, translated', async () => {
    serve(jsonResponse(detail(LEADER, BARTEK)), {
      PUT: errorResponse(422, 'employee_id', 'team_deputy.not_member', 'Not a member.'),
    });
    await renderPage('pl');
    await screen.findByText('bartek@example.com');

    await userEvent.click(screen.getByRole('button', { name: 'Mianuj zastępcą: Bartek' }));

    const alert = await screen.findByRole('alert');
    expect(alert.closest('li')).toHaveTextContent('bartek@example.com');
    expect(alert).toHaveTextContent(pl.errors['team_deputy.not_member']);
    expect(document.body.textContent).not.toContain('Not a member.');
  });
});

describe('the members page follows the one button scheme', () => {
  it('Actions on different pages look alike', async () => {
    // specs/appearance/spec.md, by class: controls.default composes
    // controls.button, so every action carries it; adding is the default.
    serve(jsonResponse(detail(LEADER, BARTEK, DORA)));
    await renderPage();
    await screen.findByRole('heading', { name: 'Members of Platform' });

    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(1);
    for (const button of buttons) {
      expect(button).toHaveClass(controls.button!);
    }
    expect(screen.getByRole('button', { name: en.members.add })).toHaveClass(controls.default!);
  });
});

/** "Email fields suggest recorded employees" in specs/team-membership, on the members page. */
describe('the new-member field suggests recorded employees', () => {
  const JAN: EmployeeSuggestion = {
    id: 'emp-jan',
    email: 'jan.kowalski@example.com',
    display_name: 'Jan Kowalski',
  };
  const JAN_MEMBER: Member = {
    ...member('jan.kowalski@example.com'),
    display_name: 'Jan Kowalski',
  };

  it('A member is added by choosing a suggestion', async () => {
    serve(jsonResponse(detail(LEADER)), { POST: jsonResponse(detail(LEADER, JAN_MEMBER), 201) }, [
      JAN,
    ]);
    await renderPage();
    await screen.findByRole('heading', { name: 'Members of Platform' });
    const field = screen.getByLabelText(en.members.emailLabel);

    await userEvent.type(field, 'kowal');
    await waitFor(() =>
      expect(suggested()).toEqual([['jan.kowalski@example.com', 'Jan Kowalski']]),
    );
    choose(field, 'jan.kowalski@example.com');
    expect(field).toHaveValue('jan.kowalski@example.com');
    await userEvent.click(screen.getByRole('button', { name: en.members.add }));

    expect(await screen.findByText('jan.kowalski@example.com')).toBeInTheDocument();
    expect(rowOf('jan.kowalski@example.com')).toHaveTextContent(/^Jan Kowalski/);
    expect(onlyRequest('POST')).toEqual({
      url: `/api/teams/${TEAM_ID}/members`,
      body: { email: 'jan.kowalski@example.com' },
    });
  });

  it('An address with no suggestion is still accepted', async () => {
    const NEW = member('new.person@example.com');
    serve(jsonResponse(detail(LEADER)), { POST: jsonResponse(detail(LEADER, NEW), 201) }, []);
    await renderPage();
    await screen.findByRole('heading', { name: 'Members of Platform' });
    const field = screen.getByLabelText(en.members.emailLabel);

    await userEvent.type(field, 'new.person@example.com');
    await waitFor(() =>
      expect(
        (fetchMock.mock.calls as [string][]).some(([url]) => url.startsWith('/api/employees')),
      ).toBe(true),
    );
    expect(suggested()).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: en.members.add }));

    expect(await screen.findByText('new.person@example.com')).toBeInTheDocument();
    expect(onlyRequest('POST').body).toEqual({ email: 'new.person@example.com' });
  });

  it('Current members are not suggested', async () => {
    const bartek: EmployeeSuggestion = {
      id: BARTEK.employee_id,
      email: BARTEK.email,
      display_name: BARTEK.display_name,
    };
    const bartosz: EmployeeSuggestion = {
      id: 'emp-bartosz',
      email: 'bartosz@example.com',
      display_name: 'Bartosz',
    };
    serve(jsonResponse(detail(LEADER, BARTEK)), {}, [bartek, bartosz]);
    await renderPage();
    await screen.findByRole('heading', { name: 'Members of Platform' });

    await userEvent.type(screen.getByLabelText(en.members.emailLabel), 'bart');

    await waitFor(() => expect(suggested()).toEqual([['bartosz@example.com', 'Bartosz']]));
  });
});
