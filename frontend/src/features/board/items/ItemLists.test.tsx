/**
 * The problems and tasks beside the tiles. One test per scenario of "The
 * board shows the active problems and tasks" in
 * specs/problems-and-tasks/spec.md; the overdue mark is in ItemEntry.test.tsx.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { BoardPage } from '../BoardPage';
import { renderWithLanguage } from '../../../test/render';
import { AddressProbe } from '../../../test/AddressProbe';
import { stubDialog } from '../../auth/dialogStub';
import i18n from '../../../i18n';
import type { ProblemRead, Stage, TaskRead } from '../../../api/items';
import { UNDO_MS } from './ItemLists';
import { en } from '../../../i18n/en';
import { pl } from '../../../i18n/pl';
import controls from '../../../styles/controls.module.css';
import type { Language } from '../../../i18n/languages';
import {
  ADMIN,
  board,
  errorResponse,
  jsonResponse,
  LEADER,
  MEETINGS,
  MEMBER,
  MONDAY,
  noItems,
  problem,
  serveBoard,
  task,
  TEAM_ID,
  TREND,
  writesOf,
  type Fixtures,
} from '../boardFixture';

const fetchMock = vi.fn();
let fixtures: Fixtures;

const EARLIER = { id: 'm-2026-10-07', date: '2026-10-07' };
const COMING = { id: 'm-2026-10-14', date: '2026-10-14' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MONDAY);
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fixtures = {
    boards: Object.fromEntries(MEETINGS.meetings.map((m) => [m.id, board(m.date)])),
    trend: TREND,
    items: noItems(),
    write: () => jsonResponse({}),
  };
  serveBoard(fetchMock, fixtures);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function renderBoard(
  query = '',
  language: Language = 'en',
  auth: { email?: string; isAdmin?: boolean } = { email: MEMBER },
) {
  await renderWithLanguage(
    <Routes>
      <Route
        path="/teams/:teamId"
        element={
          <>
            <BoardPage />
            <AddressProbe />
          </>
        }
      />
    </Routes>,
    language,
    { route: `/teams/${TEAM_ID}${query}`, auth },
  );
  // The first render of a file loads the whole board; under a busy machine that
  // alone can pass the default second, so the first wait is given longer.
  // The values listed have no tile headings; a list named in the address
  // turns the board back to its tiles.
  const listing = query.includes('mode=record') && !query.includes('#');
  await (listing
    ? screen.findByRole('region', { name: /Values at the meeting on/ }, { timeout: 5000 })
    : screen.findByRole('heading', { name: 'Revenue' }, { timeout: 5000 }));
}

function listOf(heading: string) {
  return screen.getByRole('region', { name: heading });
}

async function entriesOf(heading: string) {
  return within(listOf(heading)).findAllByRole('listitem');
}

describe('the board shows the active problems and tasks', () => {
  it('The board names the responsible member', async () => {
    // Requirement (team-membership): the interface names a person by display name.
    fixtures.items!.tasks.active = [
      task({
        id: 't-jan',
        summary: 'Split the test database',
        responsible: {
          employee_id: 'emp-jan',
          email: 'jan.kowalski@example.com',
          display_name: 'Jan Kowalski',
        },
      }),
    ];
    await renderBoard();

    const [row] = await entriesOf(en.items.tasksHeading);
    expect(row).toHaveTextContent('Jan Kowalski');
    expect(row).not.toHaveTextContent('jan.kowalski@example.com');
  });

  it('The lists are shown', async () => {
    fixtures.items!.problems.active = [
      problem({
        id: 'p-1',
        summary: 'Builds are flaky',
        responsible: { employee_id: 'emp-anna', email: LEADER, display_name: 'Anna Nowak' },
        due_on: '2026-10-20',
        stage: 'plan',
      }),
      problem({ id: 'p-2', summary: 'Too many meetings' }),
    ];
    fixtures.items!.tasks.active = [
      task({
        id: 't-1',
        summary: 'Split the test database',
        responsible: {
          employee_id: 'emp-bartek',
          email: MEMBER,
          display_name: 'Bartek Wiśniewski',
        },
        due_on: '2026-10-15',
        stage: 'do',
      }),
      task({ id: 't-2', summary: 'Update the agenda' }),
      task({ id: 't-3', summary: 'Book the room', stage: 'check' }),
    ];
    await renderBoard();

    const lists = screen.getByRole('complementary', { name: en.items.listsLabel });
    expect(within(lists).getByText('Open: 2')).toBeInTheDocument();
    expect(within(lists).getByText('Open: 3')).toBeInTheDocument();
    const problems = await entriesOf(en.items.problemsHeading);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toHaveTextContent('Builds are flaky');
    expect(problems[0]).toHaveTextContent('Anna Nowak');
    expect(problems[0]).not.toHaveTextContent(LEADER);
    expect(problems[0]).toHaveTextContent('Due 20 Oct');
    expect(problems[0]).toHaveTextContent(en.pdca.plan);
    expect(problems[1]).toHaveTextContent(en.items.noResponsible);
    expect(problems[1]).toHaveTextContent(en.items.noDueDate);
    expect(problems[1]).toHaveTextContent(en.pdca.not_started);

    const tasks = await entriesOf(en.items.tasksHeading);
    // In the order the server returned them.
    expect(tasks.map((entry) => entry.querySelector('button')?.textContent)).toEqual([
      'Split the test database',
      'Update the agenda',
      'Book the room',
    ]);
    expect(tasks[0]).toHaveTextContent('Bartek Wiśniewski');
    expect(tasks[0]).toHaveTextContent('Due 15 Oct');
    expect(tasks[0]).toHaveTextContent(en.pdca.do);
    expect(tasks[2]).toHaveTextContent(en.pdca.check);
    // Beside the metrics, not instead of them.
    expect(screen.getByRole('heading', { name: 'Revenue' })).toBeInTheDocument();
  });

  it('The lists are not shown while values are listed', async () => {
    const user = userEvent.setup();
    fixtures.items!.tasks.active = [task({ summary: 'Update the agenda' })];
    const lists = () => screen.queryByRole('complementary', { name: en.items.listsLabel });

    // A member recording the coming meeting.
    await renderBoard('?meeting=m-2026-10-14&mode=record');
    expect(lists()).not.toBeInTheDocument();
    expect(screen.queryByText('Update the agenda')).not.toBeInTheDocument();

    // Back to the tiles, both lists are there again.
    await user.click(screen.getByRole('button', { name: en.board.showTiles }));
    expect(
      await within(listOf(en.items.tasksHeading)).findByText('Update the agenda'),
    ).toBeVisible();
    expect(listOf(en.items.problemsHeading)).toBeInTheDocument();
  });

  it.each([
    ['a visitor lists a frozen meeting', { email: 'visitor@example.com' }],
    ['an administrator corrects it', { email: ADMIN, isAdmin: true }],
  ])('The lists are not shown while values are listed: %s', async (_, auth) => {
    await renderBoard('?meeting=m-2026-09-30&mode=record', 'en', auth);

    expect(
      screen.queryByRole('complementary', { name: en.items.listsLabel }),
    ).not.toBeInTheDocument();
  });

  it('New at this meeting', async () => {
    fixtures.items!.tasks.active = [
      task({ id: 't-new', summary: 'Raised now', raised_meeting: COMING }),
      task({ id: 't-old', summary: 'Raised before', raised_meeting: EARLIER }),
      task({ id: 't-none', summary: 'Raised with no meeting', raised_meeting: null }),
    ];
    await renderBoard();

    const [raisedNow, raisedBefore, raisedWithout] = await entriesOf(en.items.tasksHeading);
    expect(within(raisedNow!).getByText(en.items.new)).toBeInTheDocument();
    expect(within(raisedBefore!).queryByText(en.items.new)).not.toBeInTheDocument();
    expect(within(raisedWithout!).queryByText(en.items.new)).not.toBeInTheDocument();
  });

  it('Closed at this meeting', async () => {
    const closed = { archived: true, stage: 'act' as const, closed_at: '2026-10-12T07:00:00Z' };
    fixtures.items!.problems.archived = [
      problem({ id: 'p-closed', ...closed, closed_meeting: COMING }),
    ];
    fixtures.items!.tasks.archived = [
      task({ id: 't-closed', ...closed, closed_meeting: COMING }),
      task({ id: 't-earlier', ...closed, closed_meeting: EARLIER }),
    ];
    await renderBoard();

    expect(await screen.findByText('Closed at this meeting: 2')).toBeInTheDocument();
  });

  it('The lists do not depend on the meeting shown', async () => {
    const user = userEvent.setup();
    fixtures.items!.problems.active = [
      problem({ summary: 'Builds are flaky', raised_meeting: null }),
    ];
    fixtures.items!.tasks.active = [task({ summary: 'Update the agenda', raised_meeting: COMING })];
    await renderBoard();
    await entriesOf(en.items.tasksHeading);
    expect(screen.getByText(en.items.new)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: `← ${en.board.previousMeeting}` }));
    await screen.findByRole('heading', { name: 'Revenue' });

    const [onlyProblem] = await entriesOf(en.items.problemsHeading);
    const [onlyTask] = await entriesOf(en.items.tasksHeading);
    expect(onlyProblem).toHaveTextContent('Builds are flaky');
    expect(onlyTask).toHaveTextContent('Update the agenda');
    // The same items; only what is new to the meeting shown differs.
    expect(screen.queryByText(en.items.new)).not.toBeInTheDocument();
  });

  it('Nothing is open', async () => {
    fixtures.items!.tasks.active = [task()];
    await renderBoard('', 'pl');

    expect(
      await within(listOf(pl.items.problemsHeading)).findByText(pl.items.noProblems),
    ).toBeInTheDocument();
    expect(within(listOf(pl.items.problemsHeading)).queryByRole('list')).not.toBeInTheDocument();
    expect(await entriesOf(pl.items.tasksHeading)).toHaveLength(1);
  });
});

describe('the board’s lists can be reached from an address', () => {
  let scrolled: Element[];
  let release: () => void;

  beforeEach(() => {
    scrolled = [];
    // jsdom lays nothing out, so it has no scrollIntoView of its own.
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
    // The lists arrive only after the board has first been drawn.
    const held = new Promise<void>((resolve) => (release = resolve));
    const served = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      /\/(problems|tasks)\?state=active$/.test(url)
        ? held.then(() => served(url, init))
        : served(url, init),
    );
    fixtures.items!.problems.active = [problem({ id: 'p-1', summary: 'Builds are flaky' })];
    fixtures.items!.tasks.active = [task({ id: 't-1', summary: 'Split the test database' })];
  });

  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('The tasks list is brought into view', async () => {
    await renderBoard('#tasks');
    expect(scrolled).toHaveLength(0);

    release();

    await within(listOf(en.items.tasksHeading)).findByText('Split the test database');
    await waitFor(() => expect(scrolled).toHaveLength(1));
    expect(scrolled[0]).toBe(listOf(en.items.tasksHeading));
    expect(scrolled[0]).toHaveAttribute('id', 'tasks');
  });

  it('A list named while the recording view is asked for', async () => {
    await renderBoard('?meeting=m-2026-10-14&mode=record#tasks');

    release();

    await within(listOf(en.items.tasksHeading)).findByText('Split the test database');
    await waitFor(() => expect(scrolled).toEqual([listOf(en.items.tasksHeading)]));
    // The tiles, not the recording view, and an address no longer asking for it.
    expect(screen.getByRole('heading', { name: 'Revenue' })).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: /Values at the meeting on/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent(
      `/teams/${TEAM_ID}?meeting=m-2026-10-14#tasks`,
    );
    expect(screen.getByRole('button', { name: en.board.record })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('The problems list is brought into view', async () => {
    await renderBoard('#problems');
    expect(scrolled).toHaveLength(0);

    release();

    await within(listOf(en.items.problemsHeading)).findByText('Builds are flaky');
    await waitFor(() => expect(scrolled).toHaveLength(1));
    expect(scrolled[0]).toBe(listOf(en.items.problemsHeading));
    expect(scrolled[0]).toHaveAttribute('id', 'problems');
  });

  /** The entries marked as asked for, in either list. */
  function marked(): HTMLElement[] {
    const lists = screen.getByRole('complementary', { name: en.items.listsLabel });
    return Array.from(lists.querySelectorAll<HTMLElement>('[aria-current="true"]'));
  }

  it("The lists' own addresses still work", async () => {
    await renderBoard('#tasks');

    release();

    await within(listOf(en.items.tasksHeading)).findByText('Split the test database');
    await waitFor(() => expect(scrolled).toEqual([listOf(en.items.tasksHeading)]));
    expect(marked()).toEqual([]);
    expect(screen.queryByText(en.items.askedFor)).not.toBeInTheDocument();
  });

  it('A task is brought into view and marked', async () => {
    fixtures.items!.tasks.active = [
      task({ id: 't-1', summary: 'Split the test database' }),
      task({ id: 't-2', summary: 'Book the room' }),
    ];
    await renderBoard('#task-t-2');
    expect(scrolled).toHaveLength(0);

    release();

    const [, booked] = await entriesOf(en.items.tasksHeading);
    await waitFor(() => expect(scrolled).toEqual([booked]));
    expect(booked).toHaveAttribute('id', 'task-t-2');
    expect(marked()).toEqual([booked]);
    // Said in words before the entry, not by the outline alone.
    expect(booked!.textContent).toMatch(new RegExp(`^${en.items.askedFor}`));
    expect(document.activeElement).toBe(
      within(booked!).getByRole('button', { name: 'Change: Book the room' }),
    );
    // Not pulled back by a refetch: once per fragment.
    expect(scrolled).toHaveLength(1);
  });

  it('A task is brought into view and marked: for a viewer who may not change it', async () => {
    await renderBoard('#task-t-1', 'en', { email: 'visitor@example.com' });

    release();

    const [entry] = await entriesOf(en.items.tasksHeading);
    await waitFor(() => expect(document.activeElement).toBe(entry));
    expect(entry).toHaveAttribute('tabindex', '-1');
    expect(entry).toHaveAttribute('aria-current', 'true');
    expect(scrolled).toEqual([entry]);
  });

  it('An item named while the recording view is asked for', async () => {
    await renderBoard('?meeting=m-2026-10-14&mode=record#task-t-1');

    release();

    const [entry] = await entriesOf(en.items.tasksHeading);
    await waitFor(() => expect(scrolled).toEqual([entry]));
    expect(entry).toHaveAttribute('aria-current', 'true');
    expect(document.activeElement).toBe(
      within(entry!).getByRole('button', { name: 'Change: Split the test database' }),
    );
    // The tiles, not the recording view, and an address no longer asking for it.
    expect(screen.getByRole('heading', { name: 'Revenue' })).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: /Values at the meeting on/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent(
      `/teams/${TEAM_ID}?meeting=m-2026-10-14#task-t-1`,
    );
  });

  it('A closed item is named', async () => {
    const user = userEvent.setup();
    fixtures.items!.problems.archived = [
      problem({ id: 'p-closed', summary: 'Too many meetings', archived: true, stage: 'act' }),
    ];
    await renderBoard('#problem-p-closed');

    release();

    const problems = listOf(en.items.problemsHeading);
    expect(await within(problems).findByText(en.items.notActive_problem)).toBeInTheDocument();
    await waitFor(() => expect(scrolled).toEqual([problems]));
    expect(marked()).toEqual([]);
    expect(within(listOf(en.items.tasksHeading)).queryByText(en.items.notActive_task)).toBeNull();

    await user.click(within(problems).getByRole('link', { name: en.items.notActiveLink }));

    expect(screen.getByTestId('address')).toHaveTextContent(
      `/teams/${TEAM_ID}?meeting=m-2026-10-14&view=archived`,
    );
    expect(await screen.findByText('Too many meetings')).toBeInTheDocument();
  });

  it('A closed item is named: in Polish', async () => {
    await renderBoard('#task-t-gone', 'pl');

    release();

    const tasks = listOf(pl.items.tasksHeading);
    expect(await within(tasks).findByText(pl.items.notActive_task)).toBeInTheDocument();
    expect(within(tasks).getByRole('link', { name: pl.items.notActiveLink })).toBeInTheDocument();
    await waitFor(() => expect(scrolled).toEqual([tasks]));
  });
});

