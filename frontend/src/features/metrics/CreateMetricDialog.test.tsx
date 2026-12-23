/**
 * The guided "Create new metric" dialog on the metric settings page. One test
 * per scenario of "The create dialog asks for the source first", "... asks
 * for a type second" and "... asks for details last" in specs/metrics, "The
 * type step offers only active types" in specs/metric-types, "The pre-selected
 * type is cleared" in specs/derived-metrics, and "A team with no product" in
 * specs/projects-and-products (all in the guided-metric-creation change).
 * The Inherited source and its two steps: "The create dialog asks for the
 * source first" and "The create dialog inherits in two steps" in specs/metrics
 * of the add-inherited-metrics change.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { focusManager } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { MetricSettingsPage } from './MetricSettingsPage';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import type { Metric, Threshold } from '../../api/metrics';
import type { MetricType } from '../../api/metricTypes';
import type { Project } from '../../api/projects';
import type { Product } from '../../api/products';
import type { Team, TeamDetail } from '../../api/teams';
import { RAG_TYPE, ragDefinition } from '../board/boardFixture';

const TEAM_ID = 'team-1';
const LEADER = 'anna@example.com';
const create = en.createMetric;

const TEAM: TeamDetail = {
  id: TEAM_ID,
  name: 'Platform',
  board: { id: 'board-1', name: 'Platform', schedule: null },
  members: [
    {
      employee_id: 'emp-anna',
      email: LEADER,
      display_name: 'Anna Nowak',
      is_leader: true,
      is_deputy: false,
    },
  ],
};

const TEAMS: Team[] = [
  {
    id: TEAM_ID,
    name: 'Platform',
    board: { id: 'board-1', name: 'Platform', schedule: null },
    leader: { id: 'emp-anna', email: LEADER, display_name: 'Anna Nowak' },
    member_count: 1,
  },
];

const TYPE_THRESHOLD: Threshold = {
  id: 'th-type',
  metric_id: 'type-availability',
  effective_from: '2026-10-01',
  target_value: '100',
  green_pct: '5',
  amber_pct: '10',
  green_lo: '95',
  green_hi: null,
  amber_lo: '90',
  amber_hi: null,
  reason: 'Company SLA',
  recorded_by_email: LEADER,
  recorded_by_display_name: 'Anna Nowak',
  recorded_at: '2026-10-01T08:00:00Z',
};

/** A type that says nothing of its colours, as every number type does. */
const NO_MEANINGS = { green_meaning: null, amber_meaning: null, red_meaning: null };

function metricType(overrides: Partial<MetricType> = {}): MetricType {
  return {
    id: 'type-availability',
    name: 'Availability',
    unit: '%',
    decimals: 2,
    value_domain: 'number',
    direction: 'higher_is_better',
    retired: false,
    threshold: TYPE_THRESHOLD,
    linked_metrics: 2,
    ...NO_MEANINGS,
    ...overrides,
  };
}

/** Availability and Uptime are active; Legacy uptime is retired. */
const TYPES: MetricType[] = [
  metricType(),
  metricType({ id: 'type-legacy', name: 'Legacy uptime', retired: true }),
  metricType({ id: 'type-uptime', name: 'Uptime', threshold: null, linked_metrics: 0 }),
];

const AVAILABILITY_LINK = { id: 'type-availability', name: 'Availability', ...NO_MEANINGS };

function metric(overrides: Partial<Metric> = {}): Metric {
  return {
    id: 'metric-revenue',
    team_id: TEAM_ID,
    team: { id: TEAM_ID, name: 'Platform' },
    inherited: false,
    metric_type: null,
    name: 'Revenue',
    unit: 'mln zł',
    decimals: 1,
    value_domain: 'number',
    direction: 'higher_is_better',
    group: null,
    position: 0,
    owner: null,
    retired: false,
    hidden: false,
    derivation: null,
    project: null,
    product: null,
    threshold: null,
    ...overrides,
  };
}

/** The catalogue with the standard RAG type, which says only what red means. */
const WITH_RAG: MetricType[] = [
  ...TYPES,
  metricType({
    ...RAG_TYPE,
    unit: '',
    decimals: 0,
    value_domain: 'rag',
    direction: null,
    threshold: null,
    linked_metrics: 0,
  }),
];

