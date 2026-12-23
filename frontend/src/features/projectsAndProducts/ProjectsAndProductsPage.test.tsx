/**
 * The projects and products page. One test per scenario of "The team's
 * projects and products page" in specs/projects-and-products/spec.md, and the
 * page's half of "An active project past its end date is flagged".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { ProjectsAndProductsPage } from './ProjectsAndProductsPage';
import { MetricSettingsPage } from '../metrics/MetricSettingsPage';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';
import type { Member, TeamDetail } from '../../api/teams';
import type { EmployeeSuggestion } from '../../api/employees';
import type { InheritedParents, Project } from '../../api/projects';
import type { Product } from '../../api/products';

const TEAM_ID = 'team-1';
const LEADER = 'anna@example.com';
const MEMBER = 'bartek@example.com';
const list = en.projectsAndProducts.list;
const common = en.projectsAndProducts.common;

function member(email: string, isLeader = false): Member {
  const local = email.split('@')[0] ?? email;
  return {
    employee_id: `emp-${local}`,
    email,
    display_name: local.charAt(0).toUpperCase() + local.slice(1),
    is_leader: isLeader,
    is_deputy: false,
  };
}

const TEAM: TeamDetail = {
  id: TEAM_ID,
  name: 'Platform',
  board: { id: 'board-1', name: 'Platform', schedule: null },
  members: [member(LEADER, true), member(MEMBER)],
};

function project(overrides: Partial<Project> = {}): Project {
  return {
    id: 'project-1',
    team_id: TEAM_ID,
    code: 'PRJ-042',
    name: 'Billing rewrite',
    manager: { id: 'emp-ewa', email: 'ewa@example.com', display_name: 'Ewa Nowak' },
    start_date: '2026-09-01',
    end_date: '2027-03-31',
    active: true,
    past_end: false,
    ...overrides,
  };
}

const PRODUCT: Product = {
  id: 'product-1',
  team_id: TEAM_ID,
  name: 'Customer portal',
  owner: { id: 'emp-jan', email: 'jan@example.com', display_name: 'Jan Kowalski' },
  jira_url: 'https://jira.example.com/secure/RapidBoard.jspa?rapidView=17',
  active: true,
};

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

function errorResponse(status: number, field: string | null, code: string) {
  return jsonResponse({ errors: [{ field, code, message: 'English for a developer.' }] }, status);
}

/**
 * Answers the page's reads from `projects` and `products`, which a test may
 * change as the server would, and each write with what the test queued.
 */
function serve(
  state: { projects: Project[]; products: Product[]; inherited?: InheritedParents },
  writes: Partial<Record<string, () => Response>> = {},
  found: EmployeeSuggestion[] = [],
) {
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return Promise.resolve(writes[method]?.());
    if (url.startsWith('/api/employees')) return Promise.resolve(jsonResponse(found));
    if (url.endsWith('/projects')) return Promise.resolve(jsonResponse(state.projects));
    if (url.endsWith('/products')) return Promise.resolve(jsonResponse(state.products));
    if (url.endsWith('/inherited-parents')) {
      return Promise.resolve(jsonResponse(state.inherited ?? { projects: [], products: [] }));
    }
    return Promise.resolve(jsonResponse(TEAM));
  });
}

function requests(method: string): { url: string; body: unknown }[] {
  return (fetchMock.mock.calls as [string, RequestInit | undefined][])
    .filter(([, init]) => (init?.method ?? 'GET') === method)
    .map(([url, init]) => ({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined }));
}

async function renderPage(email: string, language: Language = 'en', state?: unknown) {
  await renderWithLanguage(
    <Routes>
      <Route path="/teams/:teamId/projects-and-products" element={<ProjectsAndProductsPage />} />
    </Routes>,
    language,
    { route: { pathname: `/teams/${TEAM_ID}/projects-and-products`, state }, auth: { email } },
  );
}

