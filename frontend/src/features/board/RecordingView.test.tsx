/**
 * The recording view. One test per scenario of "The recording view" in
 * specs/metric-values/spec.md, then how each row saves, the completeness
 * header, and an administrator's correction.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { BoardPage } from './BoardPage';
import { RecordingView } from './RecordingView';
import styles from './board.module.css';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import { formatMeetingDate } from '../../i18n/format';
import type { BoardMetric, DerivedValue, MetricDefinition } from '../../api/metrics';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';
import {
  ADMIN,
  aggregateAnswer,
  aggregateMetric,
  aggregateOf,
  board,
  CKIP,
  definition,
  errorResponse,
  inheritedDefinition,
  inheritedTile,
  foundIn,
  jsonResponse,
  MEETINGS,
  MEMBER,
  MEMBER_NAME,
  MONDAY,
  productParent,
  projectParent,
  gap,
  RAG_TYPE,
  ragDefinition,
  ragTile,
  serveBoard,
  TEAM_ID,
  threshold,
  tile,
  TREND,
  writesOf,
  type Fixtures,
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

async function openRecording(
  language: Language = 'en',
  auth: { email?: string; isAdmin?: boolean } = { email: MEMBER },
  meetingId = 'm-2026-10-14',
  caption: string = en.board.record,
) {
  const user = userEvent.setup();
  await renderWithLanguage(
    <Routes>
      <Route path="/teams/:teamId" element={<BoardPage />} />
    </Routes>,
    language,
    { route: `/teams/${TEAM_ID}?meeting=${meetingId}`, auth },
  );
  await user.click(await screen.findByRole('button', { name: caption }));
  return user;
}

/** A metric's status list. */
function statusList(metric: string): HTMLSelectElement {
  return screen.getByRole('combobox', { name: `Status: ${metric}` });
}

/** Chooses one option of a metric's status list by its caption. */
async function chooseStatus(user: UserEvent, metric: string, option: string) {
  await user.selectOptions(
    statusList(metric),
    within(statusList(metric)).getByRole('option', { name: option }),
  );
}

/** The caption of the option a metric's status list shows as chosen. */
function chosenStatus(metric: string): string | undefined {
  const list = statusList(metric);
  return list.selectedOptions[0]?.textContent ?? undefined;
}

/** The table's column headers, the head row's only: a group's heading spans them all. */
function columnHeaders(table: HTMLElement): HTMLElement[] {
  const [head] = within(table).getAllByRole('rowgroup');
  return within(head!).getAllByRole('columnheader');
}

function lastWrite(): { url: string; body: unknown } {
  const [url, init] = writesOf(fetchMock).at(-1) ?? ['', {}];
  return { url, body: JSON.parse(String(init.body)) };
}

describe('the recording view has its own address', () => {
  async function openAt(query: string) {
    await renderWithLanguage(
      <Routes>
        <Route path="/teams/:teamId" element={<BoardPage />} />
      </Routes>,
      'en',
      { route: `/teams/${TEAM_ID}${query}`, auth: { email: MEMBER } },
    );
    // The board's first render is the slow one under a full run, as in the item tests.
    return screen.findByRole('region', { name: /Values at the meeting on/ }, { timeout: 5000 });
  }

  it('The recording view is opened from its address', async () => {
    // Monday the 12th: next Wednesday's meeting is the 14th.
    const view = await openAt('?meeting=m-2026-10-14&mode=record');

    expect((screen.getByLabelText(en.board.meetingSelectLabel) as HTMLSelectElement).value).toBe(
      'm-2026-10-14',
    );
    expect(within(view).getByRole('textbox', { name: 'Value: Revenue' })).toBeEnabled();
  });

  it('opens the recording view of a frozen meeting read-only from its address', async () => {
    const view = await openAt('?meeting=m-2026-09-30&mode=record');

    expect(within(view).queryByRole('textbox')).not.toBeInTheDocument();
    expect(view).toHaveTextContent(en.recording.readOnly);
  });
});