function project(code: string, active = true): Project {
  return {
    id: `prj-${code}`,
    team_id: TEAM_ID,
    code,
    name: `Project ${code}`,
    manager: { id: 'emp-anna', email: LEADER, display_name: 'Anna Nowak' },
    start_date: '2026-09-01',
    end_date: '2027-03-31',
    active,
    past_end: false,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

function errorResponse(status: number, field: string | null, code: string) {
  return jsonResponse({ errors: [{ field, code, message: 'developer text' }] }, status);
}

const fetchMock = vi.fn();
let metrics: Metric[];
let types: MetricType[];
let projects: Project[];
let products: Product[];
let teams: Team[];
/** Other teams' boards, by team identifier. */
let otherBoards: Record<string, Metric[]>;
let answer: (body: Record<string, unknown>) => Response;

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  metrics = [metric()];
  types = TYPES;
  projects = [project('PRJ-042'), project('PRJ-050'), project('PRJ-007', false)];
  products = [];
  teams = TEAMS;
  otherBoards = {};
  // A created metric is listed by its name, linked to a type when it was given one.
  answer = (body) => {
    const typeId = body.metric_type_id as string | undefined;
    const type = types.find((candidate) => candidate.id === typeId);
    const created = metric({
      id: 'metric-new',
      name: (body.name as string | undefined) ?? type?.name ?? '',
      metric_type: type ?? null,
    });
    metrics = [...metrics, created];
    return jsonResponse(created, 201);
  };
  fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
    if ((init.method ?? 'GET') !== 'GET') {
      return Promise.resolve(answer(JSON.parse(String(init.body)) as Record<string, unknown>));
    }
    if (url.endsWith('/metric-groups')) return Promise.resolve(jsonResponse([]));
    if (url.endsWith('/metric-types')) return Promise.resolve(jsonResponse(types));
    if (url.endsWith('/projects')) return Promise.resolve(jsonResponse(projects));
    if (url.endsWith('/products')) return Promise.resolve(jsonResponse(products));
    const other = /\/api\/teams\/([^/]+)\/metrics$/.exec(url)?.[1];
    if (other && other !== TEAM_ID) return Promise.resolve(jsonResponse(otherBoards[other] ?? []));
    if (url.endsWith('/metrics')) return Promise.resolve(jsonResponse(metrics));
    if (url.endsWith('/api/teams')) return Promise.resolve(jsonResponse(teams));
    return Promise.resolve(jsonResponse(TEAM));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function writes(): [string, RequestInit][] {
  return (fetchMock.mock.calls as [string, RequestInit | undefined][]).filter(
    (call): call is [string, RequestInit] => (call[1]?.method ?? 'GET') !== 'GET',
  );
}

function lastBody(): unknown {
  const [, init] = writes().at(-1) ?? [];
  return JSON.parse(String(init?.body));
}

type User = ReturnType<typeof userEvent.setup>;

/** The settings page with the dialog opened; `dialog` queries inside it. */
async function openDialog(user: User) {
  await renderWithLanguage(
    <Routes>
      <Route path="/teams/:teamId/metrics" element={<MetricSettingsPage />} />
    </Routes>,
    'en',
    { route: `/teams/${TEAM_ID}/metrics`, auth: { email: LEADER } },
  );
  await user.click(await screen.findByRole('button', { name: en.metrics.create }));
  return within(screen.getByRole('dialog', { name: en.metrics.create }));
}

type Dialog = Awaited<ReturnType<typeof openDialog>>;

function stepText(step: number, name: string): string {
  return create.step.replace('{{step}}', String(step)).replace('{{name}}', name);
}

async function next(user: User, dialog: Dialog) {
  await user.click(dialog.getByRole('button', { name: create.next }));
}

/** From the source step to the type step, waiting for the catalogue. */
async function toTypeStep(user: User, dialog: Dialog) {
  await next(user, dialog);
  expect(dialog.getByText(stepText(2, create.step_type))).toBeInTheDocument();
  await waitFor(() => expect(dialog.queryByText(create.typesLoading)).not.toBeInTheDocument());
}

describe('the create dialog asks for the source first', () => {
  it('the four sources are offered', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    expect(dialog.getByText(stepText(1, create.step_source))).toBeInTheDocument();
    const sources = dialog.getByRole('radiogroup', { name: create.sourceLegend });
    for (const name of [
      create.source_custom,
      create.source_project,
      create.source_product,
      create.source_derivation,
    ]) {
      expect(within(sources).getByRole('radio', { name })).toBeInTheDocument();
    }
    expect(dialog.queryByLabelText(en.metrics.nameLabel)).not.toBeInTheDocument();
    expect(dialog.queryByLabelText(en.metrics.unitLabel)).not.toBeInTheDocument();
  });

  it('a project is chosen', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_project }));
    const choice = await dialog.findByLabelText(create.projectLabel);

    const offered = within(choice)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(offered).toEqual([
      create.chooseProject,
      'PRJ-042 · Project PRJ-042',
      'PRJ-050 · Project PRJ-050',
    ]);
  });

  it('derivation asks for its sources', async () => {
    metrics = [metric(), metric({ id: 'metric-bugs', name: 'Open bugs', unit: 'pcs' })];
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_derivation }));
    await next(user, dialog);
    expect(dialog.getByRole('alert')).toHaveTextContent(create.kindRequired);

    await user.selectOptions(dialog.getByLabelText(en.metrics.derivationKindLabel), 'sum');
    await next(user, dialog);
    expect(dialog.getByRole('alert')).toHaveTextContent(create.sourcesRequired);

    await user.click(dialog.getByRole('button', { name: en.metrics.addSource }));
    await next(user, dialog);
    expect(dialog.getByRole('alert')).toHaveTextContent(en.metrics.derivationIncomplete);
    expect(dialog.getByText(stepText(1, create.step_source))).toBeInTheDocument();

    const source = dialog.getByLabelText('Source 1: metric');
    await within(source).findByRole('option', { name: 'Open bugs' });
    await user.selectOptions(source, 'metric-bugs');
    await toTypeStep(user, dialog);
    expect(dialog.getByText('Source: Derivation: Sum')).toBeInTheDocument();
  });

  it("a project's source needs a project", async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_project }));
    await dialog.findByLabelText(create.projectLabel);
    await next(user, dialog);

    expect(dialog.getByText(stepText(1, create.step_source))).toBeInTheDocument();
    expect(dialog.getByRole('alert')).toHaveTextContent(create.projectRequired);
    expect(dialog.getByLabelText(create.projectLabel)).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('the create dialog asks for a type second', () => {
  it('a type is chosen', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await toTypeStep(user, dialog);
    await user.click(dialog.getByRole('radio', { name: 'Availability' }));
    await next(user, dialog);

    expect(dialog.getByText(stepText(3, create.step_details))).toBeInTheDocument();
    const name = dialog.getByLabelText(en.metrics.nameLabel);
    expect(name).toHaveValue('Availability');
    await user.type(name, ' (prod)');
    expect(name).toHaveValue('Availability (prod)');
    for (const label of [
      en.metrics.unitLabel,
      en.metrics.decimalsLabel,
      en.metrics.directionLabel,
    ]) {
      expect(dialog.queryByLabelText(label)).not.toBeInTheDocument();
    }
    const summary = dialog.getByText(/^From the type:/).textContent?.replace(/\u00a0/g, ' ');
    expect(summary).toBe(
      `From the type: ${en.direction.higher_is_better} · % · Decimals: 2 · Target value 100.00 % · green −5% · amber −10%`,
    );
  });

  it('the type step is skipped', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await toTypeStep(user, dialog);
    expect(dialog.getByRole('radio', { name: create.noType })).toBeChecked();
    await next(user, dialog);

    for (const label of [
      en.metrics.nameLabel,
      en.metrics.unitLabel,
      en.metrics.decimalsLabel,
      en.metrics.directionLabel,
    ]) {
      expect(dialog.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it('going back keeps what was chosen', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await toTypeStep(user, dialog);
    await user.click(dialog.getByRole('radio', { name: 'Availability' }));
    await user.click(dialog.getByRole('button', { name: create.back }));
    expect(dialog.getByText(stepText(1, create.step_source))).toBeInTheDocument();
    await toTypeStep(user, dialog);

    expect(dialog.getByRole('radio', { name: 'Availability' })).toBeChecked();
  });
});

describe('the create dialog asks for details last', () => {
  it('a custom metric is created', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await toTypeStep(user, dialog);
    await next(user, dialog);
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Lead time');
    await user.type(dialog.getByLabelText(en.metrics.unitLabel), 'days');
    await user.clear(dialog.getByLabelText(en.metrics.decimalsLabel));
    await user.type(dialog.getByLabelText(en.metrics.decimalsLabel), '1');
    await user.selectOptions(dialog.getByLabelText(en.metrics.directionLabel), 'lower_is_better');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes()[0]?.[0]).toBe(`/api/teams/${TEAM_ID}/metrics`);
    expect(lastBody()).toEqual({
      name: 'Lead time',
      unit: 'days',
      decimals: 1,
      direction: 'lower_is_better',
      group_id: null,
      owner_employee_id: null,
      hidden: false,
    });
    const row = (await screen.findByText('Lead time')).closest('li')!;
    expect(row).not.toHaveTextContent(/Metric type:/);
  });

  it('a rejected name keeps the dialog on its step', async () => {
    answer = () => errorResponse(409, 'name', 'metric_name.duplicate');
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_project }));
    await user.selectOptions(await dialog.findByLabelText(create.projectLabel), 'prj-PRJ-042');
    await toTypeStep(user, dialog);
    await next(user, dialog);
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'revenue');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    // Shown on the board unless hidden, belonging to the project.
    expect(lastBody()).toMatchObject({ name: 'revenue', project_id: 'prj-PRJ-042', hidden: false });
    expect(await dialog.findByRole('alert')).toHaveTextContent(en.errors['metric_name.duplicate']);
    expect(dialog.getByText(stepText(3, create.step_details))).toBeInTheDocument();
    const name = dialog.getByLabelText(en.metrics.nameLabel);
    expect(name).toHaveValue('revenue');
    expect(name).toHaveAttribute('aria-invalid', 'true');

    await user.click(dialog.getByRole('button', { name: create.back }));
    expect(dialog.getByRole('radio', { name: create.noType })).toBeChecked();
    await user.click(dialog.getByRole('button', { name: create.back }));
    expect(dialog.getByRole('radio', { name: create.source_project })).toBeChecked();
    expect(dialog.getByLabelText(create.projectLabel)).toHaveValue('prj-PRJ-042');
  });

  it('cancelling adds nothing', async () => {
    const user = userEvent.setup();
    for (const steps of [0, 1, 2]) {
      const dialog = steps === 0 ? await openDialog(user) : within(await openAgain(user));
      if (steps >= 1) await toTypeStep(user, dialog);
      if (steps >= 2) {
        await next(user, dialog);
        await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Open bugs');
      }
      await user.click(dialog.getByRole('button', { name: en.metrics.cancel }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    }

    expect(writes()).toEqual([]);
    expect(screen.queryByText('Open bugs')).not.toBeInTheDocument();
  });
});

