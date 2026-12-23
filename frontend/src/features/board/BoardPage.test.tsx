/**
 * The board page. One test per scenario of "The board page" in
 * specs/metric-values/spec.md, then what each tile and the navigator show.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes, useLocation } from 'react-router';
import { BoardPage, defaultMeeting } from './BoardPage';
import { renderWithLanguage } from '../../test/render';
import { isPopoverOpen } from '../../test/popoverStub';
import { AddressProbe } from '../../test/AddressProbe';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';
import controls from '../../styles/controls.module.css';
import styles from './board.module.css';
import type { BoardMetric, Colour, SparklinePoint } from '../../api/metrics';
import {
  board,
  CKIP,
  definition,
  FOUR_MISSING,
  inheritedDefinition,
  inheritedTile,
  LEADER,
  LEADER_NAME,
  MEETINGS,
  MEMBER,
  MEMBER_NAME,
  MONDAY,
  noItems,
  problem,
  pulseResults,
  ragTile,
  task,
  serveBoard,
  SEVEN_ANSWERS,
  TEAM_ID,
  threshold,
  tile,
  TREND,
  type Fixtures,
  jsonResponse,
} from './boardFixture';

const fetchMock = vi.fn();
let fixtures: Fixtures;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MONDAY);
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fixtures = {
    boards: Object.fromEntries(MEETINGS.meetings.map((m) => [m.id, board(m.date)])),
    trend: TREND,
    write: () => jsonResponse({}),
  };
  serveBoard(fetchMock, fixtures);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function renderBoard(
  language: Language = 'en',
  auth: { email?: string; isAdmin?: boolean } = { email: MEMBER },
  route = `/teams/${TEAM_ID}`,
) {
  await renderWithLanguage(
    <Routes>
      <Route path="/teams/:teamId" element={<BoardPage />} />
    </Routes>,
    language,
    { route, auth },
  );
  const catalogue = language === 'en' ? en : pl;
  await screen.findByRole('heading', {
    name: catalogue.board.heading.replace('{{name}}', 'Platform'),
  });
}

function meetingShown(): string {
  return (screen.getByLabelText(en.board.meetingSelectLabel) as HTMLSelectElement).value;
}

function boardRequests(): string[] {
  return (fetchMock.mock.calls as [string][])
    .map(([url]) => url)
    .filter((url) => url.endsWith('/board'));
}

describe('the board page', () => {
  it('opens on the coming meeting', async () => {
    // Scenario: The board opens on the coming meeting.
    await renderBoard();

    expect(meetingShown()).toBe('m-2026-10-14');
    expect(await screen.findByRole('heading', { name: 'Revenue' })).toBeInTheDocument();
    expect(boardRequests()).toEqual([`/api/teams/${TEAM_ID}/meetings/m-2026-10-14/board`]);
  });

  it('opens on a meeting held today', () => {
    expect(defaultMeeting(MEETINGS.meetings, '2026-10-14')?.date).toBe('2026-10-14');
  });

  it('opens on the latest meeting when none is still to come', () => {
    expect(defaultMeeting(MEETINGS.meetings, '2026-11-02')?.date).toBe('2026-10-21');
    expect(defaultMeeting([], '2026-11-02')).toBeUndefined();
  });

  it('gives the status and the colour set by hand in words, never colour alone', async () => {
    // Scenario: Colour is never the only signal.
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        tile(),
        tile({
          metric: definition({ id: 'metric-bugs', name: 'Open bugs' }),
          status: 'red',
          set_by_hand: true,
          manual_status: 'red',
          comment: 'Release slipped',
        }),
        tile({
          metric: definition({ id: 'metric-nps', name: 'NPS' }),
          status: 'green',
          value: '96',
        }),
      ],
    });
    await renderBoard();

    const tiles = within(await screen.findByRole('region', { name: 'Finance' })).getAllByRole(
      'listitem',
    );
    const badge = (item: HTMLElement) =>
      within(item).getByRole('button', { name: /^(Green|Amber|Red)\./ });
    expect(badge(tiles[0]!)).toHaveAccessibleName(/^Amber\. Target: /);
    expect(badge(tiles[1]!)).toHaveAccessibleName(/^Red\. Colour set by hand\. Target: /);
    expect(within(tiles[1]!).getByRole('tooltip', { hidden: true })).toHaveTextContent(
      new RegExp(`^${en.status.red} · ${en.status.setByHand}`),
    );
    expect(tiles[1]).toHaveTextContent('Release slipped');
    expect(badge(tiles[2]!)).toHaveAccessibleName(/^Green\. Target: /);
  });

  it('says a board without metrics has none, and links a leader to the settings', async () => {
    // Scenario: A board without metrics.
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [],
      completeness: { recorded: 0, total: 0, missing: [], owing: 0 },
    });
    await renderBoard('en', { email: LEADER });

    expect(await screen.findByText(en.board.noMetrics)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: en.board.configureLink })).toHaveAttribute(
      'href',
      `/teams/${TEAM_ID}/metrics`,
    );
  });

  it('does not offer the settings link in that message to a member', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', { metrics: [] });
    await renderBoard('en', { email: MEMBER });

    expect(await screen.findByText(en.board.noMetrics)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: en.board.configureLink })).not.toBeInTheDocument();
  });

  it('shows each tile’s value, badge, two changes and sparkline', async () => {
    await renderBoard();

    const tileItem = (await screen.findByRole('heading', { name: 'Revenue' })).closest('li')!;
    expect(tileItem).toHaveTextContent('90.0 %');
    expect(tileItem).toHaveTextContent('Target: ≥ 95.0 %');
    expect(
      within(tileItem).getByRole('img', {
        name: 'Since the previous meeting: +5.0\u00a0%, better',
      }),
    ).toBeInTheDocument();
    expect(
      within(tileItem).getByRole('img', {
        name: 'Since four meetings earlier: +10.0\u00a0%, better',
      }),
    ).toBeInTheDocument();
    expect(
      within(tileItem).getByRole('img', { name: 'Revenue over the last meetings: 2' }),
    ).toBeInTheDocument();
  });

  it('marks a decline as worse, and a band’s change as neither', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        tile({ change: '-2', improvement: false }),
        tile({
          metric: definition({ id: 'metric-band', name: 'Band', direction: 'within_band' }),
          change: '0.5',
          improvement: null,
        }),
        tile({
          metric: definition({ id: 'metric-new', name: 'New' }),
          previous: null,
          change: null,
          improvement: null,
        }),
      ],
    });
    await renderBoard();

    const tiles = within(await screen.findByRole('region', { name: 'Finance' })).getAllByRole(
      'listitem',
    );
    const sincePrevious = (item: HTMLElement) =>
      within(item).getByRole('img', { name: /^Since the previous meeting/ });
    expect(sincePrevious(tiles[0]!)).toHaveAccessibleName(
      'Since the previous meeting: −2.0\u00a0%, worse',
    );
    expect(sincePrevious(tiles[1]!)).toHaveAccessibleName(
      'Since the previous meeting: +0.5\u00a0%, neither better nor worse',
    );
    expect(sincePrevious(tiles[2]!)).toHaveAccessibleName(en.tile.previousNone);
  });

  it("Tiles follow the board's layout", async () => {
    const finance = { id: 'g-finance', name: 'Finance', position: 0 };
    const quality = { id: 'g-quality', name: 'Quality', position: 1 };
    // "Delivery" (position 2) holds no metric, so nothing on the board names it.
    const at = (name: string, group: typeof finance | null, position: number) =>
      tile({ metric: definition({ id: `metric-${name}`, name, group, position }) });
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        at('Morale', null, 0),
        at('Bugs', quality, 1),
        at('Revenue', finance, 0),
        at('Defects', quality, 0),
      ],
    });
    await renderBoard();

    await screen.findByRole('region', { name: 'Finance' });
    const sections = screen
      .getAllByRole('region')
      .filter((region) =>
        ['Finance', 'Quality', en.board.noGroup].includes(region.ariaLabel ?? ''),
      );
    expect(sections.map((region) => region.getAttribute('aria-label'))).toEqual([
      'Finance',
      'Quality',
      en.board.noGroup,
    ]);
    const names = (region: HTMLElement) =>
      within(region)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent);
    expect(names(sections[1]!)).toEqual(['Defects', 'Bugs']);
    expect(names(sections[2]!)).toEqual(['Morale']);
    expect(screen.queryByRole('region', { name: 'Delivery' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Delivery' })).not.toBeInTheDocument();
  });

  it('a hidden metric has no tile', async () => {
    // Scenario: A hidden metric has no tile.
    const headcount = { id: 'g-headcount', name: 'Headcount', position: 0 };
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      // The switch's count is the server's, and counts the hidden metric too.
      completeness: { recorded: 2, total: 2, missing: [], owing: 0 },
      metrics: [
        tile({
          metric: definition({
            id: 'metric-zatrudnienie',
            name: 'Zatrudnienie',
            group: headcount,
            position: 0,
            hidden: true,
          }),
          value: '412',
        }),
        tile({
          metric: definition({
            id: 'metric-zatrudnienie-delta',
            name: 'Zatrudnienie delta',
            group: headcount,
            position: 1,
          }),
          value: '3',
        }),
      ],
    });
    await renderBoard();

    const section = await screen.findByRole('region', { name: 'Headcount' });
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Zatrudnienie delta']);
    expect(screen.queryByRole('heading', { name: 'Zatrudnienie' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Metrics 2/2' })).toBeInTheDocument();
  });

  it('a group of hidden metrics is left out', async () => {
    // Scenario: A group of hidden metrics is left out.
    const base = { id: 'g-base', name: 'Base values', position: 1 };
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        tile(),
        tile({
          metric: definition({
            id: 'metric-base',
            name: 'Headcount base',
            group: base,
            position: 0,
            hidden: true,
          }),
        }),
      ],
    });
    await renderBoard();

    await screen.findByRole('region', { name: 'Finance' });
    expect(screen.queryByRole('region', { name: 'Base values' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Base values' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Headcount base' })).not.toBeInTheDocument();
  });

  it('a tile names the project', async () => {
    // Scenario: A tile names the project (projects-and-products).
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        tile({
          metric: definition({
            id: 'metric-budget',
            name: 'Budget consumed',
            project: { id: 'prj-1', code: 'PRJ-042', name: 'Billing rewrite', active: true },
          }),
        }),
      ],
    });
    await renderBoard();

    const tileHeading = await screen.findByRole('heading', { name: 'PRJ-042 · Budget consumed' });
    expect(tileHeading).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: en.board.detailsLabel.replace('{{name}}', 'PRJ-042 · Budget consumed'),
      }),
    ).toBeInTheDocument();
  });

  it('moves between meetings and remembers which one in the address', async () => {
    const user = userEvent.setup();
    await renderBoard();

    await user.click(screen.getByRole('button', { name: `← ${en.board.previousMeeting}` }));

    expect(meetingShown()).toBe('m-2026-10-07');
    expect(boardRequests().at(-1)).toBe(`/api/teams/${TEAM_ID}/meetings/m-2026-10-07/board`);
    await user.selectOptions(screen.getByLabelText(en.board.meetingSelectLabel), 'm-2026-09-30');
    expect(meetingShown()).toBe('m-2026-09-30');
    expect(screen.getByRole('button', { name: `← ${en.board.previousMeeting}` })).toBeDisabled();
  });

  it('opens on the meeting the address names', async () => {
    await renderBoard('en', { email: MEMBER }, `/teams/${TEAM_ID}?meeting=m-2026-09-30`);

    expect(meetingShown()).toBe('m-2026-09-30');
  });

  it('says when a team has no meetings yet', async () => {
    const served = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      url.endsWith('/meetings')
        ? Promise.resolve(jsonResponse({ ...MEETINGS, meetings: [] }))
        : served(url, init),
    );
    await renderBoard();

    expect(screen.getByText(en.board.noMeetings)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: en.board.openMeetingLink })).toHaveAttribute(
      'href',
      `/teams/${TEAM_ID}/meetings`,
    );
  });

  it('opens a metric’s detail over the board and closes it again', async () => {
    const user = userEvent.setup();
    await renderBoard();

    await user.click(await screen.findByRole('button', { name: 'Details: Revenue' }));
    const dialog = screen.getByRole('dialog', { name: 'Revenue' });
    expect(await within(dialog).findByText('Ahead of plan')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reads in Polish, numbers included', async () => {
    await renderBoard('pl');

    const tileItem = (await screen.findByRole('heading', { name: 'Revenue' })).closest('li')!;
    expect(tileItem).toHaveTextContent('90,0 %');
    expect(
      within(tileItem).getByRole('img', { name: 'Od poprzedniego spotkania: +5,0\u00a0%, lepiej' }),
    ).toBeInTheDocument();
    expect(tileItem).toHaveTextContent('Cel: ≥ 95,0 %');
    expect(within(tileItem).getByRole('tooltip', { hidden: true })).toHaveTextContent(
      pl.status.amber,
    );
    expect(screen.getByRole('option', { name: 'Spotkanie śr., 14 paź 2026' })).toBeInTheDocument();
  });

  it('links to the meetings page and the metric settings', async () => {
    await renderBoard();

    expect(screen.getByRole('link', { name: en.board.meetingsLink })).toHaveAttribute(
      'href',
      `/teams/${TEAM_ID}/meetings`,
    );
    expect(screen.getByRole('link', { name: en.board.settingsLink })).toHaveAttribute(
      'href',
      `/teams/${TEAM_ID}/metrics`,
    );
  });

  // Scenario: The board does not link to projects and products (projects-and-products).
  it('does not link to the projects and products', async () => {
    await renderBoard();

    expect(
      screen.queryByRole('link', { name: en.projectsAndProducts.list.heading }),
    ).not.toBeInTheDocument();
    expect(document.querySelector('a[href$="/projects-and-products"]')).not.toBeInTheDocument();
  });

  it('shows a meeting that no longer exists as an error, not a blank board', async () => {
    delete fixtures.boards['m-2026-10-14'];
    await renderBoard();

    expect(await screen.findByRole('alert')).toHaveTextContent(en.errors['meeting.not_found']);
  });
});

/** The one tile shown at the coming meeting, after the board has loaded. */
async function onlyTile(entry: BoardMetric, language: Language = 'en'): Promise<HTMLElement> {
  fixtures.boards['m-2026-10-14'] = board('2026-10-14', { metrics: [entry] });
  await renderBoard(language);
  return (await screen.findByRole('heading', { name: entry.metric.name })).closest('li')!;
}