describe('the recording view', () => {
  it('A number is typed in the Polish format', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [tile({ value: null, status: 'no_data', change: null, improvement: null })],
    });
    const user = await openRecording('pl', { email: MEMBER }, 'm-2026-10-14', pl.board.record);

    const field = screen.getByRole('textbox', { name: 'Wartość: Revenue' });
    await user.type(field, '95,3');
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [tile({ value: '95.3', status: 'green' })],
    });
    await user.tab();

    expect(lastWrite()).toEqual({
      url: `/api/teams/${TEAM_ID}/meetings/m-2026-10-14/values/metric-revenue`,
      body: { value: '95.3', manual_status: null, comment: null },
    });
    expect(await screen.findByText(pl.recording.saved)).toBeInTheDocument();
    expect(field).toHaveValue('95,3');
    await user.click(screen.getByRole('button', { name: pl.board.showTiles }));
    const tileItem = (await screen.findByRole('heading', { name: 'Revenue' })).closest('li')!;
    expect(tileItem).toHaveTextContent('95,3 %');
    expect(tileItem).toHaveTextContent(pl.status.green);
  });

  it('a hidden metric is recorded', async () => {
    // Scenario: A hidden metric is recorded.
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      completeness: { recorded: 1, total: 2, missing: [], owing: 0 },
      metrics: [
        tile(),
        tile({
          metric: definition({
            id: 'metric-zatrudnienie',
            name: 'Zatrudnienie',
            unit: '',
            decimals: 0,
            hidden: true,
          }),
          threshold: null,
          value: null,
          status: 'no_data',
          previous: '409',
          change: null,
          improvement: null,
        }),
      ],
    });
    const user = await openRecording();

    const field = screen.getByRole('textbox', { name: 'Value: Zatrudnienie' });
    expect(statusList('Zatrudnienie')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Comment: Zatrudnienie' })).toBeInTheDocument();
    await user.type(field, '412');
    await user.tab();

    expect(lastWrite()).toEqual({
      url: `/api/teams/${TEAM_ID}/meetings/m-2026-10-14/values/metric-zatrudnienie`,
      body: { value: '412', manual_status: null, comment: null },
    });
    expect(await screen.findByText(en.recording.saved)).toBeInTheDocument();
  });

  it('shows a version’s target value and tolerances on its row', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        tile({
          metric: definition({ direction: 'within_band' }),
          threshold: threshold({
            target_value: '72.3',
            green_pct: '5',
            amber_pct: '10',
            green_lo: '68.685',
            green_hi: '75.915',
            amber_lo: '65.07',
            amber_hi: '79.53',
          }),
        }),
      ],
    });
    await openRecording();

    const view = screen.getByRole('region', { name: /Values at the meeting on/ });
    expect(view.textContent?.replace(/\u00a0/g, ' ')).toContain(
      'Target value 72.3 % · green ±5% · amber ±10% · Last meeting: 85.0 %',
    );
  });

  it('A frozen meeting is read-only', async () => {
    fixtures.boards['m-2026-09-30'] = board('2026-09-30', {
      metrics: [tile({ comment: 'Late invoice' })],
    });
    await openRecording('en', { email: MEMBER }, 'm-2026-09-30', en.board.list);

    const view = screen.getByRole('region', { name: /Values at the meeting on/ });
    expect(within(view).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(view).queryByRole('combobox')).not.toBeInTheDocument();
    expect(view).toHaveTextContent('90.0 %');
    expect(view).toHaveTextContent('Late invoice');
    expect(view).toHaveTextContent(en.recording.readOnly);
  });

  it('The fields line up in columns', async () => {
    await renderWithLanguage(
      <RecordingView
        teamId={TEAM_ID}
        mode="edit"
        board={board('2026-10-14', {
          metrics: [
            tile(),
            tile({
              metric: definition({
                id: 'metric-lead',
                name: 'Lead time from commit to production',
                unit: 'working days',
              }),
            }),
          ],
        })}
      />,
      'en',
    );

    const table = screen.getByRole('table');
    expect(columnHeaders(table).map((header) => header.textContent)).toEqual([
      en.recording.metricColumn,
      en.recording.value,
      en.recording.status,
      en.recording.comment,
      en.recording.stateColumn,
    ]);
    for (const name of ['Revenue', 'Lead time from commit to production']) {
      const row = within(table).getByRole('row', { name: new RegExp(name) });
      const cells = within(row).getAllByRole('cell');
      expect(
        within(cells[0]!).getByRole('textbox', { name: `Value: ${name}` }),
      ).toBeInTheDocument();
      expect(
        within(cells[1]!).getByRole('combobox', { name: `Status: ${name}` }),
      ).toBeInTheDocument();
      expect(
        within(cells[2]!).getByRole('textbox', { name: `Comment: ${name}` }),
      ).toBeInTheDocument();
    }
  });

  it('Each field is named after its metric', async () => {
    await renderWithLanguage(
      <RecordingView
        teamId={TEAM_ID}
        mode="edit"
        board={board('2026-10-14', {
          metrics: [
            tile(),
            tile({ metric: definition({ id: 'metric-nps', name: 'NPS', unit: '' }) }),
          ],
        })}
      />,
      'pl',
    );

    for (const name of ['Revenue', 'NPS']) {
      expect(screen.getByRole('textbox', { name: `Wartość: ${name}` })).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: `Status: ${name}` })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: `Komentarz: ${name}` })).toBeInTheDocument();
    }
    // The bare captions appear once, as column headers, not on every row.
    for (const caption of [pl.recording.value, pl.recording.comment]) {
      expect(screen.getAllByText(caption, { exact: true })).toHaveLength(1);
      expect(screen.queryByLabelText(caption, { exact: true })).not.toBeInTheDocument();
    }
  });

  it('A frozen meeting uses the same columns', async () => {
    await renderWithLanguage(
      <RecordingView
        teamId={TEAM_ID}
        mode="readOnly"
        board={board('2026-09-30', { metrics: [tile({ comment: 'Late invoice' })] })}
      />,
      'en',
    );

    const table = screen.getByRole('table');
    expect(columnHeaders(table)).toHaveLength(5);
    const row = within(table).getByRole('row', { name: /Revenue/ });
    const cells = within(row).getAllByRole('cell');
    expect(cells).toHaveLength(4);
    expect(cells[0]).toHaveTextContent('90.0 %');
    expect(cells[1]).toHaveTextContent(en.status.amber);
    expect(cells[2]).toHaveTextContent('Late invoice');
    expect(within(table).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('A narrow screen stacks each metric', async () => {
    await renderWithLanguage(
      <RecordingView teamId={TEAM_ID} mode="edit" board={board('2026-10-14')} />,
      'pl',
    );

    const row = within(screen.getByRole('table')).getByRole('row', { name: /Revenue/ });
    expect(within(row).getByRole('rowheader')).toHaveAttribute(
      'data-label',
      pl.recording.metricColumn,
    );
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.dataset.label),
    ).toEqual([
      pl.recording.value,
      pl.recording.status,
      pl.recording.comment,
      pl.recording.stateColumn,
    ]);
  });

  it('heads the list with how complete the recording is, and who is still missing', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      completeness: {
        recorded: 12,
        total: 14,
        missing: [
          {
            metric_id: 'a',
            name: 'NPS',
            project: null,
            product: null,
            owner: { id: 'emp-bartek', email: MEMBER, display_name: MEMBER_NAME },
          },
          { metric_id: 'b', name: 'OTIF', project: null, product: null, owner: null },
        ],
        owing: 2,
      },
    });
    await openRecording();

    expect(screen.getByText('Recorded: 12 of 14')).toBeInTheDocument();
    expect(screen.getByText(`Still missing: NPS (${MEMBER_NAME}), OTIF`)).toBeInTheDocument();
  });

  it('shows each metric’s threshold and its number at the previous meeting', async () => {
    await openRecording();

    const view = screen.getByRole('region', { name: /Values at the meeting on/ });
    expect(view).toHaveTextContent('Green from 95.0 %, amber from 85.0 % · Last meeting: 85.0 %');
  });

  it('sends the number, the comment and the colour together', async () => {
    const user = await openRecording();

    await chooseStatus(user, 'Revenue', en.status.red);
    await user.type(screen.getByRole('textbox', { name: 'Comment: Revenue' }), 'Release slipped');
    await user.tab();

    expect(lastWrite().body).toEqual({
      value: '90',
      manual_status: 'red',
      comment: 'Release slipped',
    });
  });

  it('A status is set by hand with the toggle', async () => {
    const user = await openRecording();

    await chooseStatus(user, 'Revenue', en.status.red);
    await user.type(screen.getByRole('textbox', { name: 'Comment: Revenue' }), 'Release slipped');
    await user.tab();

    expect(lastWrite().body).toEqual({
      value: '90',
      manual_status: 'red',
      comment: 'Release slipped',
    });
    expect(statusList('Revenue')).toHaveValue('red');
    expect(chosenStatus('Revenue')).toBe(en.status.red);
    expect(screen.getByRole('columnheader', { name: en.recording.status })).toBeInTheDocument();
  });

  it('The list defaults to Automatic', async () => {
    await openRecording();

    expect(statusList('Revenue')).toHaveValue('');
    expect(chosenStatus('Revenue')).toBe(en.recording.automatic);
    expect(
      within(statusList('Revenue'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([en.recording.automatic, en.status.green, en.status.amber, en.status.red]);
  });

  it('The colours are shown in colour', async () => {
    // The class names are what a test can see; contrast.test.ts holds each
    // colour to 4.5:1 in both themes.
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [tile({ manual_status: 'amber', set_by_hand: true, comment: 'Close call' })],
    });
    await openRecording();

    const list = statusList('Revenue');
    const option = (name: string) => within(list).getByRole('option', { name });
    expect(option(en.recording.automatic)).toHaveClass(styles.statusAutomatic!);
    expect(option(en.status.green)).toHaveClass(styles.statusGreen!);
    expect(option(en.status.amber)).toHaveClass(styles.statusAmber!);
    expect(option(en.status.red)).toHaveClass(styles.statusRed!);
    expect(list).toHaveValue('amber');
    expect(list).toHaveClass(styles.statusAmber!);
    expect(list).not.toHaveClass(styles.statusAutomatic!);
  });

  it('Automatic clears a status set by hand', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [tile({ manual_status: 'red', set_by_hand: true, comment: 'Release slipped' })],
    });
    const user = await openRecording();
    expect(statusList('Revenue')).toHaveValue('red');

    await chooseStatus(user, 'Revenue', en.recording.automatic);
    await user.tab();

    expect(lastWrite().body).toEqual({
      value: '90',
      manual_status: null,
      comment: 'Release slipped',
    });
    expect(statusList('Revenue')).toHaveClass(styles.statusAutomatic!);
  });

  it('The number field fits ten characters', async () => {
    await openRecording();

    expect(screen.getByRole('textbox', { name: 'Value: Revenue' })).toHaveAttribute('size', '10');
  });

  it('saves nothing when a field is left unchanged', async () => {
    const user = await openRecording();

    await user.click(screen.getByRole('textbox', { name: 'Value: Revenue' }));
    await user.tab();

    expect(writesOf(fetchMock)).toEqual([]);
  });

  it('refuses a number it cannot read without sending it', async () => {
    const user = await openRecording();

    const field = screen.getByRole('textbox', { name: 'Value: Revenue' });
    await user.clear(field);
    await user.type(field, '95,3,1');
    await user.tab();

    expect(writesOf(fetchMock)).toEqual([]);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a number, such as 95.3.');
    expect(field).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the reason the API gives on the row', async () => {
    fixtures.write = () => errorResponse(422, 'comment', 'metric_value.comment_required');
    const user = await openRecording();

    await chooseStatus(user, 'Revenue', en.status.red);
    await user.tab();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      en.errors['metric_value.comment_required'],
    );
  });

  it('lets an administrator correct a frozen meeting, sending the reason with each save', async () => {
    fixtures.boards['m-2026-09-30'] = board('2026-09-30');
    const user = await openRecording(
      'en',
      { email: ADMIN, isAdmin: true },
      'm-2026-09-30',
      en.board.correct,
    );

    await user.type(screen.getByLabelText(en.recording.reasonLabel), 'Late invoice booked');
    const field = screen.getByRole('textbox', { name: 'Value: Revenue' });
    await user.clear(field);
    await user.type(field, '91');
    await user.tab();

    expect(lastWrite().body).toEqual({
      value: '91',
      manual_status: null,
      comment: null,
      reason: 'Late invoice booked',
    });
  });

  it('lists every active metric the board returns', async () => {
    await renderWithLanguage(
      <RecordingView
        teamId={TEAM_ID}
        mode="edit"
        board={board('2026-10-14', {
          metrics: [
            tile(),
            tile({ metric: definition({ id: 'metric-nps', name: 'NPS', unit: '' }) }),
          ],
        })}
      />,
      'en',
    );

    expect(screen.getByRole('textbox', { name: 'Value: Revenue' })).toHaveValue('90');
    expect(screen.getByRole('textbox', { name: 'Value: NPS' })).toBeInTheDocument();
  });

  /** Each group body's heading and the metrics listed under it, in order. */
  function listedGroups(): [string, string[]][] {
    const [, ...bodies] = within(screen.getByRole('table')).getAllByRole('rowgroup');
    return bodies.map((body) => [
      within(body).getAllByRole('rowheader')[0]?.textContent ?? '',
      within(body)
        .getAllByRole('textbox', { name: /^Value: / })
        .map((field) => field.getAttribute('aria-label')!.replace('Value: ', '')),
    ]);
  }

  function recordingOf(metrics: BoardMetric[]) {
    return renderWithLanguage(
      <RecordingView teamId={TEAM_ID} mode="edit" board={board('2026-10-14', { metrics })} />,
      'en',
    );
  }

  const DELIVERY = { id: 'g-delivery', name: 'Delivery', position: 0 };
  const QUALITY = { id: 'g-quality', name: 'Quality', position: 1 };
  const at = (
    name: string,
    group: typeof DELIVERY | null,
    position: number,
    hidden = false,
  ): BoardMetric =>
    tile({ metric: definition({ id: `metric-${name}`, name, group, position, hidden }) });

  it('The metrics are listed under their groups', async () => {
    await recordingOf([
      at('Morale', null, 0),
      at('Escapes', QUALITY, 1),
      at('Lead time', DELIVERY, 0),
      at('Bugs', QUALITY, 0),
      at('Deploys', DELIVERY, 1),
    ]);

    expect(listedGroups()).toEqual([
      ['Delivery', ['Lead time', 'Deploys']],
      ['Quality', ['Bugs', 'Escapes']],
      [en.board.noGroup, ['Morale']],
    ]);
    // Each heading spans the table's columns as the heading of its group.
    const heading = screen.getByRole('rowheader', { name: 'Delivery' });
    expect(heading).toHaveAttribute('scope', 'rowgroup');
    expect(heading).toHaveAttribute('colspan', '5');
  });

  it('A hidden metric is listed under its group', async () => {
    await recordingOf([at('Bugs', QUALITY, 0), at('Escapes', QUALITY, 1, true)]);

    expect(listedGroups()).toEqual([['Quality', ['Bugs', 'Escapes']]]);
  });

  it('A group with only hidden metrics', async () => {
    await recordingOf([at('Lead time', DELIVERY, 0), at('Base', QUALITY, 0, true)]);

    expect(listedGroups()).toEqual([
      ['Delivery', ['Lead time']],
      ['Quality', ['Base']],
    ]);
  });

  it("A row's message spans the table", async () => {
    const user = await openRecording();
    const field = screen.getByRole('textbox', { name: 'Value: Revenue' });
    const row = within(screen.getByRole('table')).getByRole('row', { name: /Revenue/ });
    const widths = within(row)
      .getAllByRole('cell')
      .map((cell) => cell.className);

    await user.clear(field);
    await user.type(field, 'ninety');
    await user.tab();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Enter a number, such as 95.3.');
    // Not in the row: on the line under it, one cell as wide as the table.
    expect(row).not.toContainElement(alert);
    const line = alert.closest('tr')!;
    expect(line.previousElementSibling).toBe(row);
    const [cell, ...others] = within(line).getAllByRole('cell');
    expect(others).toEqual([]);
    expect(cell).toHaveAttribute('colspan', '5');
    expect(field).toHaveAccessibleDescription('Enter a number, such as 95.3.');
    // The row keeps its cells as they were, the state cell holding no message.
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.className),
    ).toEqual(widths);
    expect(within(row).getAllByRole('cell').at(-1)).toHaveTextContent('');
  });

  it('shows no message line for a row with nothing to say', async () => {
    await openRecording();

    const table = screen.getByRole('table');
    // The head, one group heading and the one metric's row.
    expect(within(table).getAllByRole('row')).toHaveLength(3);
  });
});