/** Opens the dialog again on the page already rendered. */
async function openAgain(user: User): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: en.metrics.create }));
  return screen.getByRole('dialog', { name: en.metrics.create });
}

describe('the type step offers only active types', () => {
  it('retired types are not offered', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await toTypeStep(user, dialog);

    for (const name of [create.noType, 'Availability', 'Uptime']) {
      expect(dialog.getByRole('radio', { name })).toBeInTheDocument();
    }
    expect(dialog.getByRole('radio', { name: 'Availability' })).toHaveAccessibleDescription(
      `% · ${en.direction.higher_is_better}`,
    );
    expect(dialog.queryByRole('radio', { name: 'Legacy uptime' })).not.toBeInTheDocument();
    expect(dialog.getAllByRole('radio')).toHaveLength(3);
  });

  it('no type to offer', async () => {
    types = [metricType({ retired: true })];
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await toTypeStep(user, dialog);
    expect(dialog.getByText(create.noTypes)).toBeInTheDocument();
    expect(dialog.queryAllByRole('radio')).toEqual([]);
    await next(user, dialog);

    expect(dialog.getByLabelText(en.metrics.unitLabel)).toBeInTheDocument();
  });

  it('a metric is created from a type in the dialog', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await toTypeStep(user, dialog);
    await user.click(dialog.getByRole('radio', { name: 'Availability' }));
    await next(user, dialog);
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(lastBody()).toEqual({
      metric_type_id: 'type-availability',
      name: 'Availability',
      group_id: null,
      owner_employee_id: null,
      hidden: false,
    });
    expect(await screen.findByText(/Metric type: Availability/)).toBeInTheDocument();
  });
});