/** The badge: the one button of a tile that opens a tooltip. */
function badgeOf(tileItem: HTMLElement): HTMLElement {
  return within(tileItem)
    .getAllByRole('button')
    .find((element) => element.hasAttribute('popovertarget'))!;
}

const WITH_TARGET = threshold({
  target_value: '72.3',
  green_pct: '5',
  amber_pct: '10',
  green_lo: '68.685',
  amber_lo: '65.07',
});

describe("a tile's status badge", () => {
  it.each([
    ['en', 'Target: 72.3 %'],
    ['pl', 'Cel: 72,3 %'],
  ] as const)('The badge names the target value (%s)', async (language, text) => {
    const tileItem = await onlyTile(
      tile({ status: 'green', value: '73', threshold: WITH_TARGET }),
      language,
    );

    const badge = badgeOf(tileItem);
    // The text is matched with its spaces normalised, the no-break one included.
    expect(badge).toHaveTextContent(text.replace(/\s/g, ' '));
    expect(badge).toHaveAttribute('data-status', 'green');
  });

  it('A version without a target value names its boundaries', async () => {
    const tileItem = await onlyTile(
      tile({
        metric: definition({ direction: 'lower_is_better', unit: '', decimals: 0 }),
        status: 'green',
        value: '4',
        threshold: threshold({ green_lo: null, amber_lo: null, green_hi: '5', amber_hi: '8' }),
      }),
    );

    expect(badgeOf(tileItem)).toHaveTextContent('Target: ≤ 5');
  });

  it('A band without a target value names the band', async () => {
    const tileItem = await onlyTile(
      tile({
        metric: definition({ direction: 'within_band', unit: '', decimals: 0 }),
        status: 'green',
        value: '100',
        threshold: threshold({
          green_lo: '90',
          green_hi: '110',
          amber_lo: '85',
          amber_hi: '115',
        }),
      }),
    );

    expect(badgeOf(tileItem)).toHaveTextContent('Target: 90–110');
  });

  it('No number makes the badge grey', async () => {
    const tileItem = await onlyTile(tile({ value: null, status: 'no_data' }));

    const badge = badgeOf(tileItem);
    // Only green, amber and red are filled in their colour; the rest take --status-none.
    expect(badge).toHaveAttribute('data-status', 'no_data');
    expect(badge).toHaveTextContent('Target: ≥ 95.0 %');
    expect(badge).toHaveAccessibleName(`${en.status.no_data}. Target: ≥\u00a095.0\u00a0%`);
  });

  it('A metric without a threshold', async () => {
    const tileItem = await onlyTile(tile({ threshold: null, status: 'no_threshold' }));

    const badge = badgeOf(tileItem);
    expect(badge).toHaveAttribute('data-status', 'no_threshold');
    expect(badge).toHaveTextContent(en.threshold.none);
  });

  it('The badge names the status in words', async () => {
    const tileItem = await onlyTile(
      tile({ status: 'red', set_by_hand: true, manual_status: 'red', comment: 'Release slipped' }),
    );

    expect(badgeOf(tileItem)).toHaveAccessibleName('Red. Colour set by hand. Target: ≥ 95.0 %');
    expect(within(tileItem).getByText('✎')).toHaveAttribute('aria-hidden', 'true');
  });

  it('The threshold is no longer printed on the tile', async () => {
    const tileItem = await onlyTile(tile());

    const outside = tileItem.cloneNode(true) as HTMLElement;
    outside.querySelector('[role="tooltip"]')!.remove();
    expect(outside).not.toHaveTextContent('Green from');
    expect(outside).not.toHaveTextContent('amber from');
    expect(within(tileItem).getByRole('tooltip', { hidden: true })).toHaveTextContent(
      'Green from 95.0 %, amber from 85.0 %',
    );
  });
});

