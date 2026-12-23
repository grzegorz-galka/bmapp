/**
 * The metric detail. One test per scenario of "The metric detail" in
 * specs/metric-values/spec.md, then what it lists beneath the chart: the
 * values grid ("The metric detail's values grid") and that it opens as a
 * modal over the header ("The metric detail is not covered").
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MetricDetail, trendRows } from './MetricDetail';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';
import { stubDialog } from '../auth/dialogStub';
import type {
  Colour,
  DerivationKind,
  DerivedValue,
  MetricDefinition,
  MetricTrend,
} from '../../api/metrics';
import { sameDecimal } from './derivationMessages';
import {
  aggregateAnswer,
  aggregateMetric,
  aggregateOf,
  CKIP,
  definition,
  inheritedDefinition,
  errorResponse,
  foundIn,
  jsonResponse,
  LEADER_NAME,
  productParent,
  projectParent,
  gap,
  ragDefinition,
  serveBoard,
  TEAM_ID,
  threshold,
  TREND,
  writesOf,
  type Fixtures,
} from './boardFixture';

const fetchMock = vi.fn();

beforeAll(stubDialog);
let fixtures: Fixtures;

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fixtures = { boards: {}, trend: TREND, write: () => jsonResponse({}) };
  serveBoard(fetchMock, fixtures);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderDetail(onClose = () => {}, metric = definition(), language: Language = 'en') {
  await renderWithLanguage(
    <MetricDetail teamId={TEAM_ID} metric={metric} onClose={onClose} />,
    language,
  );
  return screen.getByRole('dialog', { name: 'Revenue' });
}

describe('the metric detail', () => {
  it('steps the threshold line at the meeting from which the new version applies', async () => {
    // Scenario: The chart shows a threshold change as a step.
    const dialog = await renderDetail();

    expect(
      await within(dialog).findByRole('img', { name: 'Trend of Revenue' }),
    ).toBeInTheDocument();
    const table = await within(dialog).findByRole('table', { name: en.detail.chartData });
    const rows = within(table).getAllByRole('row').slice(1);
    // The unit follows a no-break space; read it as an ordinary one.
    expect(rows.map((row) => row.textContent?.replace(/\u00a0/g, ' '))).toEqual([
      'Wed, 26 Aug 202691.0 %GreenGreen from 90.0 %, amber from 80.0 %',
      'Wed, 2 Sept 202691.0 %AmberGreen from 95.0 %, amber from 85.0 %',
    ]);
  });

  it('the chart shows the target value', async () => {
    // Scenario: The chart shows the target value.
    const version = (id: string, from: string, target: string, green: string, amber: string) =>
      threshold({
        id,
        effective_from: from,
        target_value: target,
        green_pct: '0',
        amber_pct: '5',
        green_lo: green,
        amber_lo: amber,
      });
    fixtures.trend = {
      ...TREND,
      points: [
        { ...TREND.points[0]!, threshold: version('th-376', '2026-08-01', '376', '376', '357.2') },
        {
          ...TREND.points[1]!,
          threshold: version('th-395', '2026-09-01', '395', '395', '375.25'),
        },
      ],
    };

    expect(
      trendRows(fixtures.trend.points).map((row) => [
        row.date,
        row.target,
        row.greenLo,
        row.amberLo,
      ]),
    ).toEqual([
      ['2026-08-26', 376, 376, 357.2],
      ['2026-09-02', 395, 395, 375.25],
    ]);
    // A version recorded before target values has none to draw.
    expect(trendRows(TREND.points).map((row) => row.target)).toEqual([null, null]);

    const dialog = await renderDetail();
    const table = await within(dialog).findByRole('table', { name: en.detail.chartData });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent?.replace(/\u00a0/g, ' '))).toEqual([
      'Wed, 26 Aug 202691.0 %GreenTarget value 376.0 % · green −0% · amber −5%',
      'Wed, 2 Sept 202691.0 %AmberTarget value 395.0 % · green −0% · amber −5%',
    ]);
  });

  it('plots each meeting against the boundaries in force on its own date', () => {
    const rows = trendRows(TREND.points);

    expect(rows.map((row) => [row.date, row.value, row.greenLo, row.amberLo])).toEqual([
      ['2026-08-26', 91, 90, 80],
      ['2026-09-02', 91, 95, 85],
    ]);
    expect(rows.every((row) => row.greenHi === null && row.amberHi === null)).toBe(true);
  });

  it('leaves a meeting with no number or no threshold as a gap', () => {
    const [row] = trendRows([
      { ...TREND.points[0]!, value: null, status: 'no_data', threshold: null },
    ]);

    expect(row).toMatchObject({ value: null, greenLo: null, amberLo: null });
  });

  it('The values are shown as a grid', async () => {
    fixtures.trend = {
      ...TREND,
      points: [
        ...TREND.points,
        {
          ...TREND.points[1]!,
          meeting_id: 'm-2026-10-13',
          date: '2026-10-13',
          value: '95.3',
          status: 'green',
          comment: 'Back on plan',
        },
      ],
    };
    const dialog = await renderDetail(() => {}, definition(), 'pl');

    const grid = await within(dialog).findByRole('table', { name: pl.detail.valuesHeading });
    const header = within(grid)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(header).toEqual([
      pl.detail.date,
      pl.detail.value,
      pl.detail.status,
      pl.detail.commentColumn,
    ]);
    const rows = within(grid)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent?.replace(/\u00a0/g, ' '));
    // Newest first; the date as ISO in either language, the number in Polish.
    expect(rows).toEqual([
      `2026-10-1395,3 %${pl.status.green}Back on plan`,
      `2026-09-0291,0 %${pl.status.amber}`,
      `2026-08-2691,0 %${pl.status.green}Ahead of plan`,
    ]);
  });

  it('A metric without values', async () => {
    fixtures.trend = {
      ...TREND,
      points: TREND.points.map((point) => ({
        ...point,
        value: null,
        manual_status: null,
        comment: null,
        status: 'no_data' as const,
      })),
    };
    const dialog = await renderDetail();

    expect(await within(dialog).findByText(en.detail.noValues)).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('table', { name: en.detail.valuesHeading }),
    ).not.toBeInTheDocument();
  });

  it('opens as a modal dialog, above the header in the top layer', async () => {
    // Scenario: The header does not cover the detail (the layout half is the e2e flow's).
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const dialog = await renderDetail();

    expect(dialog.tagName).toBe('DIALOG');
    expect(showModal).toHaveBeenCalledOnce();
    showModal.mockRestore();
  });

  it('closes on Escape', async () => {
    const onClose = vi.fn();
    const dialog = await renderDetail(onClose);

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('lists the threshold history and the corrections', async () => {
    const trend: MetricTrend = {
      ...TREND,
      corrections: [
        {
          id: 'c-1',
          meeting_id: 'm-2026-08-26',
          old_value: '12',
          old_manual_status: null,
          old_rag: null,
          old_comment: null,
          new_value: '13',
          new_manual_status: null,
          new_rag: null,
          new_comment: null,
          reason: 'Late invoice booked',
          corrected_by_email: 'admin@example.com',
          corrected_by_display_name: 'Admin',
          corrected_at: '2026-09-10T09:00:00Z',
        },
      ],
    };
    fixtures.trend = trend;
    const dialog = await renderDetail();

    expect(await within(dialog).findByText(/Late invoice booked/)).toHaveTextContent('Admin');
    expect(dialog).toHaveTextContent('Wed, 26 Aug 2026 12.0 % → 13.0 %');
    expect(await within(dialog).findByText(/Effective from Tue, 1 Sept 2026/)).toBeInTheDocument();
    expect(dialog).toHaveTextContent(`Plan · ${LEADER_NAME}`);
    expect(dialog).not.toHaveTextContent('@');
  });

  it('says when nothing has been corrected', async () => {
    const dialog = await renderDetail();

    expect(await within(dialog).findByText(en.detail.noCorrections)).toBeInTheDocument();
  });

  it('closes from its button, which has the focus when it opens', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    const dialog = await renderDetail(onClose);

    const close = within(dialog).getByRole('button', { name: en.detail.close });
    expect(close).toHaveFocus();
    await user.click(close);

    expect(onClose).toHaveBeenCalledOnce();
  });
});

/*
 * "The metric detail lists a derived value's sources", from
 * specs/derived-metrics: a collapsed section for the meeting the board shows,
 * derived again when opened, compared with the recorded number exactly.
 */