function projectRow(code: string, label: string = list.projectsLabel) {
  const row = within(screen.getByRole('list', { name: label }))
    .getAllByRole('listitem')
    .find((item) => item.textContent?.includes(code));
  if (!row) throw new Error(`no row for ${code}`);
  return row;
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

describe("The team's projects and products page", () => {
  it('a leader adds a project', async () => {
    const user = userEvent.setup();
    const state = { projects: [] as Project[], products: [PRODUCT] };
    const added = project();
    serve(state, {
      POST: () => {
        state.projects = [added];
        return jsonResponse(added, 201);
      },
    });
    await renderPage(LEADER);
    await screen.findByRole('heading', { name: 'Projects and products of Platform' });
    expect(screen.getByText(list.noProjects)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: list.addProject }));
    const dialog = screen.getByRole('dialog', { name: list.addProject });
    await user.type(within(dialog).getByLabelText(common.code), 'PRJ-042');
    await user.type(within(dialog).getByLabelText(common.name), 'Billing rewrite');
    await user.type(within(dialog).getByLabelText(list.managerEmail), 'ewa@example.com');
    await user.type(within(dialog).getByLabelText(common.startDate), '2026-09-01');
    await user.type(within(dialog).getByLabelText(common.endDate), '2027-03-31');
    await user.click(within(dialog).getByRole('button', { name: list.save }));

    const row = await screen.findByRole('link', { name: 'PRJ-042 · Billing rewrite' });
    expect(row).toHaveAttribute('href', `/teams/${TEAM_ID}/projects/project-1`);
    const item = projectRow('PRJ-042');
    expect(item).toHaveTextContent('Project manager: Ewa Nowak');
    expect(item).toHaveTextContent('1 Sept 2026');
    expect(item).toHaveTextContent('31 Mar 2027');
    expect(item).toHaveTextContent(common.active);
    expect(item).not.toHaveTextContent(common.pastEnd);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests('POST')).toEqual([
      {
        url: `/api/teams/${TEAM_ID}/projects`,
        body: {
          code: 'PRJ-042',
          name: 'Billing rewrite',
          manager_email: 'ewa@example.com',
          start_date: '2026-09-01',
          end_date: '2027-03-31',
        },
      },
    ]);
  });

  it('a member sees no controls', async () => {
    serve({ projects: [project()], products: [PRODUCT] });
    await renderPage(MEMBER);
    await screen.findByRole('link', { name: 'PRJ-042 · Billing rewrite' });

    expect(screen.getByRole('link', { name: 'Customer portal' })).toHaveAttribute(
      'href',
      `/teams/${TEAM_ID}/products/product-1`,
    );
    expect(screen.getByText('Product owner: Jan Kowalski')).toBeInTheDocument();
    // No add, change, status or delete control anywhere on the page.
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('a refused deletion is explained', async () => {
    const user = userEvent.setup();
    serve(
      { projects: [project()], products: [] },
      { DELETE: () => errorResponse(409, null, 'project.has_values') },
    );
    await renderPage(LEADER);
    await screen.findByRole('link', { name: 'PRJ-042 · Billing rewrite' });

    await user.click(screen.getByRole('button', { name: 'Delete: PRJ-042 · Billing rewrite' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: list.delete }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      en.errors['project.has_values'],
    );
    expect(document.body.textContent).not.toContain('English for a developer.');
    await user.click(within(dialog).getByRole('button', { name: list.cancel }));
    expect(screen.getByRole('link', { name: 'PRJ-042 · Billing rewrite' })).toBeInTheDocument();
    expect(requests('DELETE')).toEqual([
      { url: `/api/teams/${TEAM_ID}/projects/project-1`, body: undefined },
    ]);
  });

  it("A refused deletion of an inherited project's is explained", async () => {
    const user = userEvent.setup();
    serve(
      { projects: [project()], products: [] },
      { DELETE: () => errorResponse(409, null, 'metric.inherited_elsewhere') },
    );
    await renderPage(LEADER);
    await screen.findByRole('link', { name: 'PRJ-042 · Billing rewrite' });

    await user.click(screen.getByRole('button', { name: 'Delete: PRJ-042 · Billing rewrite' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: list.delete }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(list.inheritedElsewhere);
    expect(document.body.textContent).not.toContain('English for a developer.');
    await user.click(within(dialog).getByRole('button', { name: list.cancel }));
    expect(screen.getByRole('link', { name: 'PRJ-042 · Billing rewrite' })).toBeInTheDocument();
  });

  it('The page lists inherited projects apart', async () => {
    const inherited: InheritedParents = {
      projects: [
        { ...project({ team_id: 'team-ckip' }), team: { id: 'team-ckip', name: 'CKI-P' } },
      ],
      products: [{ ...PRODUCT, team_id: 'team-ckip', team: { id: 'team-ckip', name: 'CKI-P' } }],
    };
    serve({ projects: [], products: [], inherited });
    await renderPage(LEADER);

    const section = within(await screen.findByRole('region', { name: list.inheritedHeading }));
    const row = within(section.getByRole('list', { name: list.inheritedProjectsLabel })).getByRole(
      'listitem',
    );
    expect(row).toHaveTextContent('PRJ-042 · Billing rewrite');
    expect(row).toHaveTextContent('Team: CKI-P');
    expect(row).toHaveTextContent(common.active);
    const product = within(
      section.getByRole('list', { name: list.inheritedProductsLabel }),
    ).getByRole('listitem');
    expect(product).toHaveTextContent('Customer portal');
    expect(product).toHaveTextContent('Team: CKI-P');
    // Not among the team's own, and nothing to change, deactivate or delete it.
    expect(screen.getByText(list.noProjects)).toBeInTheDocument();
    expect(screen.getByText(list.noProducts)).toBeInTheDocument();
    expect(section.queryAllByRole('button')).toHaveLength(0);
    expect(section.queryAllByRole('link')).toHaveLength(0);
  });

  it('an active project past its end is marked', async () => {
    serve({
      projects: [
        project({ end_date: '2026-10-31', past_end: true }),
        project({
          id: 'project-2',
          code: 'PRJ-050',
          name: 'Old billing',
          end_date: '2026-10-31',
          active: false,
          past_end: false,
        }),
      ],
      products: [],
    });
    await renderPage(MEMBER, 'pl');
    await screen.findByRole('link', { name: 'PRJ-042 · Billing rewrite' });

    expect(projectRow('PRJ-042', pl.projectsAndProducts.list.projectsLabel)).toHaveTextContent(
      pl.projectsAndProducts.common.pastEnd,
    );
    expect(projectRow('PRJ-042', pl.projectsAndProducts.list.projectsLabel)).toHaveTextContent(
      pl.projectsAndProducts.common.active,
    );
    // Inactive, and so never flagged.
    expect(projectRow('PRJ-050', pl.projectsAndProducts.list.projectsLabel)).toHaveTextContent(
      pl.projectsAndProducts.common.inactive,
    );
    expect(projectRow('PRJ-050', pl.projectsAndProducts.list.projectsLabel)).not.toHaveTextContent(
      pl.projectsAndProducts.common.pastEnd,
    );
  });
});

describe('The projects and products page leads back', () => {
  // Scenario: A page with no recorded origin falls back to its default (dashboard).
  it('to the team list when opened from a bookmark', async () => {
    serve({ projects: [], products: [] });
    await renderPage(MEMBER);

    expect(await screen.findByRole('link', { name: en.back.teams })).toHaveAttribute(
      'href',
      '/teams',
    );
  });

  // Scenario: The projects and products page leads back to the team list (dashboard).
  it('to the team list when opened from it', async () => {
    serve({ projects: [], products: [] });
    await renderPage(MEMBER, 'en', { from: { screen: 'teams', path: '/teams' } });

    expect(await screen.findByRole('link', { name: en.back.teams })).toHaveAttribute(
      'href',
      '/teams',
    );
    expect(screen.queryByRole('link', { name: en.back.board })).not.toBeInTheDocument();
  });

  // Scenario: Creating a project leads back (guided-metric-creation).
  it('creating a project leads back', async () => {
    const user = userEvent.setup();
    const state = { projects: [project()], products: [] as Product[] };
    const added = project({ id: 'project-60', code: 'PRJ-060', name: 'Data platform' });
    serve(state, {
      POST: () => {
        state.projects = [...state.projects, added];
        return jsonResponse(added, 201);
      },
    });
    // The settings page's own reads: no metrics, groups or metric types yet.
    const pages = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'GET' &&
      ['/metrics', '/metric-groups', '/metric-types'].some((end) => url.endsWith(end))
        ? Promise.resolve(jsonResponse([]))
        : (pages(url, init) as Promise<Response>),
    );
    await renderWithLanguage(
      <Routes>
        <Route path="/teams/:teamId/metrics" element={<MetricSettingsPage />} />
        <Route path="/teams/:teamId/projects-and-products" element={<ProjectsAndProductsPage />} />
      </Routes>,
      'en',
      { route: `/teams/${TEAM_ID}/metrics`, auth: { email: LEADER } },
    );
    const create = en.createMetric;

    await user.click(await screen.findByRole('button', { name: en.metrics.create }));
    let dialog = within(screen.getByRole('dialog', { name: en.metrics.create }));
    await user.click(dialog.getByRole('radio', { name: create.source_project }));
    await user.click(await dialog.findByRole('link', { name: create.createProject }));

    await screen.findByRole('heading', { name: 'Projects and products of Platform' });
    await user.click(screen.getByRole('button', { name: list.addProject }));
    const form = within(screen.getByRole('dialog', { name: list.addProject }));
    await user.type(form.getByLabelText(common.code), 'PRJ-060');
    await user.type(form.getByLabelText(common.name), 'Data platform');
    await user.type(form.getByLabelText(list.managerEmail), 'ewa@example.com');
    await user.type(form.getByLabelText(common.startDate), '2026-11-01');
    await user.type(form.getByLabelText(common.endDate), '2027-06-30');
    await user.click(form.getByRole('button', { name: list.save }));
    await screen.findByRole('link', { name: 'PRJ-060 · Data platform' });

    await user.click(screen.getByRole('link', { name: en.back.metricSettings }));

    await user.click(await screen.findByRole('button', { name: en.metrics.create }));
    dialog = within(screen.getByRole('dialog', { name: en.metrics.create }));
    await user.click(dialog.getByRole('radio', { name: create.source_project }));
    const choice = await dialog.findByLabelText(create.projectLabel);
    expect(
      within(choice).getByRole('option', { name: 'PRJ-060 · Data platform' }),
    ).toBeInTheDocument();
  });
});

/** "Email fields suggest recorded employees" in specs/team-membership, on this page. */
describe('the manager field suggests recorded employees', () => {
  it('A project manager is chosen from the suggestions', async () => {
    const user = userEvent.setup();
    const state = { projects: [] as Project[], products: [] as Product[] };
    const ewa: EmployeeSuggestion = {
      id: 'emp-ewa',
      email: 'ewa@example.com',
      display_name: 'Ewa Nowak',
    };
    serve(state, { POST: () => jsonResponse(project(), 201) }, [ewa]);
    await renderPage(LEADER);
    await screen.findByRole('heading', { name: 'Projects and products of Platform' });

    await user.click(screen.getByRole('button', { name: list.addProject }));
    const dialog = screen.getByRole('dialog', { name: list.addProject });
    await user.type(within(dialog).getByLabelText(common.code), 'PRJ-042');
    await user.type(within(dialog).getByLabelText(common.name), 'Billing rewrite');
    const manager = within(dialog).getByLabelText(list.managerEmail);
    await user.type(manager, 'ewa');
    const options = () =>
      [...document.querySelectorAll(`#${manager.getAttribute('list')} option`)].map((option) => [
        option.getAttribute('value'),
        option.textContent,
      ]);
    await waitFor(() => expect(options()).toEqual([['ewa@example.com', 'Ewa Nowak']]));
    // Choosing it fills the field with its email, as the browser does.
    fireEvent.change(manager, { target: { value: 'ewa@example.com' } });
    await user.type(within(dialog).getByLabelText(common.startDate), '2026-09-01');
    await user.type(within(dialog).getByLabelText(common.endDate), '2027-03-31');
    await user.click(within(dialog).getByRole('button', { name: list.save }));

    await waitFor(() => expect(requests('POST')).toHaveLength(1));
    expect(requests('POST')[0]?.body).toMatchObject({ manager_email: 'ewa@example.com' });
  });
});