describe('the threshold definition over the badge', () => {
  const TEN = threshold({
    target_value: '10',
    green_pct: '5',
    amber_pct: '10',
    green_lo: '9.5',
    amber_lo: '9',
  });
  const DEFINITION = 'Target value 10.0 % · green −5% · amber −10%';

  /*
   * Hover, keyboard focus, Escape and one tooltip at a time are the browser's
   * own (`interestfor`, `popover="hint"`), proved in Playwright on Chromium
   * (e2e/record-meeting-metrics.spec.ts). jsdom has a press.
   */
  it('Tapping the badge shows the threshold', async () => {
    const user = userEvent.setup();
    const tileItem = await onlyTile(tile({ threshold: TEN }));
    const badge = badgeOf(tileItem);
    const tooltip = within(tileItem).getByRole('tooltip', { hidden: true });
    expect(badge).toHaveAttribute('aria-expanded', 'false');
    expect(isPopoverOpen(tooltip)).toBe(false);

    await user.click(badge);

    expect(isPopoverOpen(tooltip)).toBe(true);
    expect(badge).toHaveAttribute('aria-expanded', 'true');
    expect(tooltip).toHaveTextContent(en.status.amber);
    expect(tooltip).toHaveTextContent(DEFINITION);

    await user.click(badge);
    expect(isPopoverOpen(tooltip)).toBe(true);
  });
});