describe('a derived metric is pre-filled from its sources', () => {
  it('the pre-selected type is cleared', async () => {
    metrics = [
      metric({
        id: 'metric-prod',
        name: 'Prod',
        unit: '%',
        decimals: 2,
        metric_type: AVAILABILITY_LINK,
      }),
      metric({
        id: 'metric-test',
        name: 'Test',
        unit: '%',
        decimals: 2,
        metric_type: AVAILABILITY_LINK,
      }),
    ];
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_derivation }));
    await user.selectOptions(dialog.getByLabelText(en.metrics.derivationKindLabel), 'mean');
    for (const [position, id] of [
      [1, 'metric-prod'],
      [2, 'metric-test'],
    ] as const) {
      await user.click(dialog.getByRole('button', { name: en.metrics.addSource }));
      const source = dialog.getByLabelText(`Source ${position}: metric`);
      await within(source).findByRole('option', { name: 'Prod' });
      await user.selectOptions(source, id);
    }
    await toTypeStep(user, dialog);

    // Both sources follow Availability, so the mean does too unless told otherwise.
    expect(dialog.getByRole('radio', { name: 'Availability' })).toBeChecked();
    await user.click(dialog.getByRole('radio', { name: create.noType }));
    await next(user, dialog);

    expect(dialog.getByText(create.prefilled)).toBeInTheDocument();
    expect(dialog.getByLabelText(en.metrics.unitLabel)).toHaveValue('%');
    expect(dialog.getByLabelText(en.metrics.decimalsLabel)).toHaveValue(2);
    expect(dialog.getByLabelText(en.metrics.directionLabel)).toHaveValue('higher_is_better');
  });
});

describe('a project or product from the dialog', () => {
  it('a team with no product', async () => {
    products = [];
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_product }));

    expect(await dialog.findByText(create.noProduct)).toBeInTheDocument();
    expect(dialog.getByRole('link', { name: create.createProduct })).toHaveAttribute(
      'href',
      `/teams/${TEAM_ID}/projects-and-products`,
    );
    expect(dialog.queryByLabelText(create.productLabel)).not.toBeInTheDocument();
  });
});