/*
 * A RAG metric's row, from specs/rag-metrics: "Recording a RAG value in the
 * recording view", "Red and Amber wait for their comment" and "The meaning of
 * the chosen colour is shown".
 */
describe('a RAG metric in the recording view', () => {
  const NAME = 'RAG status: Health';
  const URL = `/api/teams/${TEAM_ID}/meetings/m-2026-10-14/values/metric-health`;
  const WAITING = en.rag.commentNeeded.replace('{{status}}', en.status.red);

  /** Nothing recorded yet this week; red at the previous meeting. */
  function unrecorded(overrides: Partial<BoardMetric> = {}) {
    return ragTile({
      rag: null,
      status: 'no_data',
      comment: null,
      improvement: null,
      improvement_4: null,
      ...overrides,
    });
  }

  async function openRag(entry = unrecorded()) {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', { metrics: [entry] });
    const user = await openRecording();
    return {
      user,
      list: screen.getByRole<HTMLSelectElement>('combobox', { name: NAME }),
      comment: screen.getByRole('textbox', { name: 'Comment: Health' }),
      row: within(screen.getByRole('table')).getByRole('row', { name: /Health/ }),
    };
  }

  it('Green is recorded at once', async () => {
    const { user, list } = await openRag();

    await user.selectOptions(list, 'Green');
    await user.tab();

    expect(lastWrite()).toEqual({
      url: URL,
      body: { value: null, manual_status: null, rag: 'green', comment: null },
    });
    expect(await screen.findByText(en.recording.saved)).toBeInTheDocument();
  });

  it('The week starts without a status', async () => {
    const { list, comment, row } = await openRag();

    expect(list.selectedOptions[0]).toHaveTextContent(en.rag.noStatus);
    expect(comment).toHaveValue('');
    expect(within(row).getByRole('rowheader')).toHaveTextContent('RAG status · Last meeting: Red');
  });

  it('No Status list', async () => {
    const { list, row } = await openRag(ragTile());

    expect(within(row).getAllByRole('combobox')).toEqual([list]);
    expect(within(row).queryByRole('textbox', { name: /^Value/ })).not.toBeInTheDocument();
    expect(
      within(list)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([en.rag.noStatus, en.status.green, en.status.amber, en.status.red]);
    const [value, status] = within(row).getAllByRole('cell');
    expect(value).toContainElement(list);
    expect(status).toHaveTextContent(/^Amber$/);
  });

  it('Red waits for its comment', async () => {
    const { user, list, comment } = await openRag();

    await user.selectOptions(list, 'Red');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.tab();

    expect(writesOf(fetchMock)).toEqual([]);
    expect(screen.getByRole('alert')).toHaveTextContent(WAITING);
    expect(comment).toBeInvalid();
    expect(comment).toHaveAccessibleDescription(expect.stringContaining(WAITING));
  });

  it('The comment completes it', async () => {
    const { user, list, comment } = await openRag();
    await user.selectOptions(list, 'Red');
    await user.tab();
    expect(comment).toHaveFocus();

    await user.type(comment, 'Supplier is two weeks late');
    await user.tab();

    expect(lastWrite()).toEqual({
      url: URL,
      body: {
        value: null,
        manual_status: null,
        rag: 'red',
        comment: 'Supplier is two weeks late',
      },
    });
    expect(writesOf(fetchMock)).toHaveLength(1);
    expect(await screen.findByText(en.recording.saved)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('holds a recorded red whose comment is emptied, until it is back', async () => {
    const { user, comment } = await openRag(
      ragTile({ rag: 'red', status: 'red', comment: 'Late' }),
    );

    await user.clear(comment);
    await user.tab();
    expect(writesOf(fetchMock)).toEqual([]);
    expect(screen.getByRole('alert')).toHaveTextContent(WAITING);

    // As recorded again: there is nothing to send and nothing to say.
    await user.type(comment, 'Late');
    await user.tab();
    expect(writesOf(fetchMock)).toEqual([]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not say "Saved" beside a red that waits when an earlier save finishes', async () => {
    const { user, list } = await openRag();
    let finish = () => {};
    const served = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, init: RequestInit = {}) =>
      init.method === 'PUT'
        ? new Promise((resolve) => {
            finish = () => resolve(jsonResponse({}));
          })
        : served(url, init),
    );
    await user.selectOptions(list, 'Green');
    await user.tab();
    await user.selectOptions(list, 'Red');
    await user.tab();
    const reads = fetchMock.mock.calls.length;

    finish();

    // The board is read again once the save has finished.
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(reads));
    expect(screen.getByRole('alert')).toHaveTextContent(WAITING);
    expect(screen.queryByText(en.recording.saved)).not.toBeInTheDocument();
  });

  it('clears a status with its comment', async () => {
    const { user, list, comment } = await openRag();
    await user.selectOptions(list, 'Green');
    await user.tab();
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [ragTile({ rag: 'green', status: 'green', comment: null })],
    });
    await user.type(comment, 'On track');
    await user.tab();
    await user.clear(comment);
    await user.selectOptions(list, en.rag.noStatus);
    await user.tab();

    expect(lastWrite().body).toEqual({
      value: null,
      manual_status: null,
      rag: null,
      comment: null,
    });
  });

  it('The meaning is shown while recording', async () => {
    const meaning = 'At risk, the team can recover it';
    const { user, list } = await openRag(
      unrecorded({
        metric: ragDefinition({ metric_type: { ...RAG_TYPE, amber_meaning: meaning } }),
      }),
    );
    expect(screen.queryByText(new RegExp(meaning))).not.toBeInTheDocument();

    await user.selectOptions(list, 'Amber');

    const note = screen.getByText(new RegExp(meaning));
    expect(note.closest('td')).toHaveAttribute('colspan', '5');
    expect(list).toHaveAccessibleDescription(`Amber: ${meaning}`);
    // It informs, and is nothing to put right.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('A colour without a meaning', async () => {
    const { user, list } = await openRag();
    const rows = screen.getAllByRole('row').length;

    await user.selectOptions(list, 'Green');

    expect(screen.getAllByRole('row')).toHaveLength(rows);
    expect(list).not.toHaveAccessibleDescription();
  });

  it('is corrected by an administrator with the reason', async () => {
    fixtures.boards['m-2026-09-30'] = board('2026-09-30', {
      metrics: [ragTile({ rag: 'green', status: 'green', comment: null })],
    });
    const user = await openRecording(
      'en',
      { email: ADMIN, isAdmin: true },
      'm-2026-09-30',
      en.board.correct,
    );
    await user.type(screen.getByLabelText(en.recording.reasonLabel), 'Reported too late');
    await user.selectOptions(screen.getByRole('combobox', { name: NAME }), 'Amber');
    await user.type(screen.getByRole('textbox', { name: 'Comment: Health' }), 'Slipping');
    await user.tab();

    expect(writesOf(fetchMock)).toHaveLength(1);
    expect(lastWrite().body).toEqual({
      value: null,
      manual_status: null,
      rag: 'amber',
      comment: 'Slipping',
      reason: 'Reported too late',
    });
  });

  it('reads in words at a frozen meeting', async () => {
    await renderWithLanguage(
      <RecordingView
        teamId={TEAM_ID}
        mode="readOnly"
        board={board('2026-09-30', { metrics: [ragTile()] })}
      />,
      'pl',
    );

    const [value, status] = within(screen.getByRole('row', { name: /Health/ })).getAllByRole(
      'cell',
    );
    expect(value).toHaveTextContent(pl.status.amber);
    expect(status).toHaveTextContent(pl.status.amber);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

/*
 * "Derive in the recording view", from specs/derived-metrics: a derived
 * metric's number worked out from its sources, filled in and saved as typed.
 */
describe('derive in the recording view', () => {
  const UNITS = ['BPW', 'CKBiR', 'CKI-P', 'CKI-W', 'ODM', 'CKI-S'];
  const NUMBERS = ['90', '97', '87', '83', '105', '101'];
  const PLATFORM = { id: TEAM_ID, name: 'Platform' };
  const CKIP = { id: 'team-ckip', name: 'CKI-P' };

  /** "OTIF E", the mean of its six units on the same board, with no number yet. */
  function otif(derivation: MetricDefinition['derivation'] = mean()) {
    return tile({
      metric: definition({ id: 'metric-otif', name: 'OTIF E', derivation }),
      value: null,
      status: 'no_data',
      change: null,
      improvement: null,
    });
  }

  function mean(): MetricDefinition['derivation'] {
    return {
      kind: 'mean',
      sources: UNITS.map((unit) => ({
        team: PLATFORM,
        metric: { id: `metric-${unit}`, name: `OTIF E: ${unit}`, project: null, product: null },
        weight: null,
      })),
      aggregate: null,
    };
  }

  function derived(): DerivedValue {
    return {
      value: '93.833333',
      kind: 'mean',
      sources: UNITS.map((unit, index) => ({
        team: PLATFORM,
        metric: { id: `metric-${unit}`, name: `OTIF E: ${unit}`, project: null, product: null },
        meeting_id: 'm-2026-10-14',
        date: '2026-10-14',
        value: NUMBERS[index]!,
        rag: null,
        previous: null,
        weight: null,
        fallback: false,
      })),
      aggregate: null,
    };
  }

  beforeEach(() => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', { metrics: [tile(), otif()] });
    fixtures.derive = () => jsonResponse(derived());
  });

  function deriveUrls(): string[] {
    return (fetchMock.mock.calls as [string][])
      .map(([url]) => url)
      .filter((url) => url.endsWith('/derivation'));
  }

  it('deriving fills and saves the number', async () => {
    // Scenario: Deriving fills and saves the number.
    const user = await openRecording();

    await user.click(screen.getByRole('button', { name: 'Derive: OTIF E' }));

    expect(deriveUrls()).toEqual([
      `/api/teams/${TEAM_ID}/meetings/m-2026-10-14/metrics/metric-otif/derivation`,
    ]);
    expect(screen.getByRole('textbox', { name: 'Value: OTIF E' })).toHaveValue('93.833333');
    expect(lastWrite()).toEqual({
      url: `/api/teams/${TEAM_ID}/meetings/m-2026-10-14/values/metric-otif`,
      body: { value: '93.833333', manual_status: null, comment: null },
    });
    expect(await screen.findByText(en.recording.saved)).toBeInTheDocument();
    expect(screen.getByText('Mean of 6: 90 · 97 · 87 · 83 · 105 · 101')).toBeInTheDocument();
  });

  it('derives in Polish, the number and the note formatted for the language', async () => {
    fixtures.derive = () =>
      jsonResponse({
        ...derived(),
        sources: derived().sources.map((source, index) =>
          index === 0 ? { ...source, value: '90.5' } : source,
        ),
      });
    const user = await openRecording('pl', { email: MEMBER }, 'm-2026-10-14', pl.board.record);

    await user.click(screen.getByRole('button', { name: 'Wylicz: OTIF E' }));

    expect(screen.getByRole('textbox', { name: 'Wartość: OTIF E' })).toHaveValue('93,833333');
    expect(lastWrite().body).toEqual({ value: '93.833333', manual_status: null, comment: null });
    expect(screen.getByText('Średnia z 6: 90,5 · 97 · 87 · 83 · 105 · 101')).toBeInTheDocument();
  });

  it('Deriving a weighted mean names the weights', async () => {
    // Scenario: Deriving a weighted mean names the weights.
    const WEIGHTS = ['3', '1', '1'];
    const sources = UNITS.slice(0, 3).map((unit, index) => ({
      team: PLATFORM,
      metric: { id: `metric-${unit}`, name: `OTIF E: ${unit}`, project: null, product: null },
      weight: WEIGHTS[index]!,
    }));
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [otif({ kind: 'weighted_mean', sources, aggregate: null })],
    });
    fixtures.derive = () =>
      jsonResponse({
        value: '90.8',
        kind: 'weighted_mean',
        sources: sources.map((source, index) => ({
          ...source,
          meeting_id: 'm-2026-10-14',
          date: '2026-10-14',
          value: NUMBERS[index]!,
          rag: null,
          previous: null,
          fallback: false,
        })),
        aggregate: null,
      } satisfies DerivedValue);
    const user = await openRecording('pl', { email: MEMBER }, 'm-2026-10-14', pl.board.record);

    await user.click(screen.getByRole('button', { name: 'Wylicz: OTIF E' }));

    expect(screen.getByRole('textbox', { name: 'Wartość: OTIF E' })).toHaveValue('90,8');
    expect(lastWrite().body).toEqual({ value: '90.8', manual_status: null, comment: null });
    expect(
      screen.getByText('Średnia ważona z 3: 90 (waga 3) · 97 (waga 1) · 87 (waga 1)'),
    ).toBeInTheDocument();
  });

  it('a derived number can be changed', async () => {
    // Scenario: A derived number can be changed.
    const user = await openRecording();
    await user.click(screen.getByRole('button', { name: 'Derive: OTIF E' }));
    expect(lastWrite().body).toMatchObject({ value: '93.833333' });

    const field = screen.getByRole('textbox', { name: 'Value: OTIF E' });
    await user.clear(field);
    await user.type(field, '95');
    await user.tab();

    expect(lastWrite()).toEqual({
      url: `/api/teams/${TEAM_ID}/meetings/m-2026-10-14/values/metric-otif`,
      body: { value: '95', manual_status: null, comment: null },
    });
    expect(field).toHaveValue('95');
    // The note named the derived numbers, which are no longer the value.
    expect(screen.queryByText(/^Mean of 6:/)).not.toBeInTheDocument();
  });

  it('a missing source is named', async () => {
    // Scenario: A missing source is named.
    fixtures.derive = () =>
      errorResponse(409, `sources[${UNITS.indexOf('CKI-S')}]`, 'derivation.source_missing');
    const user = await openRecording();

    await user.click(screen.getByRole('button', { name: 'Derive: OTIF E' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'OTIF E: CKI-S has no number for that week.',
    );
    expect(screen.getByRole('textbox', { name: 'Value: OTIF E' })).toHaveValue('');
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it('names every missing source, another team’s with its team, and a missing previous meeting', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        otif({
          kind: 'mean',
          sources: [
            {
              team: CKIP,
              metric: { id: 'metric-otif-etap', name: 'OTIF-Etap', project: null, product: null },
              weight: null,
            },
            {
              team: PLATFORM,
              metric: { id: 'metric-bpw', name: 'OTIF E: BPW', project: null, product: null },
              weight: null,
            },
          ],
          aggregate: null,
        }),
      ],
    });
    fixtures.derive = () =>
      jsonResponse(
        {
          errors: [
            { field: 'sources[0]', code: 'derivation.source_missing', message: 'x' },
            { field: 'sources[1]', code: 'derivation.source_missing', message: 'x' },
          ],
        },
        409,
      );
    const user = await openRecording('pl', { email: MEMBER }, 'm-2026-10-14', pl.board.record);

    await user.click(screen.getByRole('button', { name: 'Wylicz: OTIF E' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'OTIF-Etap (CKI-P): brak liczby w tym tygodniu. OTIF E: BPW: brak liczby w tym tygodniu.',
    );

    fixtures.derive = () => errorResponse(409, 'sources[0]', 'derivation.previous_missing');
    await user.click(screen.getByRole('button', { name: 'Wylicz: OTIF E' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'OTIF-Etap (CKI-P): brak liczby na poprzednim spotkaniu zespołu.',
      ),
    );
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it('notes both numbers and both meetings of a change since the previous meeting', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        otif({
          kind: 'delta',
          sources: [
            {
              team: PLATFORM,
              metric: { id: 'metric-staff', name: 'Zatrudnienie', project: null, product: null },
              weight: null,
            },
          ],
          aggregate: null,
        }),
      ],
    });
    fixtures.derive = () =>
      jsonResponse({
        value: '-4',
        kind: 'delta',
        sources: [
          {
            team: PLATFORM,
            metric: { id: 'metric-staff', name: 'Zatrudnienie', project: null, product: null },
            meeting_id: 'm-2026-10-14',
            date: '2026-10-14',
            value: '391',
            rag: null,
            previous: { meeting_id: 'm-2026-09-30', date: '2026-09-30', value: '395' },
            weight: null,
            fallback: false,
          },
        ],
        aggregate: null,
      } satisfies DerivedValue);
    const user = await openRecording();

    await user.click(screen.getByRole('button', { name: 'Derive: OTIF E' }));

    expect(screen.getByRole('textbox', { name: 'Value: OTIF E' })).toHaveValue('-4');
    expect(lastWrite().body).toEqual({ value: '-4', manual_status: null, comment: null });
    const note = screen.getByText(/^Change: 391 on .* minus 395 on /);
    expect(note).toHaveTextContent(
      `Change: 391 on ${formatMeetingDate('2026-10-14', 'en', '')} minus 395 on ${formatMeetingDate('2026-09-30', 'en', '')}`,
    );
  });

  it('no derive on a metric without a derivation', async () => {
    // Scenario: No Derive on a metric without a derivation.
    await openRecording();

    expect(screen.getAllByRole('button', { name: /^Derive:/ })).toEqual([
      screen.getByRole('button', { name: 'Derive: OTIF E' }),
    ]);
    const revenue = screen.getByRole('row', { name: /Revenue/ });
    expect(within(revenue).queryByRole('button')).not.toBeInTheDocument();
  });

  it('no derive on a frozen meeting', async () => {
    // Scenario: No Derive on a frozen meeting.
    fixtures.boards['m-2026-09-30'] = board('2026-09-30', { metrics: [tile(), otif()] });
    await openRecording('en', { email: MEMBER }, 'm-2026-09-30', en.board.list);

    const view = screen.getByRole('region', { name: /Values at the meeting on/ });
    expect(view).toHaveTextContent(en.recording.readOnly);
    expect(within(view).queryByRole('button', { name: /Derive/ })).not.toBeInTheDocument();
  });

  it('Derive sits beside the number field', async () => {
    await openRecording();

    const field = screen.getByRole('textbox', { name: 'Value: OTIF E' });
    const derive = screen.getByRole('button', { name: 'Derive: OTIF E' });
    // One container that does not wrap holds both, so they share a line.
    const holder = field.parentElement!;
    expect(holder).toHaveClass(styles.valueField!);
    expect(holder).toContainElement(derive);
    expect(holder.children).toHaveLength(2);
  });

  it("Several missing sources fit the row's width", async () => {
    fixtures.derive = () =>
      jsonResponse(
        {
          errors: ['BPW', 'CKBiR', 'CKI-S'].map((unit) => ({
            field: `sources[${UNITS.indexOf(unit)}]`,
            code: 'derivation.source_missing',
            message: 'x',
          })),
        },
        409,
      );
    const user = await openRecording();

    await user.click(screen.getByRole('button', { name: 'Derive: OTIF E' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'OTIF E: BPW has no number for that week. ' +
        'OTIF E: CKBiR has no number for that week. ' +
        'OTIF E: CKI-S has no number for that week.',
    );
    const row = screen.getByRole('textbox', { name: 'Value: OTIF E' }).closest('tr')!;
    // Under the row and as wide as the table, not in the state column.
    expect(row).not.toContainElement(alert);
    const line = alert.closest('tr')!;
    expect(line.previousElementSibling).toBe(row);
    expect(alert.closest('td')).toHaveAttribute('colspan', '5');
    expect(within(row).getAllByRole('cell').at(-1)).toHaveTextContent('');
  });

  it("notes the numbers used on the row's message line", async () => {
    const user = await openRecording();

    await user.click(screen.getByRole('button', { name: 'Derive: OTIF E' }));

    const note = await screen.findByText('Mean of 6: 90 · 97 · 87 · 83 · 105 · 101');
    const row = screen.getByRole('row', { name: /OTIF E/ });
    expect(row).not.toContainElement(note);
    expect(note.closest('tr')!.previousElementSibling).toBe(row);
    expect(note.closest('td')).toHaveAttribute('colspan', '5');
    // The state column says only whether the row was saved.
    expect(await within(row).findByText(en.recording.saved)).toBeInTheDocument();
  });

  it('derives in an administrator’s correction, the save carrying the reason', async () => {
    fixtures.boards['m-2026-09-30'] = board('2026-09-30', { metrics: [otif()] });
    const user = await openRecording(
      'en',
      { email: ADMIN, isAdmin: true },
      'm-2026-09-30',
      en.board.correct,
    );

    await user.type(screen.getByLabelText(en.recording.reasonLabel), 'Units corrected');
    await user.click(screen.getByRole('button', { name: 'Derive: OTIF E' }));

    expect(lastWrite()).toEqual({
      url: `/api/teams/${TEAM_ID}/meetings/m-2026-09-30/values/metric-otif`,
      body: {
        value: '93.833333',
        manual_status: null,
        comment: null,
        reason: 'Units corrected',
      },
    });
  });
});

/** The requests to derive a number, by the metric asked for. */
function derivedMetrics(): string[] {
  return (fetchMock.mock.calls as [string][])
    .map(([url]) => /\/metrics\/([^/]+)\/derivation$/.exec(url)?.[1])
    .filter((id) => id !== undefined);
}

/** The message line under a metric's row, or nothing when the row has none. */
function messageLine(metric: string): HTMLElement | null {
  const row = screen.getByRole('textbox', { name: `Value: ${metric}` }).closest('tr')!;
  const next = row.nextElementSibling as HTMLElement | null;
  return next?.className === styles.messageRow ? next : null;
}

const NUMBER_TYPE = { id: 'type-budget', name: 'Budget consumed', value_domain: 'number' } as const;
const GAP = { without_metric: [gap(projectParent('PRJ-050'))] };

/** "At risk" on the board, with the number recorded for it. */
function atRisk(answer: DerivedValue, value: string | null, metric?: Partial<MetricDefinition>) {
  return tile({
    metric: aggregateMetric(answer, metric),
    threshold: null,
    value,
    status: value === null ? 'no_data' : 'no_threshold',
  });
}

/*
 * "Derive an aggregate in the recording view", from specs/derived-metrics: the
 * metrics found for the team's active projects or products, rather than named.
 */
describe('derive an aggregate in the recording view', () => {
  /** Opens the recording view on an aggregate with no number yet, and derives it. */
  async function deriveOn(answer: DerivedValue, response: () => Response) {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', { metrics: [atRisk(answer, null)] });
    fixtures.derive = response;
    const user = await openRecording();
    await user.click(screen.getByRole('button', { name: 'Derive: At risk' }));
  }
  const field = () => screen.getByRole('textbox', { name: 'Value: At risk' });

  it('A count names what it counted', async () => {
    const answer = aggregateAnswer('2', foundIn('red', 'green', 'red', 'amber', 'green'));
    await deriveOn(answer, () => jsonResponse(answer));

    expect(await screen.findByText('Red: 2 of 5.')).toBeInTheDocument();
    expect(messageLine('At risk')).toHaveTextContent(/^Red: 2 of 5\.$/);
    expect(field()).toHaveValue('2');
    expect(lastWrite()).toEqual({
      url: `/api/teams/${TEAM_ID}/meetings/m-2026-10-14/values/metric-at-risk`,
      body: { value: '2', manual_status: null, comment: null },
    });
    expect(await screen.findByText(en.recording.saved)).toBeInTheDocument();
  });

  it('A percentage names what it counted', async () => {
    const answer = aggregateAnswer('25', foundIn('green', 'red', 'amber', 'green'), {
      kind: 'colour_percentage',
    });
    await deriveOn(answer, () => jsonResponse(answer));

    expect(await screen.findByText('Red: 1 of 4.')).toBeInTheDocument();
    expect(field()).toHaveValue('25');
  });

  it('The note names the gap', async () => {
    const answer = aggregateAnswer('2', foundIn('red', 'green', 'red', 'amber', 'green'), {
      aggregate: aggregateOf(GAP),
    });
    await deriveOn(answer, () => jsonResponse(answer));

    expect(await screen.findByText('Red: 2 of 5.')).toBeInTheDocument();
    expect(messageLine('At risk')).toHaveTextContent('No metric of this type: PRJ-050.');
  });

  it('names the numbers of a sum, and the products without a metric', async () => {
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
          metric_type: NUMBER_TYPE,
          colour: null,
          without_metric: [gap(productParent('Archive')), gap(productParent('Search'))],
        }),
      },
    );
    await deriveOn(answer, () => jsonResponse(answer));

    expect(await screen.findByText('Sum of 2: 10 · 20.5')).toBeInTheDocument();
    expect(messageLine('At risk')).toHaveTextContent('No metric of this type: Archive, Search.');
  });

  it('A project without a status is named', async () => {
    const answer = aggregateAnswer('0', [{ parent: projectParent('PRJ-050'), value: 'green' }]);
    await deriveOn(answer, () =>
      errorResponse(409, 'sources[metric-PRJ-050]', 'derivation.source_missing'),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^PRJ-050 · Health has no status for that week\.$/,
    );
    expect(field()).toHaveValue('');
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it('a project without a number is named', async () => {
    const answer = aggregateAnswer('3', foundIn('1', '2'), {
      kind: 'sum',
      aggregate: aggregateOf({ metric_type: NUMBER_TYPE, colour: null }),
    });
    await deriveOn(answer, () =>
      errorResponse(409, 'sources[metric-PRJ-042]', 'derivation.source_missing'),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PRJ-042 · Health has no number for that week.',
    );
  });

  it('a missing metric the page does not know reads as the code’s own text', async () => {
    const answer = aggregateAnswer('1', foundIn('red', 'green'));
    await deriveOn(answer, () =>
      errorResponse(409, 'sources[metric-added-since]', 'derivation.source_missing'),
    );

    expect((await screen.findByRole('alert')).textContent).toBe(
      en.errors['derivation.source_missing'],
    );
  });

  it('No metric is found', async () => {
    await deriveOn(aggregateAnswer('0', []), () =>
      errorResponse(409, null, 'derivation.no_sources'),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No active project has a metric of this type.',
    );
    expect(field()).toHaveValue('');
    expect(writesOf(fetchMock)).toEqual([]);
  });
});

/*
 * "The recording view points out a stale aggregate", from
 * specs/derived-metrics: the recorded number compared with what the sources
 * give now, for as long as the meeting can be edited.
 */
describe('the recording view points out a stale aggregate', () => {
  const ONE_RED = aggregateAnswer('1', foundIn('red', 'green'));
  const TWO_RED = aggregateAnswer('2', foundIn('red', 'red'));
  const STALE = /now give/;

  /** PRJ-042's health, which a member records on the same board. */
  const health = (rag: 'green' | 'red') =>
    ragTile({
      metric: ragDefinition({
        id: 'metric-PRJ-042',
        hidden: true,
        ...projectParent('PRJ-042'),
      }),
      rag,
      status: rag,
      comment: 'Budget at risk',
    });

  function serve(answer: DerivedValue, value: string | null, metric?: Partial<MetricDefinition>) {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [atRisk(answer, value, metric), health('green')],
    });
    fixtures.derive = () => jsonResponse(answer);
  }

  /** The server as it behaves: what is written is what the board then reads. */
  function serveWrites() {
    let recorded = '1.000000';
    let red = false;
    const refresh = () => {
      const answer = red ? TWO_RED : ONE_RED;
      serve(answer, recorded);
      fixtures.boards['m-2026-10-14']!.metrics[1] = health(red ? 'red' : 'green');
    };
    refresh();
    fixtures.write = (url, init) => {
      const body = JSON.parse(String(init.body)) as { value: string; rag?: string };
      if (url.endsWith('/metric-at-risk')) recorded = `${body.value}.000000`;
      else red = body.rag === 'red';
      refresh();
      return jsonResponse({});
    };
  }

  async function recordRed(user: UserEvent) {
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'RAG status: PRJ-042 · Health' }),
      'red',
    );
    await user.tab();
  }

  /** Waits until a derivation asked for in the background has been answered and shown. */
  async function settled(requests: number) {
    await waitFor(() => expect(derivedMetrics()).toHaveLength(requests));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }

  it('A status changes after deriving', async () => {
    serveWrites();
    const user = await openRecording();
    // Derived first, so its note is there to be replaced.
    await user.click(screen.getByRole('button', { name: 'Derive: At risk' }));
    expect(await screen.findByText('Red: 1 of 2.')).toBeInTheDocument();

    await recordRed(user);

    const note = await screen.findByText('The statuses now give 2.');
    expect(messageLine('At risk')).toContainElement(note);
    expect(note).not.toHaveAttribute('role');
    // What "Derive" counted then would contradict it.
    expect(screen.queryByText('Red: 1 of 2.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Derive: At risk' })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: 'Value: At risk' })).toHaveValue('1');
    // 1 stays recorded: the only number sent for the row is the one derived first.
    const sent = writesOf(fetchMock).filter(([url]) => url.endsWith('/metric-at-risk'));
    expect(sent.map(([, init]) => JSON.parse(String(init.body)).value)).toEqual(['1']);
  });

  it('Deriving again clears it', async () => {
    serveWrites();
    const user = await openRecording();
    await recordRed(user);
    await screen.findByText('The statuses now give 2.');
    // Held back, so that the row is seen before the board has read the number back.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const serveNow = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/board')) await held;
      return serveNow(url, init) as Promise<Response>;
    });

    await user.click(screen.getByRole('button', { name: 'Derive: At risk' }));

    expect(await screen.findByText('Red: 2 of 2.')).toBeInTheDocument();
    expect(screen.queryByText(STALE)).not.toBeInTheDocument();
    expect(lastWrite().body).toEqual({
      value: '2',
      manual_status: null,
      comment: null,
    });

    release();
    expect(await screen.findByText(en.recording.saved)).toBeInTheDocument();
    expect(screen.queryByText(STALE)).not.toBeInTheDocument();
    expect(screen.getByText('Red: 2 of 2.')).toBeInTheDocument();
  });

  it('A difference too small to show', async () => {
    const answer = aggregateAnswer('33.333333', foundIn('red', 'green', 'amber'), {
      kind: 'colour_percentage',
    });
    serve(answer, '33.000000', { unit: '%' });
    await openRecording();

    await settled(1);
    expect(messageLine('At risk')).toBeNull();
  });

  it('compares at the metric’s decimals, and shows the number as the board does', async () => {
    const answer = aggregateAnswer('35.45', foundIn('10', '25.45'), {
      kind: 'sum',
      aggregate: aggregateOf({ metric_type: NUMBER_TYPE, colour: null }),
    });
    serve(answer, '35.400000', { unit: '%', decimals: 1 });
    await openRecording('pl', { email: MEMBER }, 'm-2026-10-14', pl.board.record);

    expect(await screen.findByText('Wartości dają teraz 35,5 %.')).toBeInTheDocument();
  });

  it('tells apart numbers a float could not', async () => {
    const answer = aggregateAnswer('123456789012345.000002', foundIn('1', '2'), {
      kind: 'sum',
      aggregate: aggregateOf({ metric_type: NUMBER_TYPE, colour: null }),
    });
    serve(answer, '123456789012345.000001', { decimals: 6 });
    await openRecording();

    expect(
      await screen.findByText('The numbers now give 123,456,789,012,345.000002.'),
    ).toBeInTheDocument();
  });

  it('does not tell a rounded minus zero from zero', async () => {
    const answer = aggregateAnswer('-0.2', foundIn('-1', '0.8'), {
      kind: 'sum',
      aggregate: aggregateOf({ metric_type: NUMBER_TYPE, colour: null }),
    });
    serve(answer, '0.000000');
    await openRecording();

    await settled(1);
    expect(messageLine('At risk')).toBeNull();
  });

  it('Nothing to compare', async () => {
    // No number recorded: not even asked for.
    serve(TWO_RED, null);
    const user = await openRecording();
    await settled(0);
    expect(messageLine('At risk')).toBeNull();
    expect(derivedMetrics()).toEqual([]);

    // Recorded, but a source has no value: refused, and only "Derive" says so.
    await user.click(screen.getByRole('button', { name: en.board.showTiles }));
    const value = '1.000000';
    fixtures.boards['m-2026-10-21'] = board('2026-10-21', {
      editable: true,
      metrics: [atRisk(TWO_RED, value)],
    });
    fixtures.derive = () =>
      errorResponse(409, 'sources[metric-PRJ-042]', 'derivation.source_missing');
    await user.selectOptions(screen.getByLabelText(en.board.meetingSelectLabel), 'm-2026-10-21');
    await user.click(await screen.findByRole('button', { name: en.board.record }));
    await settled(1);
    expect(messageLine('At risk')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Derive: At risk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PRJ-042 · Health has no status for that week.',
    );
  });

  it('says nothing once a source that was there is gone', async () => {
    serve(TWO_RED, '1.000000');
    const user = await openRecording();
    await screen.findByText('The statuses now give 2.');
    fixtures.derive = () =>
      errorResponse(409, 'sources[metric-PRJ-042]', 'derivation.source_missing');

    await user.click(screen.getByRole('button', { name: 'Derive: At risk' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(STALE)).not.toBeInTheDocument();
  });

  it('says nothing once recording leaves a source without a value', async () => {
    serve(TWO_RED, '1.000000');
    const user = await openRecording();
    await screen.findByText('The statuses now give 2.');
    fixtures.derive = () =>
      errorResponse(409, 'sources[metric-PRJ-042]', 'derivation.source_missing');

    await recordRed(user);

    await waitFor(() => expect(screen.queryByText(STALE)).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Only while the meeting can be edited', async () => {
    fixtures.boards['m-2026-09-30'] = board('2026-09-30', {
      metrics: [atRisk(TWO_RED, '1.000000')],
    });
    fixtures.derive = () => jsonResponse(TWO_RED);
    await openRecording('en', { email: MEMBER }, 'm-2026-09-30', en.board.list);

    await settled(0);
    expect(screen.queryByText(STALE)).not.toBeInTheDocument();
    expect(derivedMetrics()).toEqual([]);
  });

  it('asks nothing in an administrator’s correction', async () => {
    fixtures.boards['m-2026-09-30'] = board('2026-09-30', {
      metrics: [atRisk(TWO_RED, '1.000000')],
    });
    fixtures.derive = () => jsonResponse(TWO_RED);
    await openRecording('en', { email: ADMIN, isAdmin: true }, 'm-2026-09-30', en.board.correct);

    await settled(0);
    expect(screen.queryByText(STALE)).not.toBeInTheDocument();
    expect(derivedMetrics()).toEqual([]);
  });

  it('a board without aggregates sends no further request', async () => {
    const named = aggregateMetric({ ...ONE_RED, kind: 'mean', aggregate: null });
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [tile(), tile({ metric: named, value: '7' })],
    });
    await openRecording();

    await settled(0);
    expect(derivedMetrics()).toEqual([]);
  });
});