describe("a RAG metric's tile", () => {
  it('A red tile in Polish', async () => {
    const tileItem = await onlyTile(ragTile({ rag: 'red', status: 'red' }), 'pl');

    expect(tileItem.querySelector(`.${styles.tileValue}`)).toHaveTextContent(/^Czerwony$/);
    expect(tileItem).toHaveAttribute('data-status', 'red');
    expect(
      within(tileItem).getByRole('img', {
        name: 'Od poprzedniego spotkania: było: Czerwony, lepiej',
      }),
    ).toBeInTheDocument();
  });

  it('No status yet', async () => {
    const tileItem = await onlyTile(ragTile({ rag: null, status: 'no_data', comment: null }));

    expect(tileItem.querySelector(`.${styles.tileValue}`)).toHaveTextContent(/^—$/);
  });

  it('draws its sparkline on three levels, red lowest, with a gap for no status', async () => {
    const point = (day: number, rag: Colour | null): SparklinePoint => ({
      meeting_id: `m-${day}`,
      date: `2026-09-0${day}`,
      value: null,
      rag,
      status: rag ?? 'no_data',
    });
    const tileItem = await onlyTile(
      ragTile({
        sparkline: [point(1, 'green'), point(2, 'amber'), point(3, null), point(4, 'red')],
      }),
    );

    const dots = [
      ...within(tileItem)
        .getByRole('img', { name: 'Health over the last meetings: 4' })
        .querySelectorAll('circle'),
    ];
    expect(dots.map((dot) => dot.getAttribute('fill'))).toEqual([
      'var(--status-green)',
      'var(--status-amber)',
      'var(--status-red)',
    ]);
    const [green, amber, red] = dots.map((dot) => Number(dot.getAttribute('cy')));
    expect(green!).toBeLessThan(amber!);
    expect(red! - amber!).toBeCloseTo(amber! - green!);
  });
});

describe("a tile's two change indicators", () => {
  const previous = (item: HTMLElement) =>
    within(item).getByRole('img', { name: /^Since the previous meeting/ });
  const four = (item: HTMLElement) =>
    within(item).getByRole('img', { name: /^Since four meetings earlier/ });

  it('Both indicators for a one-sided metric', async () => {
    const tileItem = await onlyTile(
      tile({
        metric: definition({ unit: '', decimals: 0 }),
        value: '90',
        previous: '85',
        change: '5',
        improvement: true,
        previous_4: '95',
        change_4: '-5',
        improvement_4: false,
      }),
    );

    expect(previous(tileItem)).toHaveAttribute('data-improvement', 'true');
    expect(previous(tileItem)).toHaveTextContent('▲+5');
    expect(four(tileItem)).toHaveAttribute('data-improvement', 'false');
    expect(four(tileItem)).toHaveTextContent('▼−5');
  });

  it("A band metric's arrows are neutral", async () => {
    const tileItem = await onlyTile(
      tile({
        metric: definition({ direction: 'within_band', unit: '', decimals: 0 }),
        value: '104',
        previous: '100',
        change: '4',
        improvement: null,
      }),
    );

    expect(previous(tileItem)).toHaveAttribute('data-improvement', 'null');
    expect(previous(tileItem)).toHaveTextContent('▲+4');
  });

  it('No change shows a level arrow', async () => {
    const tileItem = await onlyTile(
      tile({
        metric: definition({ unit: '', decimals: 0 }),
        value: '90',
        previous: '90',
        change: '0',
        improvement: null,
      }),
    );

    expect(previous(tileItem)).toHaveAttribute('data-improvement', 'null');
    expect(previous(tileItem)).toHaveTextContent(/^→0/);
  });

  it('Nothing to compare shows a dash', async () => {
    const tileItem = await onlyTile(
      tile({ previous_4: null, change_4: null, improvement_4: null }),
    );

    expect(four(tileItem)).toHaveTextContent(/^–/);
    expect(four(tileItem)).not.toHaveTextContent(/[▲▼→]/);
    expect(four(tileItem)).toHaveAccessibleName(en.tile.fourNone);
  });

  it.each([
    [
      'en',
      'Since the previous meeting: +5.0 %, better',
      'Since four meetings earlier: −2.0 %, worse',
    ],
    [
      'pl',
      'Od poprzedniego spotkania: +5,0 %, lepiej',
      'Od czwartego spotkania wstecz: −2,0 %, gorzej',
    ],
  ] as const)('The indicators are named in words (%s)', async (language, first, second) => {
    const tileItem = await onlyTile(
      tile({ previous_4: '92', change_4: '-2', improvement_4: false }),
      language,
    );

    expect(within(tileItem).getByRole('img', { name: first })).toBeInTheDocument();
    expect(within(tileItem).getByRole('img', { name: second })).toBeInTheDocument();
  });

  it('names a band indicator as neither better nor worse', async () => {
    const tileItem = await onlyTile(
      tile({
        metric: definition({ direction: 'within_band' }),
        change: '0.5',
        improvement: null,
      }),
    );

    expect(previous(tileItem)).toHaveAccessibleName(
      'Since the previous meeting: +0.5 %, neither better nor worse',
    );
  });
});

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.search}</output>;
}

async function renderWithAddress(query: string) {
  await renderWithLanguage(
    <Routes>
      <Route
        path="/teams/:teamId"
        element={
          <>
            <BoardPage />
            <Address />
          </>
        }
      />
    </Routes>,
    'en',
    { route: `/teams/${TEAM_ID}${query}`, auth: { email: MEMBER } },
  );
  await screen.findByRole('heading', { name: en.board.heading.replace('{{name}}', 'Platform') });
}

