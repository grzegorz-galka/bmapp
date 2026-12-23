/** Shared fixtures for the board's tests: one team, its meetings, and a board. */
import { vi } from 'vitest';
import type { Meeting, MeetingList } from '../../api/meetings';
import type {
  Aggregate,
  AggregateGap,
  BoardMetric,
  Colour,
  DerivedValue,
  MeetingBoard,
  Metric,
  LinkedMetricType,
  MetricDefinition,
  MetricGroup,
  MetricParent,
  MetricTrend,
  Threshold,
} from '../../api/metrics';
import type { TeamDetail } from '../../api/teams';
import type { PulseAnswerRead, PulseRating, PulseResults, PulseStatus } from '../../api/pulse';
import type { ItemState, ProblemRead, TaskRead } from '../../api/items';

export const TEAM_ID = 'team-1';
export const LEADER = 'anna@example.com';
export const MEMBER = 'bartek@example.com';
export const ADMIN = 'admin@example.com';
/** Display names unlike their emails, so a test can tell which one is shown. */
export const LEADER_NAME = 'Anna Nowak';
export const MEMBER_NAME = 'Bartek Wiśniewski';

/** The display name the API derives from an email when no name is stored. */
export function derivedName(email: string): string {
  return (email.split('@')[0] ?? email)
    .split(/[._]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
/** A Monday morning: the 7th has been, the 14th is coming. */
export const MONDAY = new Date('2026-10-12T08:00:00Z');

export const TEAM: TeamDetail = {
  id: TEAM_ID,
  name: 'Platform',
  board: { id: 'board-1', name: 'Platform', schedule: { weekday: 3, time: '13:00' } },
  members: [
    {
      employee_id: 'emp-anna',
      email: LEADER,
      display_name: LEADER_NAME,
      is_leader: true,
      is_deputy: false,
    },
    {
      employee_id: 'emp-bartek',
      email: MEMBER,
      display_name: MEMBER_NAME,
      is_leader: false,
      is_deputy: false,
    },
  ],
};

export function meeting(date: string): Meeting {
  return {
    id: `m-${date}`,
    team_id: TEAM_ID,
    date,
    time: '13:00',
    starts_at: `${date}T11:00:00Z`,
    host: null,
  };
}

export const MEETINGS: MeetingList = {
  schedule: { weekday: 3, time: '13:00' },
  proposed: { date: '2026-10-28', time: '13:00' },
  meetings: ['2026-09-30', '2026-10-07', '2026-10-14', '2026-10-21'].map(meeting),
};

export const FINANCE: MetricGroup = { id: 'group-finance', name: 'Finance', position: 0 };

export function definition(overrides: Partial<MetricDefinition> = {}): MetricDefinition {
  return {
    id: 'metric-revenue',
    team_id: TEAM_ID,
    team: { id: TEAM_ID, name: 'Platform' },
    inherited: false,
    metric_type: null,
    name: 'Revenue',
    unit: '%',
    decimals: 1,
    value_domain: 'number',
    direction: 'higher_is_better',
    group: FINANCE,
    position: 0,
    owner: null,
    retired: false,
    hidden: false,
    derivation: null,
    project: null,
    product: null,
    ...overrides,
  };
}

/** The team the board inherits a metric from. */
export const CKIP = { id: 'team-ckip', name: 'CKI-P' } as const;

/** CKI-P's "OTIF-Etap", placed read-only on this board. */
export function inheritedDefinition(overrides: Partial<MetricDefinition> = {}): MetricDefinition {
  return definition({
    id: 'metric-otif',
    team_id: CKIP.id,
    team: CKIP,
    inherited: true,
    name: 'OTIF-Etap',
    unit: '',
    decimals: 0,
    ...overrides,
  });
}

/** Its tile: 92 from CKI-P's meeting of 2026-10-13, in the week of the board's of the 14th. */
export function inheritedTile(overrides: Partial<BoardMetric> = {}): BoardMetric {
  return tile({
    metric: inheritedDefinition(),
    value: '92',
    status: 'green',
    read_at: { meeting_id: 'm-ckip-2026-10-13', date: '2026-10-13' },
    ...overrides,
  });
}

/** The standard RAG type, saying only what red means. */
export const RAG_TYPE: LinkedMetricType = {
  id: 'type-rag',
  name: 'RAG Status',
  green_meaning: null,
  amber_meaning: null,
  red_meaning: 'The deadline or budget will be missed',
};

/** A metric whose value is red, amber or green itself. */
export function ragDefinition(overrides: Partial<MetricDefinition> = {}): MetricDefinition {
  return definition({
    id: 'metric-health',
    name: 'Health',
    unit: '',
    decimals: 0,
    value_domain: 'rag',
    direction: null,
    metric_type: RAG_TYPE,
    ...overrides,
  });
}

export function threshold(overrides: Partial<Threshold> = {}): Threshold {
  return {
    id: 'th-1',
    metric_id: 'metric-revenue',
    effective_from: '2026-07-01',
    // Recorded before target values: read as its boundaries alone.
    target_value: null,
    green_pct: null,
    amber_pct: null,
    green_lo: '95',
    green_hi: null,
    amber_lo: '85',
    amber_hi: null,
    reason: 'Plan',
    recorded_by_email: LEADER,
    recorded_by_display_name: LEADER_NAME,
    recorded_at: '2026-07-01T08:00:00Z',
    ...overrides,
  };
}

export function tile(overrides: Partial<BoardMetric> = {}): BoardMetric {
  return {
    metric: definition(),
    threshold: threshold(),
    value: '90',
    rag: null,
    status: 'amber',
    set_by_hand: false,
    comment: null,
    manual_status: null,
    previous: '85',
    previous_rag: null,
    change: '5',
    improvement: true,
    previous_4: '80',
    previous_4_rag: null,
    change_4: '10',
    improvement_4: true,
    sparkline: [
      { meeting_id: 'm-2026-10-07', date: '2026-10-07', value: '85', rag: null, status: 'amber' },
      { meeting_id: 'm-2026-10-14', date: '2026-10-14', value: '90', rag: null, status: 'amber' },
    ],
    read_at: null,
    fallback: [],
    ...overrides,
  };
}

export function board(date: string, overrides: Partial<MeetingBoard> = {}): MeetingBoard {
  return {
    meeting: meeting(date),
    editable: date === '2026-10-07' || date === '2026-10-14',
    // Every metric is in; the team's two members still owe the pulse check (noPulse).
    completeness: { recorded: 1, total: 1, missing: [], owing: 2 },
    metrics: [tile()],
    ...overrides,
  };
}

/** A RAG metric's tile: amber, after red a week and green four meetings ago. */
export function ragTile(overrides: Partial<BoardMetric> = {}): BoardMetric {
  return tile({
    metric: ragDefinition(),
    threshold: null,
    value: null,
    rag: 'amber',
    status: 'amber',
    comment: 'Waiting for a decision',
    previous: null,
    previous_rag: 'red',
    change: null,
    improvement: true,
    previous_4: null,
    previous_4_rag: 'green',
    change_4: null,
    improvement_4: false,
    sparkline: [
      { meeting_id: 'm-2026-10-07', date: '2026-10-07', value: null, rag: 'red', status: 'red' },
      {
        meeting_id: 'm-2026-10-14',
        date: '2026-10-14',
        value: null,
        rag: 'amber',
        status: 'amber',
      },
    ],
    ...overrides,
  });
}

/** An active project of the team, as every metric read names it. */
export function projectParent(code: string): MetricParent {
  return { project: { id: `project-${code}`, code, name: code, active: true }, product: null };
}

/** An active product of the team, as every metric read names it. */
export function productParent(name: string): MetricParent {
  return { project: null, product: { id: `product-${name}`, name, active: true } };
}

/** A project or product of the board's own team an aggregate finds no metric of. */
export function gap(parent: MetricParent): AggregateGap {
  return { ...parent, team: { id: TEAM_ID, name: TEAM.name } };
}

/** The count of red over all active projects' "RAG Status"; overridden for another aggregate. */
export function aggregateOf(overrides: Partial<Aggregate> = {}): Aggregate {
  return {
    scope: 'projects',
    metric_type: { id: RAG_TYPE.id, name: RAG_TYPE.name, value_domain: 'rag' },
    colour: 'red',
    without_metric: [],
    ...overrides,
  };
}

/** A project's or product's metric an aggregate finds; a colour is a RAG status, else a number. */
export interface FoundMetric {
  parent: MetricParent;
  name?: string;
  value: string;
}

const isColour = (value: string): value is Colour => ['red', 'amber', 'green'].includes(value);

/** "PRJ-041", "PRJ-042"... each with a "Health" of the given status or number. */
export function foundIn(...values: string[]): FoundMetric[] {
  return values.map((value, index) => ({ parent: projectParent(`PRJ-04${index + 1}`), value }));
}

/**
 * What deriving an aggregate answers at a meeting. Its sources also serve as
 * the metric's own list: see `aggregateMetric`.
 */
export function aggregateAnswer(
  value: string,
  found: FoundMetric[],
  overrides: Partial<Pick<DerivedValue, 'kind' | 'aggregate'>> = {},
  date = '2026-10-14',
): DerivedValue {
  return {
    value,
    kind: 'colour_count',
    aggregate: aggregateOf(),
    sources: found.map(({ parent, name = 'Health', value: each }) => ({
      team: { id: TEAM_ID, name: TEAM.name },
      metric: { id: `metric-${parent.project?.code ?? parent.product?.name}`, name, ...parent },
      meeting_id: `m-${date}`,
      date,
      value: isColour(each) ? null : each,
      rag: isColour(each) ? each : null,
      previous: null,
      weight: null,
      fallback: false,
    })),
    ...overrides,
  };
}

/** The board's own metric "At risk", worked out as `answer` was. */
export function aggregateMetric(
  { kind, sources, aggregate }: DerivedValue,
  overrides: Partial<MetricDefinition> = {},
): MetricDefinition {
  return definition({
    id: 'metric-at-risk',
    name: 'At risk',
    unit: '',
    decimals: 0,
    direction: 'lower_is_better',
    derivation: {
      kind,
      sources: sources.map(({ team, metric, weight }) => ({ team, metric, weight })),
      aggregate,
    },
    ...overrides,
  });
}

export const TREND: MetricTrend = {
  metric: definition(),
  points: [
    {
      meeting_id: 'm-2026-08-26',
      date: '2026-08-26',
      value: '91',
      rag: null,
      status: 'green',
      set_by_hand: false,
      manual_status: null,
      comment: 'Ahead of plan',
      threshold: threshold({ id: 'th-july', green_lo: '90', amber_lo: '80' }),
      read_at: null,
      fallback: [],
    },
    {
      meeting_id: 'm-2026-09-02',
      date: '2026-09-02',
      value: '91',
      rag: null,
      status: 'amber',
      set_by_hand: false,
      manual_status: null,
      comment: null,
      threshold: threshold({ id: 'th-sep', effective_from: '2026-09-01' }),
      read_at: null,
      fallback: [],
    },
  ],
  corrections: [],
};

const RATING_STATUS: Record<PulseRating, PulseStatus> = {
  5: 'green',
  4: 'green',
  3: 'amber',
  2: 'red',
  1: 'red',
};

export function pulseAnswer(
  email: string,
  rating: PulseRating,
  overrides: Partial<PulseAnswerRead> = {},
): PulseAnswerRead {
  return {
    employee_id: `emp-${email.split('@')[0] ?? email}`,
    email,
    display_name: derivedName(email),
    rating,
    status: RATING_STATUS[rating],
    positive: `${email} positive`,
    negative: `${email} negative`,
    better: `${email} better`,
    updated_at: '2026-10-12T08:00:00Z',
    ...overrides,
  };
}

/** The spec's meeting: 7 answers of 11, rated 5, 4, 4, 4, 3, 3 and 2. */
export const SEVEN_ANSWERS: PulseAnswerRead[] = (
  [
    ['ala', 5],
    ['bartek', 4],
    ['celina', 4],
    ['darek', 4],
    ['ewa', 3],
    ['franek', 3],
    ['gosia', 2],
  ] as const
).map(([name, rating]) => pulseAnswer(`${name}@example.com`, rating));

export const FOUR_MISSING = ['hania', 'igor', 'jan', 'kasia'].map((name) => ({
  employee_id: `emp-${name}`,
  email: `${name}@example.com`,
  display_name: derivedName(`${name}@example.com`),
}));

/** A meeting's pulse results as a member reads them: 7 of 11, averaging 3.57. */
export function pulseResults(
  meetingId = 'm-2026-10-14',
  overrides: Partial<PulseResults> = {},
): PulseResults {
  return {
    meeting_id: meetingId,
    editable: meetingId === 'm-2026-10-07' || meetingId === 'm-2026-10-14',
    answered: 7,
    members: 11,
    average: '3.57',
    status: 'amber',
    previous: { meeting_id: 'm-2026-10-07', date: '2026-10-07', average: '3.80' },
    change: '-0.23',
    distribution: { '1': 0, '2': 1, '3': 2, '4': 3, '5': 1 },
    trend: [
      {
        meeting_id: 'm-2026-10-07',
        date: '2026-10-07',
        average: '3.80',
        status: 'amber',
        answered: 10,
      },
      { meeting_id: meetingId, date: '2026-10-14', average: '3.57', status: 'amber', answered: 7 },
    ],
    answers: SEVEN_ANSWERS,
    missing: FOUR_MISSING,
    missing_count: 4,
    own: null,
    elsewhere: null,
    ...overrides,
  };
}

/** A meeting at which nobody has answered. */
export function noPulse(meetingId: string, overrides: Partial<PulseResults> = {}): PulseResults {
  return pulseResults(meetingId, {
    answered: 0,
    members: 2,
    average: null,
    status: 'no_data',
    previous: null,
    change: null,
    distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
    trend: [],
    answers: [],
    missing: TEAM.members.map(({ employee_id, email, display_name }) => ({
      employee_id,
      email,
      display_name,
    })),
    missing_count: 2,
    ...overrides,
  });
}

/** An active problem raised at the coming meeting, with nothing optional set. */
export function problem(overrides: Partial<ProblemRead> = {}): ProblemRead {
  return {
    id: 'problem-1',
    team_id: TEAM_ID,
    summary: 'Builds are flaky',
    reason: 'Shared test database',
    solution: '',
    responsible: null,
    due_on: null,
    metric: null,
    stage: 'not_started',
    archived: false,
    overdue: false,
    raised_at: '2026-10-12T08:00:00Z',
    raised_meeting: { id: 'm-2026-10-14', date: '2026-10-14' },
    closed_at: null,
    closed_meeting: null,
    updated_at: '2026-10-12T08:00:00Z',
    ...overrides,
  };
}

/** An active task raised at the coming meeting, with nothing optional set. */
export function task(overrides: Partial<TaskRead> = {}): TaskRead {
  return {
    id: 'task-1',
    team_id: TEAM_ID,
    summary: 'Update the agenda',
    details: '',
    problem: null,
    responsible: null,
    due_on: null,
    metric: null,
    stage: 'not_started',
    archived: false,
    overdue: false,
    raised_at: '2026-10-12T08:00:00Z',
    raised_meeting: { id: 'm-2026-10-14', date: '2026-10-14' },
    closed_at: null,
    closed_meeting: null,
    updated_at: '2026-10-12T08:00:00Z',
    ...overrides,
  };
}

/** A team's problems and tasks by state, as the two list endpoints return them. */
export interface ItemFixtures {
  problems: Record<ItemState, ProblemRead[]>;
  tasks: Record<ItemState, TaskRead[]>;
}

export function noItems(): ItemFixtures {
  return { problems: { active: [], archived: [] }, tasks: { active: [], archived: [] } };
}

export function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

export function errorResponse(status: number, field: string | null, code: string) {
  return jsonResponse({ errors: [{ field, code, message: 'developer text' }] }, status);
}

export interface Fixtures {
  boards: Record<string, MeetingBoard>;
  trend: MetricTrend;
  /** Pulse results by meeting id; a meeting not listed has no answers. */
  pulse?: Record<string, PulseResults>;
  /** The team's problems and tasks; none when left out. */
  items?: ItemFixtures;
  /** The board's metrics as the settings list them; the one tile's metric when left out. */
  metrics?: Metric[];
  /** What deriving a metric's number answers; refused as not derived when left out. */
  derive?: (url: string) => Response;
  write: (url: string, init: RequestInit) => Response;
}

/**
 * A fetch that answers every read the board makes from `fixtures`, and every
 * write with `fixtures.write`. Mutate `fixtures` in a test to change answers.
 */
export function serveBoard(fetchMock: ReturnType<typeof vi.fn>, fixtures: Fixtures) {
  fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
    if (init.method && init.method !== 'GET') return Promise.resolve(fixtures.write(url, init));
    const boardMatch = /\/meetings\/([^/]+)\/board$/.exec(url);
    if (boardMatch) {
      const found = fixtures.boards[decodeURIComponent(boardMatch[1] ?? '')];
      return Promise.resolve(
        found ? jsonResponse(found) : errorResponse(404, null, 'meeting.not_found'),
      );
    }
    if (url.endsWith('/derivation')) {
      return Promise.resolve(fixtures.derive?.(url) ?? errorResponse(404, null, 'derivation.none'));
    }
    const pulseMatch = /\/meetings\/([^/]+)\/pulse$/.exec(url);
    if (pulseMatch) {
      const meetingId = decodeURIComponent(pulseMatch[1] ?? '');
      return Promise.resolve(jsonResponse(fixtures.pulse?.[meetingId] ?? noPulse(meetingId)));
    }
    const itemsMatch = /\/(problems|tasks)\?state=(active|archived)$/.exec(url);
    if (itemsMatch) {
      const kind = itemsMatch[1] as 'problems' | 'tasks';
      const state = itemsMatch[2] as ItemState;
      return Promise.resolve(jsonResponse((fixtures.items ?? noItems())[kind][state]));
    }
    if (url.endsWith('/meetings')) return Promise.resolve(jsonResponse(MEETINGS));
    if (url.endsWith('/metrics')) {
      return Promise.resolve(
        jsonResponse(fixtures.metrics ?? [{ ...definition(), threshold: null }]),
      );
    }
    if (url.endsWith('/trend')) return Promise.resolve(jsonResponse(fixtures.trend));
    if (url.endsWith('/thresholds')) {
      return Promise.resolve(
        jsonResponse([threshold({ id: 'th-sep', effective_from: '2026-09-01' }), threshold()]),
      );
    }
    return Promise.resolve(jsonResponse(TEAM));
  });
}

/** The writes the page made, as [url, init] pairs. */
export function writesOf(fetchMock: ReturnType<typeof vi.fn>): [string, RequestInit][] {
  const calls = fetchMock.mock.calls as [string, RequestInit | undefined][];
  return calls.filter(
    (call): call is [string, RequestInit] =>
      call[1]?.method !== undefined && call[1].method !== 'GET',
  );
}