describe('the board shows only the viewer’s items on request', () => {
  const ME = { employee_id: 'emp-bartek', email: MEMBER, display_name: 'Bartek Wiśniewski' };
  const ANNA = { employee_id: 'emp-anna', email: LEADER, display_name: 'Anna Nowak' };
  const toggle = (name: string = en.items.mineToggle) => screen.getByRole('button', { name });

  beforeEach(() => {
    fixtures.items!.problems.active = [
      problem({ id: 'p-1', summary: 'Builds are flaky', responsible: ANNA }),
      problem({ id: 'p-2', summary: 'Too many meetings' }),
    ];
    fixtures.items!.tasks.active = [
      task({ id: 't-1', summary: 'Split the test database', responsible: ANNA }),
      task({ id: 't-2', summary: 'Update the agenda', responsible: ME }),
      task({ id: 't-3', summary: 'Book the room' }),
    ];
  });

  it("Only the viewer's items are shown", async () => {
    const user = userEvent.setup();
    await renderBoard();
    expect(await entriesOf(en.items.tasksHeading)).toHaveLength(3);

    await user.click(toggle());

    const tasks = await entriesOf(en.items.tasksHeading);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toHaveTextContent('Update the agenda');
    const problems = listOf(en.items.problemsHeading);
    expect(within(problems).getByText(en.items.noProblemsMine)).toBeInTheDocument();
    expect(within(problems).queryByRole('list')).not.toBeInTheDocument();
    // Every active item is still counted; what is the viewer's is said beside it.
    expect(within(problems).getByText('Open: 2')).toBeInTheDocument();
    expect(within(problems).getByText('0 assigned to you')).toBeInTheDocument();
    expect(within(listOf(en.items.tasksHeading)).getByText('Open: 3')).toBeInTheDocument();
    expect(
      within(listOf(en.items.tasksHeading)).getByText('1 assigned to you'),
    ).toBeInTheDocument();

    // With names hidden the filter still works, and names no one.
    await user.click(screen.getByRole('checkbox', { name: en.pulse.hideNames }));
    const [onlyMine] = await entriesOf(en.items.tasksHeading);
    expect(onlyMine).toHaveTextContent('Update the agenda');
    expect(onlyMine).not.toHaveTextContent('Bartek Wiśniewski');

    await user.click(toggle());

    expect(await entriesOf(en.items.tasksHeading)).toHaveLength(3);
    expect(screen.queryByText(/assigned to you/)).not.toBeInTheDocument();
  });

  it('The toggle states its state', async () => {
    const user = userEvent.setup();
    await renderBoard('', 'pl');
    await entriesOf(pl.items.tasksHeading);
    const mineToggle = toggle(pl.items.mineToggle);
    expect(mineToggle).toHaveClass(controls.button!);
    expect(mineToggle).toHaveAttribute('aria-pressed', 'false');

    await user.click(mineToggle);

    expect(mineToggle).toHaveAttribute('aria-pressed', 'true');
    // Not colour alone: each list says in words how many of its items are shown.
    expect(
      within(listOf(pl.items.tasksHeading)).getByText('Przypisane do Ciebie: 1'),
    ).toBeInTheDocument();
    expect(
      within(listOf(pl.items.problemsHeading)).getByText(pl.items.noProblemsMine),
    ).toBeInTheDocument();
  });
});