describe('the metric detail lists a derived value’s sources', () => {
  const UNITS = ['BPW', 'CKBiR', 'CKI-P', 'CKI-W', 'ODM', 'CKI-S'];
  const NUMBERS = ['90', '97', '87', '83', '105', '101'];
  const PLATFORM = { id: TEAM_ID, name: 'Platform' };
  const SHOWN = { id: 'm-2026-11-04', date: '2026-11-04' };

  function otif(kind: DerivationKind = 'mean') {
    return definition({
      id: 'metric-otif',
      name: 'OTIF E',
      derivation: {
        kind,
        sources: UNITS.map((unit) => ({
          team: PLATFORM,
          metric: { id: `metric-${unit}`, name: `OTIF E: ${unit}`, project: null, product: null },
          weight: null,
        })),
        aggregate: null,
      },
    });
  }

  function derived(overrides: Partial<DerivedValue> = {}): DerivedValue {
    return {
      value: '93.833333',
      kind: 'mean',
      sources: UNITS.map((unit, index) => ({
        team: PLATFORM,
        metric: { id: `metric-${unit}`, name: `OTIF E: ${unit}`, project: null, product: null },
        meeting_id: SHOWN.id,
        date: SHOWN.date,
        value: NUMBERS[index]!,
        rag: null,
        previous: null,
        weight: null,
        fallback: false,
      })),
      aggregate: null,
      ...overrides,
    };
  }

  function deriveUrls(): string[] {
    return (fetchMock.mock.calls as [string][])
      .map(([url]) => url)
      .filter((url) => url.endsWith('/derivation'));
  }

  async function renderSources(
    metric: MetricDefinition = otif(),
    recorded: string | null = '93.833333',
    language: Language = 'en',
  ) {
    await renderWithLanguage(
      <MetricDetail
        teamId={TEAM_ID}
        metric={metric}
        onClose={() => {}}
        meeting={SHOWN}
        recorded={recorded}
      />,
      language,
    );
    const dialog = screen.getByRole('dialog', { name: metric.name });
    // The trend has loaded, so anything the detail asks for on opening has been asked.
    await within(dialog).findByRole('img', { name: /OTIF E|Revenue/ });
    return dialog;
  }

  async function openSources(dialog: HTMLElement, heading: string = en.detail.sourcesHeading) {
    const user = userEvent.setup();
    await user.click(within(dialog).getByText(heading));
    return user;
  }

  const text = (element: Element | null) => element?.textContent?.replace(/\u00a0/g, ' ') ?? '';

  function sourceRows(dialog: HTMLElement): string[][] {
    const table = within(dialog).getByRole('table', { name: 'The sources of OTIF E' });
    return within(table)
      .getAllByRole('row')
      .map((row) => Array.from(row.children).map((cell) => text(cell)));
  }

  beforeEach(() => {
    fixtures.derive = () => jsonResponse(derived());
  });

  it('The sources are listed', async () => {
    const dialog = await renderSources();

    await openSources(dialog);

    expect(await within(dialog).findByText(/^Derived:/)).toBeInTheDocument();
    expect(deriveUrls()).toEqual([
      `/api/teams/${TEAM_ID}/meetings/${SHOWN.id}/metrics/metric-otif/derivation`,
    ]);
    expect(sourceRows(dialog)).toEqual([
      ['Team', 'Metric', 'Meeting', 'Number'],
      ...UNITS.map((unit, index) => [
        'Platform',
        `OTIF E: ${unit}`,
        'Wed, 4 Nov 2026',
        NUMBERS[index]!,
      ]),
    ]);
    expect(text(within(dialog).getByText(/^Derived:/))).toBe('Derived: 93.833333 %');
    expect(within(dialog).getByText(/Worked out again/)).toHaveTextContent('Wed, 4 Nov 2026');
    // Nothing is recorded.
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it('lists a weighted mean’s weights', async () => {
    fixtures.derive = () =>
      jsonResponse(
        derived({
          kind: 'weighted_mean',
          value: '90.8',
          sources: derived()
            .sources.slice(0, 3)
            .map((source, index) => ({ ...source, weight: ['3', '1', '0.5'][index]! })),
        }),
      );
    const dialog = await renderSources(otif('weighted_mean'), null, 'pl');

    await openSources(dialog, pl.detail.sourcesHeading);
    await within(dialog).findByText(/^Wyliczono:/);

    const table = within(dialog).getByRole('table', { name: 'Źródła wskaźnika OTIF E' });
    expect(
      within(table)
        .getAllByRole('row')
        .map((row) => text(row.lastElementChild)),
    ).toEqual([pl.detail.sourceWeight, '3', '1', '0,5']);
  });

  it('lists a delta’s previous number and date', async () => {
    fixtures.derive = () =>
      jsonResponse(
        derived({
          kind: 'delta',
          value: '4',
          sources: [
            {
              ...derived().sources[0]!,
              value: '94',
              previous: { meeting_id: 'm-2026-10-28', date: '2026-10-28', value: '90' },
            },
          ],
        }),
      );
    const dialog = await renderSources(otif('delta'), '4');

    await openSources(dialog);
    await within(dialog).findByText(/^Derived:/);

    expect(sourceRows(dialog)).toEqual([
      ['Team', 'Metric', 'Meeting', 'Number', 'Previous'],
      ['Platform', 'OTIF E: BPW', 'Wed, 4 Nov 2026', '94', '90 on Wed, 28 Oct 2026'],
    ]);
  });

  it('Nothing is derived until the section is opened', async () => {
    const dialog = await renderSources();

    expect(within(dialog).getByText(en.detail.sourcesHeading)).toBeInTheDocument();
    expect(within(dialog).queryByRole('table', { name: 'The sources of OTIF E' })).toBeNull();
    expect(deriveUrls()).toEqual([]);

    // Opened, closed and opened again: derived once, the answer kept.
    const user = await openSources(dialog);
    await within(dialog).findByText(/^Derived:/);
    await user.click(within(dialog).getByText(en.detail.sourcesHeading));
    await user.click(within(dialog).getByText(en.detail.sourcesHeading));
    expect(deriveUrls()).toHaveLength(1);
  });

  it('The sources have changed since the value was recorded', async () => {
    fixtures.derive = () =>
      jsonResponse(
        derived({
          value: '94.333333',
          sources: derived().sources.map((source, index) =>
            index === 5 ? { ...source, value: '104' } : source,
          ),
        }),
      );
    const dialog = await renderSources(otif(), '93.833333');

    await openSources(dialog);

    expect(text(await within(dialog).findByText(/^Derived:/))).toBe('Derived: 94.333333 %');
    expect(sourceRows(dialog).at(-1)).toEqual([
      'Platform',
      'OTIF E: CKI-S',
      'Wed, 4 Nov 2026',
      '104',
    ]);
    expect(text(within(dialog).getByText(/have changed/))).toBe(
      'The sources have changed since the value was recorded: 93.833333 % was recorded, they now give 94.333333 %.',
    );
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it('The value matches its sources', async () => {
    // A recorded NUMERIC(21, 6) travels with its six places; a sum is exact.
    fixtures.derive = () => jsonResponse(derived({ kind: 'sum', value: '19.5' }));
    const dialog = await renderSources(otif('sum'), '19.500000');

    await openSources(dialog);

    expect(text(await within(dialog).findByText(/^Derived:/))).toBe('Derived: 19.5 %');
    expect(within(dialog).queryByText(/have changed/)).not.toBeInTheDocument();
  });

  it('No value recorded yet', async () => {
    const dialog = await renderSources(otif(), null);

    await openSources(dialog);

    expect(text(await within(dialog).findByText(/^Derived:/))).toBe('Derived: 93.833333 %');
    expect(sourceRows(dialog)).toHaveLength(1 + UNITS.length);
    expect(within(dialog).queryByText(/have changed/)).not.toBeInTheDocument();
  });

  it('A source is missing now', async () => {
    fixtures.derive = () =>
      errorResponse(409, `sources[${UNITS.indexOf('CKI-S')}]`, 'derivation.source_missing');
    const dialog = await renderSources();

    await openSources(dialog);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'OTIF E: CKI-S has no number for that week.',
    );
    expect(within(dialog).queryByText(/^Derived:/)).not.toBeInTheDocument();
  });

  it('A metric that is not derived', async () => {
    const dialog = await renderSources(definition(), '91');

    expect(within(dialog).queryByText(en.detail.sourcesHeading)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('group')).not.toBeInTheDocument();
    expect(deriveUrls()).toEqual([]);
  });
});

/*
 * "The metric detail lists an aggregate's sources", from specs/derived-metrics:
 * what is active today, named by its project or product.
 */
describe('the metric detail lists an aggregate’s sources', () => {
  const SHOWN = { id: 'm-2026-10-07', date: '2026-10-07' };

  async function openAggregate(
    metric: MetricDefinition,
    recorded: string | null,
    language: Language = 'en',
  ) {
    await renderWithLanguage(
      <MetricDetail
        teamId={TEAM_ID}
        metric={metric}
        onClose={() => {}}
        meeting={SHOWN}
        recorded={recorded}
      />,
      language,
    );
    const dialog = screen.getByRole('dialog', { name: 'At risk' });
    const { sourcesHeading } = (language === 'pl' ? pl : en).detail;
    await userEvent.setup().click(within(dialog).getByText(sourcesHeading));
    const table = await within(dialog).findByRole('table', { name: /^(The sources|Źródła)/ });
    const rows = within(table)
      .getAllByRole('row')
      .map((row) => Array.from(row.children).map((cell) => cell.textContent));
    return { dialog, table, rows };
  }

  it('RAG statuses are listed in words', async () => {
    const answer = aggregateAnswer(
      '1',
      foundIn('red', 'amber', 'green'),
      { aggregate: aggregateOf({ without_metric: [gap(projectParent('PRJ-050'))] }) },
      SHOWN.date,
    );
    fixtures.derive = () => jsonResponse(answer);

    const { dialog, table, rows } = await openAggregate(aggregateMetric(answer), '1.000000', 'pl');

    expect(rows.map((row) => [row[1], row[3]])).toEqual([
      [pl.detail.sourceMetric, 'Status'],
      ['PRJ-041 · Health', 'Czerwony'],
      ['PRJ-042 · Health', 'Żółty'],
      ['PRJ-043 · Health', 'Zielony'],
    ]);
    // In the status colours, as everywhere a status is shown.
    expect(within(table).getByText('Czerwony')).toHaveAttribute('data-status', 'red');
    expect(within(dialog).getByText('Wyliczono: 1')).toBeInTheDocument();
    expect(within(dialog).getByText(/z projektów aktywnych dzisiaj/)).toBeInTheDocument();
    expect(within(dialog).getByText('Brak wskaźnika tego typu: PRJ-050.')).toBeInTheDocument();
    expect(within(dialog).queryByText(/zmieniły się/)).not.toBeInTheDocument();
  });

  it('A project added since', async () => {
    // The board finds PRJ-043 today; the answer for the closed meeting leaves it out.
    const today = aggregateAnswer('2', foundIn('red', 'green', 'red'));
    fixtures.derive = () =>
      jsonResponse(aggregateAnswer('1', foundIn('red', 'green'), {}, SHOWN.date));

    const { dialog, rows } = await openAggregate(aggregateMetric(today), '1.000000');

    expect(rows.slice(1).map((row) => row[1])).toEqual(['PRJ-041 · Health', 'PRJ-042 · Health']);
    expect(within(dialog).getByText('Derived: 1')).toBeInTheDocument();
    expect(within(dialog).queryByText(/PRJ-043/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/have changed/)).not.toBeInTheDocument();
  });

  it('A project closed since', async () => {
    const answer = aggregateAnswer('1', foundIn('red', 'green'), {}, SHOWN.date);
    fixtures.derive = () => jsonResponse(answer);

    const { dialog } = await openAggregate(aggregateMetric(answer), '2.000000');

    expect(within(dialog).getByText('Derived: 1')).toBeInTheDocument();
    expect(within(dialog).getByText(/have changed/)).toHaveTextContent(
      'The values or the active projects have changed since: 2 was recorded, they now give 1.',
    );
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it("names a gap of another team's with its team", async () => {
    const answer = aggregateAnswer('1', foundIn('red', 'green'), {}, SHOWN.date);
    answer.aggregate = aggregateOf({
      without_metric: [gap(projectParent('PRJ-050')), { ...projectParent('PRJ-060'), team: CKIP }],
    });
    fixtures.derive = () => jsonResponse(answer);

    const { dialog } = await openAggregate(aggregateMetric(answer), '1.000000');

    expect(within(dialog).getByText(/^No metric of this type/)).toHaveTextContent(
      'No metric of this type: PRJ-050, PRJ-060 (CKI-P).',
    );
  });

  it('lists the numbers of products', async () => {
    const answer = aggregateAnswer(
      '30.5',
      [
        { parent: productParent('Portal'), value: '10' },
        { parent: productParent('Wallet'), value: '20.5' },
      ],
      {
        kind: 'sum',
        aggregate: aggregateOf({
          scope: 'products',
          metric_type: { id: 'type-cost', name: 'Cost', value_domain: 'number' },
          colour: null,
        }),
      },
      SHOWN.date,
    );
    fixtures.derive = () => jsonResponse(answer);

    const { dialog, rows } = await openAggregate(aggregateMetric(answer), '30.000000');

    expect(rows.map((row) => [row[1], row[3]])).toEqual([
      ['Metric', 'Number'],
      ['Portal · Health', '10'],
      ['Wallet · Health', '20.5'],
    ]);
    expect(within(dialog).getByText(/from the products active today/)).toBeInTheDocument();
    expect(within(dialog).getByText(/the active products have changed since/)).toBeInTheDocument();
  });
});

describe('sameDecimal', () => {
  it('compares decimal strings exactly, never through a float', () => {
    expect(sameDecimal('19.500000', '19.5')).toBe(true);
    expect(sameDecimal('0.000000', '-0')).toBe(true);
    expect(sameDecimal('007', '7.0')).toBe(true);
    expect(sameDecimal('-1.5', '1.5')).toBe(false);
    // Beyond a float's precision: Number would call these equal.
    expect(sameDecimal('123456789012345.000001', '123456789012345.000002')).toBe(false);
  });
});

/* "A RAG metric's charts", from specs/rag-metrics. */
describe("a RAG metric's detail", () => {
  function ragTrend(...colours: (Colour | null)[]): MetricTrend {
    return {
      metric: ragDefinition(),
      points: colours.map((rag, index) => ({
        meeting_id: `m-${index}`,
        date: `2026-09-0${index + 1}`,
        value: null,
        rag,
        status: rag ?? 'no_data',
        set_by_hand: false,
        manual_status: null,
        comment: null,
        threshold: null,
        read_at: null,
        fallback: [],
      })),
      corrections: [],
    };
  }

  async function openRag(trend: MetricTrend) {
    fixtures.trend = trend;
    await renderWithLanguage(
      <MetricDetail teamId={TEAM_ID} metric={ragDefinition()} onClose={() => {}} />,
      'en',
    );
    const dialog = screen.getByRole('dialog', { name: 'Health' });
    const chart = await within(dialog).findByRole('img', { name: 'Trend of Health' });
    return { dialog, chart };
  }

  const dots = (chart: HTMLElement) =>
    [...chart.querySelectorAll('circle')].map((dot) => ({
      fill: dot.getAttribute('fill'),
      y: Number(dot.getAttribute('cy')),
    }));

  it('The trend names its levels', async () => {
    const { dialog, chart } = await openRag(ragTrend('green', 'red', 'amber'));

    // Each axis name sits at the height of the point it names.
    const names = [...chart.querySelectorAll('.recharts-yAxis-tick-labels text')].map((tick) => ({
      name: tick.textContent,
      y: Number(tick.getAttribute('y')),
    }));
    expect(names.map(({ name }) => name)).toEqual(['Red', 'Amber', 'Green']);
    const [red, amber, green] = names.map(({ y }) => y);
    expect(dots(chart)).toEqual([
      { fill: 'var(--status-green)', y: green },
      { fill: 'var(--status-red)', y: red },
      { fill: 'var(--status-amber)', y: amber },
    ]);
    expect(red! - amber!).toBeCloseTo(amber! - green!);
    expect(green!).toBeLessThan(red!);
    // One line, its own: no threshold and no target value.
    expect(chart.querySelectorAll('.recharts-line')).toHaveLength(1);
    const grid = within(dialog).getByRole('table', { name: en.detail.valuesHeading });
    expect(
      within(grid)
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell')[0]!.textContent),
    ).toEqual(['Amber', 'Red', 'Green']);
    const data = within(dialog).getByRole('table', { name: en.rag.chartData });
    expect(within(data).getAllByRole('columnheader')).toHaveLength(3);
    expect(
      within(dialog).queryByRole('heading', { name: en.detail.thresholdsHeading }),
    ).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContainEqual(
      expect.stringMatching(/thresholds$/),
    );
  });

  it('A meeting without a value', async () => {
    const { chart } = await openRag(ragTrend('green', 'green', null, 'red', 'red'));

    expect(dots(chart)).toHaveLength(4);
    // Nor a line across it: the path starts again after the gap.
    const path = chart.querySelector('.recharts-line-curve')!.getAttribute('d')!;
    expect(path.match(/M/g)).toHaveLength(2);
  });

  it('lists a correction’s statuses in words', async () => {
    const { dialog } = await openRag({
      ...ragTrend('amber'),
      corrections: [
        {
          id: 'c-1',
          meeting_id: 'm-0',
          old_value: null,
          old_manual_status: null,
          old_rag: 'green',
          old_comment: null,
          new_value: null,
          new_manual_status: null,
          new_rag: 'amber',
          new_comment: 'Slipping',
          reason: 'Reported too late',
          corrected_by_email: 'admin@example.com',
          corrected_by_display_name: 'Admin',
          corrected_at: '2026-09-10T09:00:00Z',
        },
      ],
    });

    expect(
      within(dialog)
        .getByText(/Reported too late/)
        .closest('li'),
    ).toHaveTextContent('Green → Amber');
  });
});

// Requirement: The metric detail of an inherited metric (metric-values).
describe('the metric detail of an inherited metric', () => {
  const point = (date: string, readAt: string | null, value: string | null) => ({
    ...TREND.points[0]!,
    meeting_id: `m-${date}`,
    date,
    value,
    status: value === null ? ('no_data' as const) : ('green' as const),
    comment: null,
    read_at: readAt ? { meeting_id: `m-ckip-${readAt}`, date: readAt } : null,
  });

  it('The detail names the owning team', async () => {
    const metric = inheritedDefinition({
      // Derived on CKI-P's board: nothing is derived from here.
      derivation: { kind: 'mean', sources: [], aggregate: null },
    });
    fixtures.trend = {
      metric,
      points: [
        point('2026-10-07', '2026-10-06', '90'),
        point('2026-10-14', '2026-10-13', '92'),
        point('2026-10-21', null, null),
      ],
      corrections: [],
    };
    await renderWithLanguage(
      <MetricDetail
        teamId={TEAM_ID}
        metric={metric}
        onClose={() => {}}
        meeting={{ id: 'm-2026-10-14', date: '2026-10-14' }}
        recorded="92"
      />,
      'en',
    );
    const dialog = screen.getByRole('dialog', { name: 'OTIF-Etap' });

    expect(within(dialog).getByText('Inherited from CKI-P')).toBeInTheDocument();
    const grid = await within(dialog).findByRole('table', { name: en.detail.valuesHeading });
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      en.detail.date,
      'Meeting of CKI-P',
      en.detail.value,
      en.detail.status,
      en.detail.commentColumn,
    ]);
    const rows = within(grid)
      .getAllByRole('row')
      .slice(1)
      .map((row) => Array.from(row.children).map((cell) => cell.textContent));
    // Each of the board's meetings, newest first, with CKI-P's of that week or none.
    expect(rows.map((row) => row.slice(0, 2))).toEqual([
      ['2026-10-21', ''],
      ['2026-10-14', '2026-10-13'],
      ['2026-10-07', '2026-10-06'],
    ]);
    expect(rows[1]![2]).toBe('92');
    expect(rows[0]![2]).not.toMatch(/\d/);
    // Nothing that changes the metric, nor a derivation to work out.
    expect(
      within(dialog)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([en.detail.close]);
    expect(within(dialog).queryByText(en.detail.sourcesHeading)).not.toBeInTheDocument();
    expect(writesOf(fetchMock)).toEqual([]);
  });
});

// Requirement: A saved fallback is shown with the value (derived-metrics).
describe('the metric detail warns of a saved fallback', () => {
  it('The detail names the fallback', async () => {
    fixtures.trend = {
      ...TREND,
      points: [
        TREND.points[0]!,
        {
          ...TREND.points[1]!,
          fallback: [
            {
              team: CKIP,
              metric: { id: 'metric-prj-042-rag', name: 'RAG Status', ...projectParent('PRJ-042') },
              meeting_id: 'm-ckip-2026-08-25',
              date: '2026-08-25',
            },
          ],
        },
      ],
    };
    const dialog = await renderDetail();

    const grid = await within(dialog).findByRole('table', { name: en.detail.valuesHeading });
    const [, marked, plain] = within(grid).getAllByRole('row');
    expect(within(marked!).getByRole('rowheader')).toHaveTextContent('2026-09-02');
    expect(
      within(marked!).getByRole('button', {
        name: `${en.inherited.fallbackTitle}: PRJ-042 · RAG Status of CKI-P, from Tue, 25 Aug 2026`,
      }),
    ).toHaveTextContent(en.inherited.fallbackTitle);
    expect(within(plain!).queryByRole('button')).toBeNull();
  });
});