function address(): URLSearchParams {
  return new URLSearchParams(screen.getByTestId('address').textContent ?? '');
}

describe("the board's controls follow the one button scheme", () => {
  // specs/appearance/spec.md. jsdom applies no CSS-module styles, so the look
  // is asserted by class: what each class draws is pinned by controls.test.ts.
  const BUTTON = controls.button!;
  const DEFAULT = controls.default!;
  const SEGMENTED = controls.segmented!;
  const LINK = controls.link!;

  it('The chosen view is filled', async () => {
    await renderBoard();

    const views = screen.getByRole('group', { name: en.pulse.viewSwitchLabel });
    expect(views).toHaveClass(SEGMENTED);
    const segments = within(views).getAllByRole('button');
    expect(segments[0]).toHaveTextContent(en.pulse.metricsView);
    expect(segments[0]).toHaveAttribute('aria-pressed', 'true');
    for (const other of segments.slice(1)) {
      expect(other).toHaveAttribute('aria-pressed', 'false');
    }
  });

  it("The board's own links are links", async () => {
    await renderBoard();

    for (const name of [en.board.meetingsLink, en.board.settingsLink]) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveClass(LINK);
      expect(link).not.toHaveClass(BUTTON);
      // The icon is a picture only: the caption alone names the link.
      expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
    for (const name of [en.board.previousMeeting, en.board.nextMeeting]) {
      expect(screen.getByRole('button', { name: new RegExp(name) })).toHaveClass(BUTTON);
    }
  });

  it('fills the Record values toggle only while it is pressed', async () => {
    const user = userEvent.setup();
    await renderBoard();

    const off = await screen.findByRole('button', { name: en.board.record });
    expect(off).toHaveClass(BUTTON);
    expect(off).not.toHaveClass(DEFAULT);
    expect(off).toHaveAttribute('aria-pressed', 'false');

    await user.click(off);

    const on = await screen.findByRole('button', { name: en.board.showTiles });
    expect(on).toHaveClass(BUTTON);
    expect(on).not.toHaveClass(DEFAULT);
    expect(on).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('the recording view has its own address', () => {
  it('The recording view survives a reload', async () => {
    const user = userEvent.setup();
    await renderWithAddress('?meeting=m-2026-10-07');
    await user.click(await screen.findByRole('button', { name: en.board.record }));

    expect(address().get('mode')).toBe('record');
    expect(address().get('meeting')).toBe('m-2026-10-07');

    const reloaded = `?${address().toString()}`;
    cleanup();
    await renderWithLanguage(
      <Routes>
        <Route path="/teams/:teamId" element={<BoardPage />} />
      </Routes>,
      'en',
      { route: `/teams/${TEAM_ID}${reloaded}`, auth: { email: MEMBER } },
    );

    expect(
      await screen.findByRole('region', { name: /Values at the meeting on/ }),
    ).toBeInTheDocument();
    expect(meetingShown()).toBe('m-2026-10-07');
    expect(screen.getByRole('button', { name: en.board.showTiles })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('Closing the recording view updates the address', async () => {
    const user = userEvent.setup();
    await renderWithAddress('?meeting=m-2026-10-14&mode=record');
    await screen.findByRole('region', { name: /Values at the meeting on/ });

    await user.click(screen.getByRole('button', { name: en.board.showTiles }));

    await waitFor(() => expect(address().get('mode')).toBeNull());
    expect(address().get('meeting')).toBe('m-2026-10-14');
    expect(
      screen.queryByRole('region', { name: /Values at the meeting on/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: en.board.record })).toBeInTheDocument();
  });

  it('keeps the recording view open when moving between meetings', async () => {
    const user = userEvent.setup();
    await renderWithAddress('?meeting=m-2026-10-14&mode=record');
    await screen.findByRole('region', { name: /Values at the meeting on/ });

    await user.click(screen.getByRole('button', { name: `← ${en.board.previousMeeting}` }));

    expect(address().get('meeting')).toBe('m-2026-10-07');
    expect(address().get('mode')).toBe('record');
  });

  it('ignores a recording mode asked of another view', async () => {
    await renderWithLanguage(
      <Routes>
        <Route path="/teams/:teamId" element={<BoardPage />} />
      </Routes>,
      'en',
      { route: `/teams/${TEAM_ID}?view=archived&mode=record`, auth: { email: MEMBER } },
    );

    await screen.findByRole('button', { name: en.archive.view, pressed: true });
    expect(
      screen.queryByRole('region', { name: /Values at the meeting on/ }),
    ).not.toBeInTheDocument();
  });
});

describe('the problems and tasks column is wider', () => {
  // jsdom lays nothing out: the widths are pinned by the stylesheet and the
  // e2e suite, and here by which grid the board draws.
  const LAYOUT = styles.layout!;

  it('The recording view takes the full width', async () => {
    const user = userEvent.setup();
    await renderBoard();
    const lists = await screen.findByRole('complementary', { name: en.items.listsLabel });
    expect(lists.parentElement).toHaveClass(LAYOUT);

    await user.click(screen.getByRole('button', { name: en.board.record }));

    const view = await screen.findByRole('region', { name: /Values at the meeting on/ });
    expect(
      screen.queryByRole('complementary', { name: en.items.listsLabel }),
    ).not.toBeInTheDocument();
    // No two-column grid around the listing: its column is the board's width.
    expect(view.closest(`.${LAYOUT}`)).toBeNull();
    expect(document.querySelector(`.${LAYOUT}`)).toBeNull();
  });
});

describe('the view switch counts the recorded metrics', () => {
  function countedBoard(recorded: number) {
    return board('2026-10-14', { completeness: { recorded, total: 14, missing: [], owing: 0 } });
  }

  it('The metrics switch shows the count', async () => {
    fixtures.boards['m-2026-10-14'] = countedBoard(12);
    await renderBoard();

    expect(await screen.findByRole('button', { name: 'Metrics 12/14' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('The count follows a recorded value', async () => {
    fixtures.boards['m-2026-10-14'] = countedBoard(12);
    fixtures.write = () => {
      fixtures.boards['m-2026-10-14'] = countedBoard(13);
      return jsonResponse({});
    };
    const user = userEvent.setup();
    await renderBoard('en', { email: MEMBER }, `/teams/${TEAM_ID}?mode=record`);
    await screen.findByRole('button', { name: 'Metrics 12/14' });

    const field = await screen.findByRole('textbox', { name: 'Value: Revenue' });
    await user.clear(field);
    await user.type(field, '95');
    await user.tab();

    expect(await screen.findByRole('button', { name: 'Metrics 13/14' })).toBeInTheDocument();
  });

  it('The count follows a RAG value', async () => {
    const counted = (recorded: number, entry: BoardMetric) =>
      board('2026-10-14', {
        metrics: [entry],
        completeness: { recorded, total: 14, missing: [], owing: 0 },
      });
    fixtures.boards['m-2026-10-14'] = counted(12, ragTile({ rag: null, comment: null }));
    fixtures.write = () => {
      fixtures.boards['m-2026-10-14'] = counted(13, ragTile({ rag: 'green', comment: null }));
      return jsonResponse({});
    };
    const user = userEvent.setup();
    await renderBoard('en', { email: MEMBER }, `/teams/${TEAM_ID}?mode=record`);
    await screen.findByRole('button', { name: 'Metrics 12/14' });

    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'RAG status: Health' }),
      'Green',
    );
    await user.tab();

    expect(await screen.findByRole('button', { name: 'Metrics 13/14' })).toBeInTheDocument();
  });
});

describe("the board's back link", () => {
  /** The board, opened by an entry link that recorded where it was opened from. */
  async function renderFrom(from: unknown, language: Language = 'en', search = '') {
    await renderWithLanguage(
      <>
        <Routes>
          <Route path="/teams/:teamId" element={<BoardPage />} />
          <Route path="*" element={null} />
        </Routes>
        <AddressProbe />
      </>,
      language,
      {
        route: { pathname: `/teams/${TEAM_ID}`, search, state: { from } },
        auth: { email: MEMBER },
      },
    );
    await screen.findByRole('heading', {
      name: (language === 'en' ? en : pl).board.heading.replace('{{name}}', 'Platform'),
    });
  }

  const viewSwitch = () => screen.getByRole('group', { name: en.pulse.viewSwitchLabel });
  const viewButton = (index: number) => within(viewSwitch()).getAllByRole('button')[index]!;

  it('The board leads back to the screen it was opened from', async () => {
    await renderFrom({ screen: 'myMeetings', path: '/my-meetings' });

    await userEvent.click(screen.getByRole('link', { name: en.back.myMeetings }));

    expect(screen.getByTestId('address')).toHaveTextContent(/^\/my-meetings$/);
  });

  it("The board's own views keep the origin", async () => {
    const user = userEvent.setup();
    await renderFrom({ screen: 'dashboard', path: '/' });
    const back = () => screen.getByRole('link', { name: en.back.dashboard });

    await user.click(viewButton(1));
    expect(screen.getByTestId('address')).toHaveTextContent('view=pulse');
    expect(back()).toHaveAttribute('href', '/');

    await user.click(viewButton(2));
    expect(screen.getByTestId('address')).toHaveTextContent('view=archived');
    expect(back()).toHaveAttribute('href', '/');

    await user.click(viewButton(0));
    expect(screen.getByTestId('address')).not.toHaveTextContent('view=');
    expect(back()).toHaveAttribute('href', '/');

    // Opening the recording view and moving between meetings are view changes too.
    await user.click(await screen.findByRole('button', { name: en.board.record }));
    expect(screen.getByTestId('address')).toHaveTextContent('mode=record');
    expect(back()).toHaveAttribute('href', '/');
    await user.click(screen.getByRole('button', { name: `← ${en.board.previousMeeting}` }));
    expect(screen.getByTestId('address')).toHaveTextContent('meeting=m-2026-10-07');
    expect(back()).toHaveAttribute('href', '/');

    await user.click(back());
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/$/);
  });

  it('The back link reads in Polish', async () => {
    await renderFrom({ screen: 'dashboard', path: '/' }, 'pl');

    expect(screen.getByRole('link', { name: pl.back.dashboard })).toHaveAttribute('href', '/');
  });

  it('passes itself, with its own origin, to the meetings page and the settings', async () => {
    const origin = { screen: 'myTeams', path: '/my-teams' };
    await renderFrom(origin, 'en', '?view=pulse');

    await userEvent.click(screen.getByRole('link', { name: en.board.meetingsLink }));

    expect(JSON.parse(screen.getByTestId('location-state').textContent!)).toEqual({
      from: { screen: 'board', path: `/teams/${TEAM_ID}?view=pulse`, state: { from: origin } },
    });
  });
});

describe('names can be hidden across the board', () => {
  const hideNames = () => screen.getByRole('checkbox', { name: en.pulse.hideNames });
  const viewSwitch = () => screen.getByRole('group', { name: en.pulse.viewSwitchLabel });
  /** Everyone the fixtures name: the members, the respondents, those who have not answered. */
  const PEOPLE = [
    LEADER_NAME,
    MEMBER_NAME,
    ...SEVEN_ANSWERS.map((answer) => answer.display_name),
    ...FOUR_MISSING.map((member) => member.display_name),
  ];
  /**
   * Every person the page shows, by name or by email, wherever it is: an
   * answer, a member, an owner, a responsible, a recorder.
   */
  const namesShown = () => {
    const text = document.body.textContent ?? '';
    return [
      // Text nodes run together with no space between them, so no word boundary.
      ...PEOPLE.filter((name) => text.includes(name)),
      ...(text.match(/[\w.]+@example\.com/g) ?? []),
    ];
  };
  // The fixture's answers quote their author; what a member writes is not hidden, only who.
  const anonymousTexts = SEVEN_ANSWERS.map((answer) => ({
    ...answer,
    positive: 'Calm week',
    negative: 'Flaky builds',
    better: 'Fewer interruptions',
  }));

  beforeEach(() => {
    fixtures.pulse = {
      'm-2026-10-14': pulseResults('m-2026-10-14', { answers: anonymousTexts }),
      'm-2026-10-21': pulseResults('m-2026-10-21', { answers: anonymousTexts }),
    };
    // A coming meeting at which Anna owes a value and four members an answer.
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      completeness: {
        recorded: 0,
        total: 1,
        missing: [
          {
            metric_id: 'metric-revenue',
            name: 'Revenue',
            project: null,
            product: null,
            owner: { id: 'emp-anna', email: LEADER, display_name: 'Anna Nowak' },
          },
        ],
        owing: 5,
      },
    });
    fixtures.items = noItems();
    fixtures.items.problems.active = [
      problem({
        responsible: { employee_id: 'emp-anna', email: LEADER, display_name: 'Anna Nowak' },
      }),
    ];
  });

  /** The board's pulse check view of the coming meeting, with every name in. */
  async function openPulse() {
    const user = userEvent.setup();
    await renderBoard('en', { email: MEMBER }, `/teams/${TEAM_ID}?view=pulse`);
    await screen.findByRole('region', { name: en.pulse.answersHeading });
    return user;
  }

  it('Names are hidden', async () => {
    const user = await openPulse();

    await user.click(hideNames());

    const rows = within(screen.getByRole('region', { name: en.pulse.answersHeading }))
      .getAllByRole('row')
      .slice(1);
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map((n) => `Person ${n}`),
    );
    expect(screen.getByRole('region', { name: en.pulse.answeredLabel })).toHaveTextContent(
      'Answers missing: 4',
    );
    expect(screen.queryByText(/@example\.com$/)).not.toBeInTheDocument();
    expect(namesShown()).toEqual([]);
  });

  it('Hidden names stay hidden across views', async () => {
    const user = await openPulse();
    expect(namesShown()).not.toEqual([]);
    await user.click(hideNames());
    expect(namesShown()).toEqual([]);

    // To the metrics: the readiness panel, the recording list and the problem.
    await user.click(within(viewSwitch()).getAllByRole('button')[0]!);
    // Expanded, so the panel is read as a viewer sees it.
    const panel = await screen.findByRole('group', { name: en.readiness.heading });
    await user.click(within(panel).getByRole('heading', { name: en.readiness.heading }));
    await waitFor(() => expect(panel).toHaveAttribute('open'));
    await screen.findByText('Builds are flaky');
    expect(hideNames()).toBeChecked();
    expect(namesShown()).toEqual([]);
    await user.click(screen.getByRole('button', { name: en.board.record }));
    await screen.findByText(new RegExp(en.recording.missing));
    expect(namesShown()).toEqual([]);

    // The archive, and back to the pulse check.
    await user.click(within(viewSwitch()).getAllByRole('button')[2]!);
    await screen.findByText(en.archive.empty);
    expect(namesShown()).toEqual([]);
    await user.click(within(viewSwitch()).getAllByRole('button')[1]!);
    await screen.findByRole('region', { name: en.pulse.answersHeading });
    expect(namesShown()).toEqual([]);

    // On to the next meeting.
    await user.click(screen.getByRole('button', { name: `${en.board.nextMeeting} →` }));
    await waitFor(() => expect(meetingShown()).toBe('m-2026-10-21'));
    await screen.findByRole('region', { name: en.pulse.answersHeading });
    expect(hideNames()).toBeChecked();
    expect(namesShown()).toEqual([]);
  });

  it('The readiness panel and the item lists name no one', async () => {
    const user = userEvent.setup();
    await renderBoard();
    const panel = await screen.findByRole('group', { name: en.readiness.heading });
    await user.click(within(panel).getByRole('heading', { name: en.readiness.heading }));
    await waitFor(() => expect(panel).toHaveAttribute('open'));
    await within(panel).findByText('Hania');
    expect(within(panel).getByRole('button', { name: en.readiness.copy })).toBeInTheDocument();

    await user.click(hideNames());

    expect(panel).toHaveTextContent('5 people still owe data');
    expect(panel).toHaveTextContent('4 members have not answered');
    expect(within(panel).queryByRole('button', { name: en.readiness.copy })).toBeNull();
    const problems = screen.getByRole('region', { name: en.items.problemsHeading });
    expect(within(problems).getByText('Builds are flaky')).toBeInTheDocument();
    expect(problems).not.toHaveTextContent(LEADER);
    expect(problems).not.toHaveTextContent(LEADER_NAME);
    expect(namesShown()).toEqual([]);
  });

  it('The metric detail names no one', async () => {
    const user = userEvent.setup();
    fixtures.trend = {
      ...TREND,
      corrections: [
        {
          id: 'c-1',
          meeting_id: 'm-2026-08-26',
          old_value: '90',
          old_manual_status: null,
          old_rag: null,
          old_comment: null,
          new_value: '91',
          new_manual_status: null,
          new_rag: null,
          new_comment: null,
          reason: 'Late invoice booked',
          corrected_by_email: MEMBER,
          corrected_by_display_name: MEMBER_NAME,
          corrected_at: '2026-09-10T09:00:00Z',
        },
      ],
    };
    await renderBoard();
    await user.click(await screen.findByRole('button', { name: 'Details: Revenue' }));
    const dialog = screen.getByRole('dialog', { name: 'Revenue' });
    await within(dialog).findByText(/Late invoice booked/);
    expect(dialog).toHaveTextContent(MEMBER_NAME);
    expect(dialog).toHaveTextContent(LEADER_NAME);
    await user.keyboard('{Escape}');

    await user.click(hideNames());
    await user.click(screen.getByRole('button', { name: 'Details: Revenue' }));

    const hidden = screen.getByRole('dialog', { name: 'Revenue' });
    await within(hidden).findByText(/Late invoice booked/);
    expect(namesShown()).toEqual([]);
  });

  it('Leaving the board forgets the switch', async () => {
    const user = userEvent.setup();
    await renderWithLanguage(
      <Routes>
        <Route path="/teams/:teamId" element={<BoardPage />} />
        <Route
          path="/teams/:teamId/meetings"
          element={<Link to={`/teams/${TEAM_ID}`}>To the board</Link>}
        />
      </Routes>,
      'en',
      { route: `/teams/${TEAM_ID}`, auth: { email: MEMBER } },
    );
    await screen.findByText('Builds are flaky');
    await user.click(hideNames());
    expect(namesShown()).toEqual([]);

    await user.click(screen.getByRole('link', { name: en.board.meetingsLink }));
    await user.click(screen.getByRole('link', { name: 'To the board' }));

    await screen.findByText('Builds are flaky');
    expect(hideNames()).not.toBeChecked();
    await waitFor(() => expect(namesShown()).toContain(LEADER_NAME));
  });
});

// Requirement: A metric shows its source (metrics).
describe("a tile's source icon", () => {
  function tileNamed(name: string): HTMLElement {
    return screen.getByRole('heading', { name }).closest('li')!;
  }

  it("a project's metric on the board", async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        tile({
          metric: definition({
            id: 'metric-budget',
            name: 'Budget consumed',
            project: { id: 'prj-1', code: 'PRJ-042', name: 'Billing rewrite', active: true },
          }),
        }),
      ],
    });
    await renderBoard();
    await screen.findByRole('heading', { name: 'PRJ-042 · Budget consumed' });

    const tileItem = tileNamed('PRJ-042 · Budget consumed');
    const icon = within(tileItem).getByRole('img', { name: 'Project PRJ-042' });
    expect(icon).toHaveAttribute('title', 'Project PRJ-042');
    // Drawn in the corner, last in the tile, so the tile is read first.
    expect(tileItem.lastElementChild).toBe(icon);
  });

  it('a custom metric', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [tile({ metric: definition({ name: 'Lead time' }) })],
    });
    await renderBoard();
    await screen.findByRole('heading', { name: 'Lead time' });

    const icon = within(tileNamed('Lead time')).getByRole('img', { name: en.sourceIcon.custom });
    expect(icon).toHaveAttribute('title', en.sourceIcon.custom);
  });
});