/**
 * Enough of the server to see a stage change land: the item takes the stage,
 * and reaching `act` moves it to the archive.
 */
function changeStage(url: string, init: RequestInit): Response {
  const { stage } = JSON.parse(String(init.body)) as { stage: Stage };
  const list = fixtures.items![url.includes('/problems/') ? 'problems' : 'tasks'];
  const id = decodeURIComponent(url.split('/').at(-1) ?? '');
  const current = (list.active as (ProblemRead | TaskRead)[]).find((item) => item.id === id)!;
  const changed = { ...current, stage };
  if (stage === 'act') {
    list.active = list.active.filter((item) => item.id !== id) as never;
    list.archived = [...list.archived, { ...changed, archived: true }] as never;
  } else {
    list.active = list.active.map((item) => (item.id === id ? changed : item)) as never;
  }
  return jsonResponse(changed);
}

function stageChanges(kind: 'problems' | 'tasks', id: string): unknown[] {
  return writesOf(fetchMock)
    .filter(([url, init]) => url.endsWith(`/${kind}/${id}`) && init.method === 'PATCH')
    .map(([, init]) => JSON.parse(String(init.body)));
}

/** Holds every write until the returned function is called. */
function holdWrites(): () => void {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const served = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((url: string, init?: RequestInit) =>
    init?.method && init.method !== 'GET' ? held.then(() => served(url, init)) : served(url, init),
  );
  return release;
}