// Requirement: The recording view shows an inherited metric read-only (metric-values).
describe('the recording view shows an inherited metric read-only', () => {
  const rowOf = (name: string) =>
    screen.getByRole('rowheader', { name: new RegExp(`^${name}`) }).closest('tr')!;

  it('An inherited metric while recording', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        tile(),
        inheritedTile({
          comment: 'Two late deliveries',
          // Derived on CKI-P's board: deriving is not offered here either.
          metric: inheritedDefinition({
            derivation: { kind: 'mean', sources: [], aggregate: null },
          }),
        }),
      ],
    });
    await openRecording();

    const row = rowOf('OTIF-Etap');
    expect(row).toHaveTextContent('92');
    expect(row).toHaveTextContent('From Tue, 13 Oct 2026');
    expect(row).toHaveTextContent(`Recorded by ${CKIP.name}`);
    expect(row).toHaveTextContent('Two late deliveries');
    expect(within(row).queryByRole('textbox')).toBeNull();
    expect(within(row).queryByRole('combobox')).toBeNull();
    expect(within(row).queryByRole('button')).toBeNull();
    // The board's own metric is still recorded as before.
    expect(screen.getByRole('textbox', { name: 'Value: Revenue' })).toBeInTheDocument();
  });

  it('says No data yet for a week its team recorded nothing', async () => {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [tile(), inheritedTile({ value: null, status: 'no_data', read_at: null })],
    });
    await openRecording();

    const row = rowOf('OTIF-Etap');
    expect(row).toHaveTextContent(en.inherited.noData);
    expect(row).toHaveTextContent(en.status.no_data);
    expect(within(row).queryByText(/^From /)).toBeNull();
  });

  it('The view switch leaves it out', async () => {
    const own = ['Revenue', 'NPS', 'Lead time', 'Open bugs'].map((name, index) =>
      tile({
        metric: definition({ id: `metric-${index}`, name }),
        value: index < 3 ? '90' : null,
      }),
    );
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [...own, inheritedTile()],
      completeness: {
        recorded: 3,
        total: 4,
        missing: [
          { metric_id: 'metric-3', name: 'Open bugs', owner: null, project: null, product: null },
        ],
        owing: 0,
      },
    });
    await openRecording();

    expect(screen.getByRole('button', { name: 'Metrics 3/4' })).toBeInTheDocument();
    expect(screen.getByText('Recorded: 3 of 4')).toBeInTheDocument();
  });
});