// Requirement: A metric shows its source (metrics), for an inherited metric.
describe("an inherited metric's source icon", () => {
  function tileNamed(name: string): HTMLElement {
    return screen.getByRole('heading', { name }).closest('li')!;
  }

  it('An inherited metric', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', { metrics: [inheritedTile()] });
    await renderBoard();
    await screen.findByRole('heading', { name: 'OTIF-Etap' });

    const icon = within(tileNamed('OTIF-Etap')).getByRole('img', {
      name: 'Inherited from CKI-P',
    });
    expect(icon).toHaveAttribute('title', 'Inherited from CKI-P');
  });

  it("An inherited project's metric", async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        inheritedTile({
          metric: inheritedDefinition({
            id: 'metric-budget',
            name: 'Budget consumed',
            project: { id: 'prj-1', code: 'PRJ-042', name: 'Billing rewrite', active: true },
          }),
        }),
      ],
    });
    await renderBoard();
    await screen.findByRole('heading', { name: 'PRJ-042 · Budget consumed' });

    const icon = within(tileNamed('PRJ-042 · Budget consumed')).getByRole('img', {
      name: 'Inherited from CKI-P, project PRJ-042',
    });
    expect(icon).toHaveAttribute('title', 'Inherited from CKI-P, project PRJ-042');
  });
});