function ball(stage: Stage, next: Stage, language: Language = 'en') {
  const catalogue = language === 'en' ? en : pl;
  const label = language === 'en' ? 'move on to' : 'przesuń na';
  return `${catalogue.pdca[stage]}: ${label} ${catalogue.pdca[next]}`;
}

/** The lists' live region, in whichever language the lists are named. */
function liveRegion(): HTMLElement {
  const lists = screen.getByRole('complementary', {
    name: new RegExp(`^(${en.items.listsLabel}|${pl.items.listsLabel})$`),
  });
  return lists.querySelector<HTMLElement>('[aria-live="polite"]')!;
}

function undoButtons() {
  return screen.queryAllByRole('button', { name: /^Undo/ });
}

describe('a step from the list shows, says and can take back what it did', () => {
  beforeAll(stubDialog);

  beforeEach(() => {
    fixtures.write = changeStage;
  });

  it('A second activation while saving is ignored', async () => {
    fixtures.items!.tasks.active = [task({ stage: 'plan' })];
    const release = holdWrites();
    await renderBoard();
    const user = userEvent.setup();

    const control = await screen.findByRole('button', { name: ball('plan', 'do') });
    await user.click(control);
    await waitFor(() => expect(control).toHaveAttribute('aria-busy', 'true'));
    expect(control).toHaveAttribute('aria-disabled', 'true');
    expect(control).not.toBeDisabled();
    await user.click(control);
    expect(control).toHaveFocus();

    release();

    await waitFor(() => expect(control).toHaveAccessibleName(ball('do', 'check')));
    expect(control).not.toHaveAttribute('aria-busy');
    expect(control).toHaveFocus();
    expect(stageChanges('tasks', 'task-1')).toEqual([{ stage: 'do' }]);
  });

  it('A failed step releases the control', async () => {
    fixtures.items!.tasks.active = [task({ stage: 'plan' })];
    fixtures.write = () => errorResponse(409, null, 'task.archived');
    await renderBoard('', 'pl');
    const user = userEvent.setup();

    const control = await screen.findByRole('button', { name: ball('plan', 'do', 'pl') });
    await user.click(control);

    expect(await screen.findByText(pl.errors['task.archived'])).toBeInTheDocument();
    expect(control).not.toHaveAttribute('aria-busy');
    expect(control).not.toHaveAttribute('aria-disabled');
    expect(control).toHaveAccessibleName(ball('plan', 'do', 'pl'));
    expect(screen.queryByRole('button', { name: /^Cofnij/ })).not.toBeInTheDocument();
  });

  it('A step is announced', async () => {
    fixtures.items!.tasks.active = [
      task({ id: 't-1', summary: 'Update the agenda', stage: 'do' }),
      task({ id: 't-2', summary: 'Book the room', stage: 'plan' }),
    ];
    await renderBoard();
    const user = userEvent.setup();
    // Empty from mount, so the first message is read.
    expect(liveRegion()).toHaveTextContent(/^$/);

    await user.click(await screen.findByRole('button', { name: ball('do', 'check') }));
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent('“Update the agenda” moved to Check'),
    );

    await act(() => i18n.changeLanguage('pl'));
    await user.click(screen.getByRole('button', { name: ball('plan', 'do', 'pl') }));
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(`Przesunięto „Book the room” na etap ${pl.pdca.do}`),
    );
  });

  it('A close is announced', async () => {
    fixtures.items!.problems.active = [problem({ summary: 'Builds are flaky', stage: 'check' })];
    await renderBoard();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: ball('check', 'act') }));
    const confirm = screen.getByRole('dialog', { name: en.items.confirmCloseHeading });
    await user.click(within(confirm).getByRole('button', { name: en.items.confirmClose }));

    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent('“Builds are flaky” closed and archived'),
    );
  });

  it('A mis-click is undone', async () => {
    fixtures.items!.tasks.active = [task({ summary: 'Update the agenda', stage: 'plan' })];
    await renderBoard();
    const user = userEvent.setup();

    const control = await screen.findByRole('button', { name: ball('plan', 'do') });
    await user.click(control);
    const undo = await screen.findByRole('button', {
      name: 'Undo: move Update the agenda back to Plan',
    });
    expect(undo).toHaveTextContent(en.items.undo);
    await user.click(undo);

    await waitFor(() => expect(control).toHaveAccessibleName(ball('plan', 'do')));
    expect(undoButtons()).toHaveLength(0);
    expect(control).toHaveFocus();
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent('“Update the agenda” moved back to Plan'),
    );
    const [entry] = await entriesOf(en.items.tasksHeading);
    expect(entry).toHaveTextContent('Update the agenda');
    expect(stageChanges('tasks', 'task-1')).toEqual([{ stage: 'do' }, { stage: 'plan' }]);
  });

  describe('with a clock', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(MONDAY);
    });

    async function stepped() {
      fixtures.items!.tasks.active = [task({ summary: 'Update the agenda', stage: 'plan' })];
      await renderBoard();
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.click(await screen.findByRole('button', { name: ball('plan', 'do') }));
      return {
        user,
        undo: await screen.findByRole('button', { name: /^Undo: move Update the agenda/ }),
      };
    }

    it('Undo lapses after its time', async () => {
      await stepped();

      act(() => vi.advanceTimersByTime(UNDO_MS - 1000));
      expect(undoButtons()).toHaveLength(1);
      act(() => vi.advanceTimersByTime(2000));

      expect(undoButtons()).toHaveLength(0);
      expect(screen.getByRole('button', { name: ball('do', 'check') })).toBeInTheDocument();
      expect(stageChanges('tasks', 'task-1')).toEqual([{ stage: 'do' }]);
    });

    it('Undo waits while it is focused', async () => {
      const { undo } = await stepped();

      act(() => vi.advanceTimersByTime(UNDO_MS / 2));
      act(() => undo.focus());
      act(() => vi.advanceTimersByTime(UNDO_MS * 3));
      expect(undo).toBeInTheDocument();
      expect(undo).toHaveFocus();

      // Let go, it has its full time again, and then goes.
      act(() => screen.getByRole('button', { name: ball('do', 'check') }).focus());
      act(() => vi.advanceTimersByTime(UNDO_MS - 1000));
      expect(undoButtons()).toHaveLength(1);
      act(() => vi.advanceTimersByTime(2000));
      expect(undoButtons()).toHaveLength(0);
    });
  });

  it('The next step replaces the undo', async () => {
    fixtures.items!.tasks.active = [
      task({ id: 't-1', summary: 'Update the agenda', stage: 'plan' }),
      task({ id: 't-2', summary: 'Book the room', stage: 'not_started' }),
    ];
    await renderBoard();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: ball('plan', 'do') }));
    await screen.findByRole('button', { name: /^Undo: move Update the agenda/ });
    await user.click(screen.getByRole('button', { name: ball('not_started', 'plan') }));

    await screen.findByRole('button', { name: 'Undo: move Book the room back to Not started' });
    expect(undoButtons()).toHaveLength(1);
    const [first, second] = await entriesOf(en.items.tasksHeading);
    expect(within(first!).queryByRole('button', { name: /^Undo/ })).not.toBeInTheDocument();
    expect(within(second!).getByRole('button', { name: /^Undo/ })).toBeInTheDocument();
  });

  it('A close cannot be undone', async () => {
    fixtures.items!.tasks.active = [task({ summary: 'Update the agenda', stage: 'check' })];
    await renderBoard();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: ball('check', 'act') }));
    const confirm = screen.getByRole('dialog', { name: en.items.confirmCloseHeading });
    await user.click(within(confirm).getByRole('button', { name: en.items.confirmClose }));

    expect(
      await within(listOf(en.items.tasksHeading)).findByText(en.items.noTasks),
    ).toBeInTheDocument();
    expect(undoButtons()).toHaveLength(0);
    expect(fixtures.items!.tasks.archived).toEqual([
      expect.objectContaining({ id: 'task-1', archived: true, stage: 'act' }),
    ]);
  });
});