describe('a RAG metric in the create dialog', () => {
  it('A RAG metric is created in the dialog', async () => {
    types = WITH_RAG;
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await toTypeStep(user, dialog);
    const rag = dialog.getByRole('radio', { name: 'RAG Status' });
    expect(rag).toHaveAccessibleDescription(en.rag.kind);
    await user.click(rag);
    await next(user, dialog);

    for (const label of [
      en.metrics.unitLabel,
      en.metrics.decimalsLabel,
      en.metrics.directionLabel,
    ]) {
      expect(dialog.queryByLabelText(label)).not.toBeInTheDocument();
    }
    // In place of a definition: what it is, and the one colour its type describes.
    expect(dialog.getByText(`From the type: ${en.rag.kind}`)).toBeInTheDocument();
    const meanings = dialog.getByRole('list', { name: en.rag.meaningsLegend });
    expect(within(meanings).getAllByRole('listitem')).toHaveLength(1);
    expect(meanings).toHaveTextContent('Red: The deadline or budget will be missed');
    const name = dialog.getByLabelText(en.metrics.nameLabel);
    await user.clear(name);
    await user.type(name, 'Team health');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(lastBody()).toEqual({
      metric_type_id: RAG_TYPE.id,
      name: 'Team health',
      group_id: null,
      owner_employee_id: null,
      hidden: false,
    });
    const row = (await screen.findByText('Team health')).closest('li')!;
    expect(row).toHaveTextContent('Metric type: RAG Status');
  });

  it('A derived metric holds a number', async () => {
    types = WITH_RAG;
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    // Chosen while the source was custom, so the change of source has to drop it.
    await toTypeStep(user, dialog);
    await user.click(dialog.getByRole('radio', { name: 'RAG Status' }));
    await user.click(dialog.getByRole('button', { name: create.back }));
    await user.click(dialog.getByRole('radio', { name: create.source_derivation }));
    await user.selectOptions(dialog.getByLabelText(en.metrics.derivationKindLabel), 'sum');
    await user.click(dialog.getByRole('button', { name: en.metrics.addSource }));
    const source = dialog.getByLabelText('Source 1: metric');
    await within(source).findByRole('option', { name: 'Revenue' });
    await user.selectOptions(source, 'metric-revenue');
    await toTypeStep(user, dialog);

    expect(dialog.getByRole('radio', { name: 'Availability' })).toBeInTheDocument();
    expect(dialog.queryByRole('radio', { name: 'RAG Status' })).not.toBeInTheDocument();
    expect(dialog.getByRole('radio', { name: create.noType })).toBeChecked();
    await next(user, dialog);
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Total revenue');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));
    expect(lastBody()).not.toHaveProperty('metric_type_id');
  });

  it.each([
    ['retired', () => WITH_RAG.map((type) => ({ ...type, retired: true })), 'metric_type.retired'],
    ['deleted', () => TYPES, 'metric_type.not_found'],
  ] as const)(
    'a chosen type that is %s meanwhile is refused, not dropped',
    async (_, then, code) => {
      types = WITH_RAG;
      answer = () => errorResponse(409, 'metric_type_id', code);
      const user = userEvent.setup();
      const dialog = await openDialog(user);
      await toTypeStep(user, dialog);
      await user.click(dialog.getByRole('radio', { name: 'RAG Status' }));
      await next(user, dialog);
      const name = dialog.getByLabelText(en.metrics.nameLabel);
      await user.clear(name);
      await user.type(name, 'Health');

      // Coming back to the tab reads the catalogue again.
      types = then();
      const reads = () =>
        fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/metric-types')).length;
      const before = reads();
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await waitFor(() => expect(reads()).toBeGreaterThan(before));
      await act(async () => {});
      focusManager.setFocused(undefined);

      await user.click(dialog.getByRole('button', { name: en.metrics.add }));
      expect(lastBody()).toMatchObject({ metric_type_id: RAG_TYPE.id, name: 'Health' });
      expect(await dialog.findByRole('alert')).toHaveTextContent(en.errors[code]);
      expect(dialog.getByText(stepText(2, create.step_type))).toBeInTheDocument();
    },
  );

  it('The picker leaves RAG metrics out', async () => {
    metrics = [metric(), { ...ragDefinition(), team_id: TEAM_ID, threshold: null }];
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_derivation }));
    await user.selectOptions(dialog.getByLabelText(en.metrics.derivationKindLabel), 'mean');
    await user.click(dialog.getByRole('button', { name: en.metrics.addSource }));
    const source = dialog.getByLabelText('Source 1: metric');
    await within(source).findByRole('option', { name: 'Revenue' });

    expect(
      within(source)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([en.metrics.chooseMetric, 'Revenue']);
  });
});