// Requirement: The board shows an inherited metric (metric-values).
describe('the board shows an inherited metric', () => {
  const ON_13TH = 'Tue, 13 Oct 2026';

  it('An inherited value on the board', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', { metrics: [inheritedTile()] });
    await renderBoard();
    const tileItem = (await screen.findByRole('heading', { name: 'OTIF-Etap' })).closest('li')!;

    expect(tileItem.querySelector(`.${styles.tileValue}`)).toHaveTextContent(/^92$/);
    expect(tileItem).toHaveTextContent(`From ${ON_13TH}`);
    // The team the value comes from is named to assistive technology too.
    expect(
      within(tileItem).getByText(`From the meeting of ${CKIP.name} on ${ON_13TH}`),
    ).toHaveClass('visually-hidden');
    expect(tileItem).toHaveAttribute('data-status', 'green');
  });

  it('No data yet', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        inheritedTile({
          value: null,
          // Even were a colour sent, an empty week shows none.
          status: 'amber',
          read_at: null,
          previous: '88',
          change: null,
        }),
      ],
    });
    await renderBoard();
    const tileItem = (await screen.findByRole('heading', { name: 'OTIF-Etap' })).closest('li')!;

    expect(tileItem.querySelector(`.${styles.tileValue}`)).toHaveTextContent(en.inherited.noData);
    expect(tileItem).toHaveAttribute('data-status', 'no_data');
    expect(within(tileItem).getByRole('button', { name: /^No data\./ })).toHaveAttribute(
      'data-status',
      'no_data',
    );
    expect(tileItem).not.toHaveTextContent('88');
    expect(within(tileItem).queryByText(/^From /)).toBeNull();
  });
});