describe('focus has a place after an item closes', () => {
  beforeAll(stubDialog);

  beforeEach(() => {
    fixtures.write = changeStage;
  });

  async function closeFromBall(name: string, index = 0) {
    const user = userEvent.setup();
    const balls = await screen.findAllByRole('button', { name });
    await user.click(balls[index]!);
    const confirm = screen.getByRole('dialog', { name: en.items.confirmCloseHeading });
    await user.click(within(confirm).getByRole('button', { name: en.items.confirmClose }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  }

  it('Focus moves to the next entry', async () => {
    fixtures.items!.tasks.active = [
      task({ id: 't-1', summary: 'Update the agenda', stage: 'check' }),
      task({ id: 't-2', summary: 'Book the room', stage: 'check' }),
      task({ id: 't-3', summary: 'Send the minutes', stage: 'check' }),
    ];
    await renderBoard();

    await closeFromBall(ball('check', 'act'));

    await waitFor(() => expect(entriesOf(en.items.tasksHeading)).resolves.toHaveLength(2));
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.itemId).toBe('t-2'));
    expect(document.activeElement).toHaveAccessibleName(ball('check', 'act'));
  });

  it('Focus moves to the heading of an emptied list', async () => {
    fixtures.items!.problems.active = [problem({ summary: 'Builds are flaky', stage: 'check' })];
    await renderBoard();

    await closeFromBall(ball('check', 'act'));

    expect(
      await within(listOf(en.items.problemsHeading)).findByText(en.items.noProblems),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: en.items.problemsHeading }),
      ),
    );
  });
});