describe("an aggregate's definition is pre-filled", () => {
  const BUGS = metricType({
    id: 'type-bugs',
    name: 'Open bugs',
    unit: 'pcs',
    decimals: 0,
    direction: 'lower_is_better',
  });

  /** An aggregate over all active projects, up to the type step. */
  async function aggregate(
    user: User,
    kind: 'sum' | 'mean' | 'colour_count' | 'colour_percentage',
    typeId: string,
    colour?: 'red' | 'amber' | 'green',
  ) {
    const dialog = await openDialog(user);
    await user.click(dialog.getByRole('radio', { name: create.source_derivation }));
    await user.selectOptions(dialog.getByLabelText(en.metrics.derivationKindLabel), kind);
    await user.click(dialog.getByRole('radio', { name: en.aggregate.scope_projects }));
    const type = dialog.getByLabelText(en.metrics.typeLabel);
    const name = types.find((candidate) => candidate.id === typeId)!.name;
    await within(type).findByRole('option', { name });
    await user.selectOptions(type, typeId);
    if (colour) await user.selectOptions(dialog.getByLabelText(en.aggregate.colourLabel), colour);
    await toTypeStep(user, dialog);
    return dialog;
  }

  function expectDetails(dialog: Dialog, unit: string, decimals: number, direction: string) {
    expect(dialog.getByText(en.aggregate.prefilled)).toBeInTheDocument();
    expect(dialog.getByLabelText(en.metrics.unitLabel)).toHaveValue(unit);
    expect(dialog.getByLabelText(en.metrics.decimalsLabel)).toHaveValue(decimals);
    expect(dialog.getByLabelText(en.metrics.directionLabel)).toHaveValue(direction);
  }

  /** The catalogue read again, as on coming back to the tab. */
  async function rereadTypes(next: MetricType[]) {
    types = next;
    const reads = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/metric-types')).length;
    const before = reads();
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    await act(async () => {});
    focusManager.setFocused(undefined);
  }

  it('A mean over all projects takes the type', async () => {
    const user = userEvent.setup();
    const dialog = await aggregate(user, 'mean', 'type-availability');

    expect(dialog.getByRole('radio', { name: 'Availability' })).toBeChecked();
    await next(user, dialog);
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));
    expect(lastBody()).toEqual({
      metric_type_id: 'type-availability',
      name: 'Availability',
      group_id: null,
      owner_employee_id: null,
      hidden: false,
      derivation: {
        kind: 'mean',
        aggregate: { scope: 'projects', metric_type_id: 'type-availability' },
      },
    });
  });

  it('A sum over all projects takes the definition', async () => {
    types = [...TYPES, BUGS];
    const user = userEvent.setup();
    const dialog = await aggregate(user, 'sum', BUGS.id);

    expect(dialog.getByRole('radio', { name: create.noType })).toBeChecked();
    await next(user, dialog);
    expectDetails(dialog, 'pcs', 0, 'lower_is_better');
  });

  it('A percentage of red', async () => {
    types = WITH_RAG;
    const user = userEvent.setup();
    const dialog = await aggregate(user, 'colour_percentage', RAG_TYPE.id, 'red');

    expect(dialog.getByRole('radio', { name: create.noType })).toBeChecked();
    await next(user, dialog);
    expectDetails(dialog, '%', 0, 'lower_is_better');
  });

  it('A count of amber asks for a direction', async () => {
    types = WITH_RAG;
    const user = userEvent.setup();
    const dialog = await aggregate(user, 'colour_count', RAG_TYPE.id, 'amber');

    await next(user, dialog);
    expectDetails(dialog, '', 0, '');
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Amber projects');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));
    expect(dialog.getByRole('alert')).toHaveTextContent(create.directionRequired);
    expect(writes()).toEqual([]);

    await user.selectOptions(dialog.getByLabelText(en.metrics.directionLabel), 'lower_is_better');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));
    expect(lastBody()).toMatchObject({
      unit: '',
      decimals: 0,
      direction: 'lower_is_better',
      derivation: {
        kind: 'colour_count',
        aggregate: { scope: 'projects', metric_type_id: RAG_TYPE.id, colour: 'amber' },
      },
    });
  });

  it('holds back an aggregate without its type on the source step', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.click(dialog.getByRole('radio', { name: create.source_derivation }));
    await user.selectOptions(dialog.getByLabelText(en.metrics.derivationKindLabel), 'sum');
    await user.click(dialog.getByRole('radio', { name: en.aggregate.scope_projects }));
    await next(user, dialog);

    // The one message: no source is asked for as well.
    expect(dialog.getByRole('alert')).toHaveTextContent(en.aggregate.typeRequired);
    expect(dialog.getByText(stepText(1, create.step_source))).toBeInTheDocument();
  });

  it.each([
    ['sum', 'retired', 'metric_type.retired', 'Availability (retired)'],
    ['sum', 'deleted', 'metric_type.not_found', en.errors['metric_type.not_found']],
    ['mean', 'retired', 'metric_type.retired', 'Availability (retired)'],
    ['mean', 'deleted', 'metric_type.not_found', en.errors['metric_type.not_found']],
  ] as const)(
    'a %s over a type that is %s meanwhile is refused on the source step, not dropped',
    async (kind, fate, code, option) => {
      const field = 'derivation.aggregate.metric_type_id';
      answer = () => errorResponse(409, field, code);
      const user = userEvent.setup();
      const dialog = await aggregate(user, kind, 'type-availability');
      await next(user, dialog);
      await user.type(dialog.getByLabelText(en.metrics.nameLabel), ' overall');
      await rereadTypes(
        fate === 'deleted'
          ? TYPES.filter((type) => type.id !== 'type-availability')
          : TYPES.map((type) => ({ ...type, retired: true })),
      );

      await user.click(dialog.getByRole('button', { name: en.metrics.add }));

      expect(lastBody()).toMatchObject({
        derivation: { kind, aggregate: { metric_type_id: 'type-availability' } },
      });
      expect(await dialog.findByRole('alert')).toHaveTextContent(en.errors[code]);
      expect(dialog.getByText(stepText(1, create.step_source))).toBeInTheDocument();
      const type = dialog.getByLabelText(en.metrics.typeLabel);
      expect(type).toHaveAttribute('aria-invalid', 'true');
      expect(type).toHaveDisplayValue(option);
    },
  );
});