// Requirement: A saved fallback is shown with the value (derived-metrics).
describe('a saved fallback in the recording view', () => {
  const ON_6TH = 'Tue, 6 Oct 2026';
  const ENTRY = `PRJ-042 · Health of ${CKIP.name}, from ${ON_6TH}`;

  /** Red counted over PRJ-041 and CKI-P's PRJ-042, the latter read in the week before. */
  function withFallback(): DerivedValue {
    const answer = aggregateAnswer('1', foundIn('green', 'red'));
    const [own, inherited] = answer.sources;
    return {
      ...answer,
      sources: [
        own!,
        {
          ...inherited!,
          team: CKIP,
          meeting_id: 'm-ckip-2026-10-06',
          date: '2026-10-06',
          fallback: true,
        },
      ],
    };
  }

  async function deriveOn(answer: DerivedValue) {
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', { metrics: [atRisk(answer, null)] });
    fixtures.derive = () => jsonResponse(answer);
    const user = await openRecording();
    await user.click(screen.getByRole('button', { name: 'Derive: At risk' }));
    return user;
  }

  it('Deriving shows the fallback before saving', async () => {
    // The save never answers: what the row says is said before it is saved.
    fixtures.write = () =>
      ({ ok: true, status: 200, json: () => new Promise(() => {}) }) as Response;
    await deriveOn(withFallback());

    expect(await screen.findByText(ENTRY)).toBeInTheDocument();
    expect(messageLine('At risk')).toHaveTextContent(en.inherited.fallbackNote);
    expect(screen.getByText(en.recording.saving)).toBeInTheDocument();
  });

  it('saving sends the fallbacks of the answer', async () => {
    await deriveOn(withFallback());

    expect(await screen.findByText(en.recording.saved)).toBeInTheDocument();
    expect(lastWrite()).toEqual({
      url: `/api/teams/${TEAM_ID}/meetings/m-2026-10-14/values/metric-at-risk`,
      body: {
        value: '1',
        manual_status: null,
        comment: null,
        fallback: [{ metric_id: 'metric-PRJ-042', meeting_id: 'm-ckip-2026-10-06' }],
      },
    });
  });

  it('a number typed over the derived one sends no fallback', async () => {
    const user = await deriveOn(withFallback());
    await screen.findByText(en.recording.saved);

    const field = screen.getByRole('textbox', { name: 'Value: At risk' });
    await user.clear(field);
    await user.type(field, '3');
    await user.tab();

    await waitFor(() =>
      expect(lastWrite().body).toEqual({ value: '3', manual_status: null, comment: null }),
    );
    expect(screen.queryByText(ENTRY)).toBeNull();
  });

  it('a saved fallback is warned of on its row, and kept when the comment changes', async () => {
    const answer = withFallback();
    fixtures.boards['m-2026-10-14'] = board('2026-10-14', {
      metrics: [
        {
          ...atRisk(answer, '1'),
          fallback: [
            {
              team: CKIP,
              metric: answer.sources[1]!.metric,
              meeting_id: 'm-ckip-2026-10-06',
              date: '2026-10-06',
            },
          ],
        },
      ],
    });
    const user = await openRecording();

    expect(
      screen.getByRole('button', { name: `${en.inherited.fallbackTitle}: ${ENTRY}` }),
    ).toHaveTextContent(en.inherited.fallbackTitle);

    await user.type(screen.getByRole('textbox', { name: 'Comment: At risk' }), 'Checked');
    await user.tab();

    await waitFor(() =>
      expect(lastWrite().body).toEqual({
        value: '1',
        manual_status: null,
        comment: 'Checked',
        fallback: [{ metric_id: 'metric-PRJ-042', meeting_id: 'm-ckip-2026-10-06' }],
      }),
    );
  });
});