// Requirement: A saved fallback is shown with the value (derived-metrics).
describe('a tile with a saved fallback', () => {
  it('carries the warning beside its value', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        tile({
          fallback: [
            {
              team: CKIP,
              metric: {
                id: 'metric-prj-042-rag',
                name: 'RAG Status',
                project: { id: 'prj-1', code: 'PRJ-042', name: 'Billing rewrite', active: true },
                product: null,
              },
              meeting_id: 'm-ckip-2026-10-06',
              date: '2026-10-06',
            },
          ],
        }),
      ],
    });
    await renderBoard();
    const tileItem = (await screen.findByRole('heading', { name: 'Revenue' })).closest('li')!;

    expect(
      within(tileItem).getByRole('button', {
        name: `${en.inherited.fallbackTitle}: PRJ-042 · RAG Status of CKI-P, from Tue, 6 Oct 2026`,
      }),
    ).toHaveTextContent(en.inherited.fallbackTitle);
  });
});

describe('"Assigned to me" belongs to the visit', () => {
  // specs/problems-and-tasks/spec.md, "The board shows only the viewer's items on request".
  const ME = { employee_id: 'emp-bartek', email: MEMBER, display_name: MEMBER_NAME };

  beforeEach(() => {
    fixtures.items = noItems();
    fixtures.items.tasks.active = [
      task({ id: 't-1', summary: 'Update the agenda', responsible: ME }),
      task({ id: 't-2', summary: 'Book the room' }),
    ];
  });

  const toggle = () => screen.getByRole('button', { name: en.items.mineToggle });
  const tasksShown = () =>
    within(screen.getByRole('region', { name: en.items.tasksHeading })).findAllByRole('listitem');
  const stored = () => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].sort();

  it('The toggle starts off', async () => {
    const user = userEvent.setup();
    await renderWithAddress('?meeting=m-2026-10-14');
    expect(await tasksShown()).toHaveLength(2);
    const storedBefore = stored();

    await user.click(toggle());

    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    expect(await tasksShown()).toHaveLength(1);
    // Neither the address nor storage carries it.
    expect(address().toString()).toBe('meeting=m-2026-10-14');
    expect(stored()).toEqual(storedBefore);

    // Opened again, or reloaded: off, and every active item listed.
    const reloaded = `?${address().toString()}`;
    cleanup();
    await renderWithAddress(reloaded);
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    expect(await tasksShown()).toHaveLength(2);
  });
});