describe('the create dialog inherits another team’s metric', () => {
  const CKI_P = { id: 'team-ckip', name: 'CKI-P' };
  const BPW = { id: 'team-bpw', name: 'BPW' };
  const inheritedFrom = (team: string) => create.summary_inherited.replace('{{team}}', team);

  function otherTeam({ id, name }: { id: string; name: string }): Team {
    return {
      id,
      name,
      board: { id: `board-${id}`, name, schedule: null },
      leader: { id: `emp-${id}`, email: `leader@${id}.example.com`, display_name: 'Jan Kowal' },
      member_count: 3,
    };
  }

  /** A metric CKI-P's board shows: its own unless `team` says otherwise. */
  function ckiMetric(overrides: Partial<Metric>): Metric {
    return metric({ team_id: CKI_P.id, team: CKI_P, unit: '%', ...overrides });
  }

  const OTIF = ckiMetric({ id: 'metric-otif', name: 'OTIF-Etap' });
  const LEAD_TIME = ckiMetric({ id: 'metric-lead', name: 'Lead time', retired: true });
  const BUDGET = ckiMetric({
    id: 'metric-budget',
    name: 'Budget consumed',
    project: { id: 'prj-ckip-042', code: 'PRJ-042', name: 'Rollout', active: true },
  });
  // CKI-P's board inherits it from BPW: offering it would make a chain.
  const NPS = metric({
    id: 'metric-nps',
    name: 'NPS',
    team_id: BPW.id,
    team: BPW,
    inherited: true,
  });

  beforeEach(() => {
    teams = [...TEAMS, otherTeam(CKI_P), otherTeam(BPW)];
    otherBoards = { [CKI_P.id]: [OTIF, LEAD_TIME, BUDGET, NPS] };
    answer = (body) => {
      const chosen = otherBoards[CKI_P.id]!.find((candidate) => candidate.id === body.metric_id)!;
      const placed: Metric = {
        ...chosen,
        inherited: true,
        group: body.group_id
          ? { id: body.group_id as string, name: 'Delivery', position: 0 }
          : null,
        hidden: Boolean(body.hidden),
      };
      metrics = [...metrics, placed];
      return jsonResponse(placed, 201);
    };
  });

  async function chooseInherited(user: User, dialog: Dialog) {
    await user.click(dialog.getByRole('radio', { name: create.source_inherited }));
    await user.selectOptions(await dialog.findByLabelText(create.inheritedTeamLabel), CKI_P.id);
    return dialog.findByLabelText(create.inheritedMetricLabel);
  }

  function optionTexts(select: HTMLElement): string[] {
    return within(select)
      .getAllByRole('option')
      .map((option) => option.textContent ?? '');
  }

  function twoStepText(step: number, name: string): string {
    return create.stepOfTwo.replace('{{step}}', String(step)).replace('{{name}}', name);
  }

  it('Inherited is offered last', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    const sources = dialog.getByRole('radiogroup', { name: create.sourceLegend });
    expect(
      within(sources)
        .getAllByRole('radio')
        .map((radio) => radio.id),
    ).toEqual([
      'new-metric-source-custom',
      'new-metric-source-project',
      'new-metric-source-product',
      'new-metric-source-derivation',
      'new-metric-source-inherited',
    ]);
    expect(within(sources).getByRole('radio', { name: create.source_inherited })).toBeVisible();
  });

  it('Inherited offers another team’s own metrics', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    const select = await chooseInherited(user, dialog);

    expect(optionTexts(select)).toEqual([
      create.chooseMetric,
      'OTIF-Etap',
      'PRJ-042 · Budget consumed',
    ]);
  });

  it('Inherited does not offer the board’s own team', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_inherited }));
    const select = await dialog.findByLabelText(create.inheritedTeamLabel);

    expect(optionTexts(select)).toEqual([create.chooseTeam, 'CKI-P', 'BPW']);
  });

  it('A metric already inherited is not offered', async () => {
    metrics = [metric(), { ...OTIF, inherited: true }];
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    const select = await chooseInherited(user, dialog);

    expect(optionTexts(select)).toEqual([create.chooseMetric, 'PRJ-042 · Budget consumed']);
  });

  it('A metric is inherited from the dialog', async () => {
    fetchMock.mockImplementation(withGroups(fetchMock.getMockImplementation()!));
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.selectOptions(await chooseInherited(user, dialog), OTIF.id);
    await next(user, dialog);
    await user.selectOptions(dialog.getByLabelText(en.metrics.groupLabel), 'group-delivery');
    await user.click(dialog.getByRole('button', { name: create.inherit }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes()[0]?.[0]).toBe(`/api/teams/${TEAM_ID}/inherited-metrics`);
    expect(lastBody()).toEqual({
      metric_id: OTIF.id,
      group_id: 'group-delivery',
      owner_employee_id: null,
      hidden: false,
    });
    const row = (await screen.findByText('OTIF-Etap')).closest('li')!;
    expect(row).toHaveTextContent(en.inherited.from.replace('{{team}}', 'CKI-P'));
    const group = screen.getByRole('heading', { name: 'Delivery' }).closest('section')!;
    expect(group).toContainElement(row);
  });

  it('No type step', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.selectOptions(await chooseInherited(user, dialog), OTIF.id);
    expect(dialog.getByText(twoStepText(1, create.step_source))).toBeInTheDocument();
    await next(user, dialog);

    expect(dialog.getByText(twoStepText(2, create.step_details))).toBeInTheDocument();
    expect(dialog.queryByRole('radiogroup', { name: create.typeLegend })).not.toBeInTheDocument();
    expect(
      dialog.getByText(`${create.sourceSummary.replace('{{source}}', inheritedFrom('CKI-P'))}`),
    ).toBeInTheDocument();
    expect(
      dialog.getByText(
        create.inheritedSummary.replace('{{metric}}', 'OTIF-Etap').replace('{{team}}', 'CKI-P'),
      ),
    ).toBeInTheDocument();
    expect(dialog.getByText(/%$/)).toBeInTheDocument();
    expect(dialog.getByLabelText(en.metrics.groupLabel)).toBeInTheDocument();
    expect(dialog.getByLabelText(en.metrics.ownerLabel)).toBeInTheDocument();
    expect(dialog.getByRole('switch', { name: en.metrics.hidden })).toBeInTheDocument();
    for (const label of [
      en.metrics.nameLabel,
      en.metrics.unitLabel,
      en.metrics.decimalsLabel,
      en.metrics.directionLabel,
    ]) {
      expect(dialog.queryByLabelText(label)).not.toBeInTheDocument();
    }

    await user.click(dialog.getByRole('button', { name: create.back }));
    expect(dialog.getByText(twoStepText(1, create.step_source))).toBeInTheDocument();
    expect(dialog.getByLabelText(create.inheritedMetricLabel)).toHaveValue(OTIF.id);
  });

  it('A refused inheriting keeps the dialog', async () => {
    answer = () => errorResponse(409, 'metric_id', 'metric_inherit.retired');
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.selectOptions(await chooseInherited(user, dialog), OTIF.id);
    await next(user, dialog);
    await user.click(dialog.getByRole('button', { name: create.inherit }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(en.errors['metric_inherit.retired']);
    expect(dialog.getByText(twoStepText(1, create.step_source))).toBeInTheDocument();
    expect(dialog.getByRole('radio', { name: create.source_inherited })).toBeChecked();
    expect(dialog.getByLabelText(create.inheritedTeamLabel)).toHaveValue(CKI_P.id);
    expect(dialog.getByLabelText(create.inheritedMetricLabel)).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('asks for a team, then a metric, before it moves on', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_inherited }));
    await dialog.findByLabelText(create.inheritedTeamLabel);
    await next(user, dialog);
    expect(dialog.getByRole('alert')).toHaveTextContent(create.teamRequired);

    await user.selectOptions(dialog.getByLabelText(create.inheritedTeamLabel), CKI_P.id);
    await dialog.findByLabelText(create.inheritedMetricLabel);
    await next(user, dialog);
    expect(dialog.getByRole('alert')).toHaveTextContent(create.metricRequired);
    expect(dialog.getByText(twoStepText(1, create.step_source))).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it('says when a team has nothing to inherit', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole('radio', { name: create.source_inherited }));
    await user.selectOptions(await dialog.findByLabelText(create.inheritedTeamLabel), BPW.id);

    expect(await dialog.findByText(create.noInheritable)).toBeInTheDocument();
  });
});

/** The board with the group "Delivery", answering everything else as `serve` does. */
function withGroups(serve: (url: string, init?: RequestInit) => Promise<Response>) {
  return (url: string, init: RequestInit = {}) =>
    (init.method ?? 'GET') === 'GET' && url.endsWith('/metric-groups')
      ? Promise.resolve(jsonResponse([{ id: 'group-delivery', name: 'Delivery', position: 0 }]))
      : serve(url, init);
}
