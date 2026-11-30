import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import {
  nextStage,
  type ItemKind,
  type ItemMetric,
  type ProblemRead,
  type Stage,
  type TaskRead,
} from '../../../api/items';
import type { Member } from '../../../api/teams';
import { describeFailure } from '../../../i18n/apiErrors';
import { ConfirmCloseDialog, ItemDialog, type DialogTarget } from './ItemDialog';
import { ItemEntry } from './ItemEntry';
import {
  itemListQueryKey,
  useChangeProblem,
  useChangeTask,
  useProblems,
  useTasks,
} from './useItems';
import controls from '../../../styles/controls.module.css';
import teamStyles from '../../teams/teams.module.css';
import styles from './items.module.css';

/** The address fragment that names each list: `/teams/:id#problems`. */
const anchors: Record<ItemKind, string> = { problem: 'problems', task: 'tasks' };

/** The fragment that names one item, `#task-<id>`: the id its entry carries. */
const ITEM_FRAGMENT = /^(problem|task)-(.+)$/;

/** The item asked about before it closes, and where its entry stood in its list. */
type Closing = ({ kind: 'problem'; item: ProblemRead } | { kind: 'task'; item: TaskRead }) & {
  index: number;
};

/** A step just taken from a ball, which its entry offers to take back. */
interface Undo {
  kind: ItemKind;
  id: string;
  summary: string;
  /** The stage the step came from. */
  previous: Stage;
  /** The stage the step set; a refetch showing another one ends the undo. */
  stage: Stage;
}

/** Where focus goes once a closed item has left its list (design decision 5). */
interface FocusAfterClose {
  kind: ItemKind;
  id: string;
  index: number;
}

/** How long Undo is offered, unless it is hovered or focused. */
export const UNDO_MS = 10_000;

const headingIdOf = (kind: ItemKind) => `items-${kind}-heading`;
const busyKey = (kind: ItemKind, id: string) => `${kind}:${id}`;

/** The stage controls of a list, in the order shown, found again after any refetch. */
function ballsOf(kind: ItemKind): HTMLElement[] {
  const section = document.getElementById(anchors[kind]);
  return section ? Array.from(section.querySelectorAll<HTMLElement>('[data-item-id]')) : [];
}

function ballOf(kind: ItemKind, id: string): HTMLElement | undefined {
  return ballsOf(kind).find((ball) => ball.dataset.itemId === id);
}

function indexOf(kind: ItemKind, id: string): number {
  return ballsOf(kind).findIndex((ball) => ball.dataset.itemId === id);
}

/**
 * The team's active problems and tasks, beside the metric tiles, as the
 * legacy board's aside. The lists are the items as they are now, whichever
 * meeting is shown: a stage has no history to show it as it was then. The
 * meeting shown only decides which entries are new and what was closed at it.
 */
export function ItemLists({
  teamId,
  meetingId,
  members,
  metrics,
  mayChange,
  hideNames = false,
  signedInEmail,
}: {
  teamId: string;
  meetingId: string | undefined;
  members: Member[];
  metrics: ItemMetric[];
  /** Whether the viewer may raise and change the team's items. */
  mayChange: boolean;
  /** Names hidden for screen sharing: no entry names who is responsible. */
  hideNames?: boolean;
  /** Who is looking, for "Assigned to me". */
  signedInEmail?: string | null;
}) {
  const { t } = useTranslation();
  const problems = useProblems(teamId, 'active');
  const tasks = useTasks(teamId, 'active');
  const archivedProblems = useProblems(teamId, 'archived');
  const archivedTasks = useTasks(teamId, 'archived');
  const changeProblem = useChangeProblem(teamId);
  const changeTask = useChangeTask(teamId);
  const [dialog, setDialog] = useState<DialogTarget | null>(null);
  const [closing, setClosing] = useState<Closing | null>(null);
  // Each opening starts from the item as it is then.
  const [opened, setOpened] = useState(0);
  const queryClient = useQueryClient();
  // Per entry, since the one mutation per kind cannot say which row is saving.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [undo, setUndo] = useState<Undo | null>(null);
  const [undoHeld, setUndoHeld] = useState(false);
  // Bumped by anything that ends the undo, so a step landing after it offers none.
  const undoEpoch = useRef(0);
  // A new node per message, so the same text twice is read twice.
  const [announcement, setAnnouncement] = useState({ text: '', count: 0 });
  // Set with the change that closes an item; acted on once the list shows it gone.
  const focusAfterClose = useRef<FocusAfterClose | null>(null);
  // Where the entry open in the dialog stood, should the dialog close it.
  const dialogIndex = useRef(-1);
  // Off whenever the board is opened, and in neither the address nor storage:
  // the board is mostly shown to the whole team, where it must list every item.
  const [mine, setMine] = useState(false);
  const { hash, state } = useLocation();
  const scrolledTo = useRef<string | null>(null);
  const named = hash.slice(1);
  const isList = named === anchors.problem || named === anchors.task;
  const namedItem = ITEM_FRAGMENT.exec(named);
  const namedKind = namedItem?.[1] as ItemKind | undefined;
  const namedId = namedItem ? decodeURIComponent(namedItem[2]!) : undefined;
  // Both, since the problems list above the tasks moves them as it fills.
  const loaded = !problems.isPending && !tasks.isPending;
  const namedReady = (isList || namedItem !== null) && loaded;
  const namedQuery = namedKind === 'problem' ? problems : tasks;
  // Not among the active items: closed since, or never one of the team's.
  const namedGone =
    namedKind !== undefined &&
    namedQuery.data !== undefined &&
    !namedQuery.data.some((item) => item.id === namedId);

  // Brought into view once the lists have their entries, not on mount: they
  // arrive later and would push the list away again. Once per fragment, so a
  // reader scrolling on is not pulled back by a refetch.
  useEffect(() => {
    if (!namedReady) {
      if (!isList && !namedKind) scrolledTo.current = null;
      return;
    }
    if (scrolledTo.current === named) return;
    scrolledTo.current = named;
    if (!namedKind) {
      document.getElementById(named)?.scrollIntoView({ block: 'start' });
      return;
    }
    const entry = namedGone ? null : document.getElementById(`${namedKind}-${namedId}`);
    if (!entry) {
      document.getElementById(anchors[namedKind])?.scrollIntoView({ block: 'start' });
      return;
    }
    entry.scrollIntoView({ block: 'center' });
    // The summary button, the entry's first control, when the viewer may
    // change items; else the entry itself, which then takes focus.
    const target = entry.querySelector<HTMLElement>('button') ?? entry;
    target.focus({ preventScroll: true });
  }, [named, isList, namedKind, namedId, namedGone, namedReady]);

  // Undo lapses after its time, which starts again in full once it is let go.
  useEffect(() => {
    if (!undo || undoHeld) return;
    const timer = setTimeout(() => endUndo(), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo, undoHeld]);

  // A refetch showing the item gone or at another stage (someone else moved
  // it) ends the undo. Read from the cache: what is rendered lags behind it.
  useEffect(() => {
    if (!undo) return;
    const active = queryClient.getQueryData<(ProblemRead | TaskRead)[]>(
      itemListQueryKey(teamId, undo.kind, 'active'),
    );
    if (active && !active.some((item) => item.id === undo.id && item.stage === undo.stage)) {
      endUndo();
    }
  }, [undo, problems.data, tasks.data, queryClient, teamId]);

  // Once the closed item has left the rendered list and no dialog is open,
  // focus the entry now in its place, else the one before, else the heading.
  // In a frame, so it lands after the modal's own cleanup has restored focus
  // to the closed entry's control, which is gone.
  useEffect(() => {
    if (!focusAfterClose.current || dialog || closing) return;
    const { kind, id, index } = focusAfterClose.current;
    const shown = (kind === 'problem' ? problems : tasks).data;
    if (!shown || shown.some((item) => item.id === id)) return;
    focusAfterClose.current = null;
    requestAnimationFrame(() => {
      const balls = ballsOf(kind);
      const target = balls[Math.max(0, Math.min(index, balls.length - 1))];
      (target ?? document.getElementById(headingIdOf(kind)))?.focus();
    });
  }, [dialog, closing, problems, tasks]);

  function announce(text: string) {
    setAnnouncement((current) => ({ text, count: current.count + 1 }));
  }

  function endUndo(next: Undo | null = null) {
    if (!next) undoEpoch.current += 1;
    setUndo(next);
    setUndoHeld(false);
  }

  function markBusy(key: string, on: boolean) {
    setBusy((current) => {
      const changed = new Set(current);
      if (on) changed.add(key);
      else changed.delete(key);
      return changed;
    });
  }

  function announceClosed(summary: string) {
    announce(t('items.announceClosed', { summary }));
  }

  function open(target: DialogTarget) {
    endUndo();
    dialogIndex.current = target.item ? indexOf(target.kind, target.item.id) : -1;
    setDialog(target);
    setOpened((count) => count + 1);
  }

  /**
   * The dialog closes on a cancel and after a save. A save that closed the
   * item has already refetched, so the item is missing from the cached list.
   */
  function closeDialog() {
    const target = dialog;
    setDialog(null);
    const item = target?.item;
    if (!target || !item) return;
    const active = queryClient.getQueryData<(ProblemRead | TaskRead)[]>(
      itemListQueryKey(teamId, target.kind, 'active'),
    );
    if (active && !active.some((entry) => entry.id === item.id)) {
      announceClosed(item.summary);
      focusAfterClose.current = { kind: target.kind, id: item.id, index: dialogIndex.current };
    }
  }

  /** Steps the ball on; the last step closes the item, so it asks first. */
  function moveOn(kind: ItemKind, item: ProblemRead | TaskRead) {
    const next = nextStage(item.stage);
    if (!next) return;
    endUndo();
    const mutation = kind === 'problem' ? changeProblem : changeTask;
    if (next === 'act') {
      // The confirmation shares the mutation; an earlier step's failure is not this one's.
      mutation.reset();
      const index = indexOf(kind, item.id);
      setClosing(
        kind === 'problem'
          ? { kind, item: item as ProblemRead, index }
          : { kind: 'task', item: item as TaskRead, index },
      );
      return;
    }
    const key = busyKey(kind, item.id);
    const epoch = undoEpoch.current;
    markBusy(key, true);
    mutation
      .mutateAsync({ id: item.id, change: { stage: next } })
      .then(() => {
        announce(t('items.announceStep', { summary: item.summary, stage: t(`pdca.${next}`) }));
        if (undoEpoch.current === epoch) {
          endUndo({ kind, id: item.id, summary: item.summary, previous: item.stage, stage: next });
        }
      })
      // The mutation holds the failure, shown below the lists.
      .catch(() => undefined)
      .finally(() => markBusy(key, false));
  }

  /** Takes the step back. Undo is gone at once, so focus goes to the ball it followed. */
  function takeBack(step: Undo) {
    ballOf(step.kind, step.id)?.focus();
    endUndo();
    const key = busyKey(step.kind, step.id);
    markBusy(key, true);
    (step.kind === 'problem' ? changeProblem : changeTask)
      .mutateAsync({ id: step.id, change: { stage: step.previous } })
      .then(() =>
        announce(
          t('items.announceUndo', { summary: step.summary, stage: t(`pdca.${step.previous}`) }),
        ),
      )
      .catch(() => undefined)
      .finally(() => markBusy(key, false));
  }

  function confirmClose() {
    if (!closing) return;
    const { kind, item, index } = closing;
    const mutation = kind === 'problem' ? changeProblem : changeTask;
    mutation.mutate(
      { id: item.id, change: { stage: 'act' } },
      {
        onSuccess: () => {
          focusAfterClose.current = { kind, id: item.id, index };
          setClosing(null);
          announceClosed(item.summary);
        },
      },
    );
  }

  const closingMutation = closing?.kind === 'problem' ? changeProblem : changeTask;
  const closedHere =
    meetingId === undefined || !archivedProblems.data || !archivedTasks.data
      ? undefined
      : [...archivedProblems.data, ...archivedTasks.data].filter(
          (item) => item.closed_meeting?.id === meetingId,
        ).length;
  const stepFailure = changeProblem.error ?? changeTask.error;
  const viewer = signedInEmail?.toLowerCase();
  const isMine = (item: ProblemRead | TaskRead) =>
    viewer !== undefined && item.responsible?.email.toLowerCase() === viewer;
  // The Archived view of the meeting shown, as the board's own view switch leads there.
  const archivedSearch = `?${new URLSearchParams(
    meetingId ? { meeting: meetingId, view: 'archived' } : { view: 'archived' },
  ).toString()}`;

  function list(kind: ItemKind) {
    const query = kind === 'problem' ? problems : tasks;
    const headingId = headingIdOf(kind);
    const all: (ProblemRead | TaskRead)[] = query.data ?? [];
    const items = mine ? all.filter(isMine) : all;
    return (
      <section id={anchors[kind]} className={styles.listSection} aria-labelledby={headingId}>
        <header className={styles.listHeader}>
          {/* Focusable from code only: where focus goes when a close empties the list. */}
          <h2 id={headingId} className={styles.listHeading} tabIndex={-1}>
            {t(kind === 'problem' ? 'items.problemsHeading' : 'items.tasksHeading')}
          </h2>
          {/* Every active item, filter or not: a team's workload must not look smaller. */}
          {query.data && (
            <span className={styles.count}>
              {t('items.activeCount', { count: query.data.length })}
            </span>
          )}
          {query.data && mine && (
            <span className={styles.count}>{t('items.mineCount', { count: items.length })}</span>
          )}
          {mayChange && (
            <button
              type="button"
              className={`${controls.button} ${styles.add}`}
              onClick={() => open({ kind } as DialogTarget)}
            >
              {t(kind === 'problem' ? 'items.addProblem' : 'items.addTask')}
            </button>
          )}
        </header>
        {namedGone && namedKind === kind && (
          <p className={styles.notActive}>
            {t(kind === 'problem' ? 'items.notActive_problem' : 'items.notActive_task')}{' '}
            <Link to={{ search: archivedSearch }} state={state}>
              {t('items.notActiveLink')}
            </Link>
          </p>
        )}
        {query.isPending ? (
          <p className={styles.empty}>{t('items.loading')}</p>
        ) : query.isError ? (
          <p role="alert" className={styles.empty}>
            {t('items.loadFailed')}
          </p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>
            {mine
              ? t(kind === 'problem' ? 'items.noProblemsMine' : 'items.noTasksMine')
              : t(kind === 'problem' ? 'items.noProblems' : 'items.noTasks')}
          </p>
        ) : (
          <ul className={styles.list}>
            {items.map((item) => (
              <ItemEntry
                key={item.id}
                item={item}
                meetingId={meetingId}
                hideNames={hideNames}
                marked={namedKind === kind && namedId === item.id}
                onOpen={
                  mayChange
                    ? () =>
                        open(
                          kind === 'problem'
                            ? { kind, item: item as ProblemRead }
                            : { kind: 'task', item: item as TaskRead },
                        )
                    : undefined
                }
                onMoveOn={mayChange ? () => moveOn(kind, item) : undefined}
                busy={busy.has(busyKey(kind, item.id))}
                undo={
                  undo && undo.kind === kind && undo.id === item.id
                    ? { previous: undo.previous, onUndo: () => takeBack(undo), onHold: setUndoHeld }
                    : undefined
                }
              />
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <aside className={styles.side} aria-label={t('items.listsLabel')}>
      {/* Empty from mount, so the first message is read; polite, as a step is not urgent. */}
      <p className="visually-hidden" aria-live="polite">
        {announcement.text && <span key={announcement.count}>{announcement.text}</span>}
      </p>
      <button
        type="button"
        className={`${controls.button} ${styles.mine}`}
        aria-pressed={mine}
        onClick={() => setMine((on) => !on)}
      >
        {t('items.mineToggle')}
      </button>
      {list('problem')}
      {list('task')}
      {closedHere !== undefined && (
        <p className={styles.closed}>{t('items.closedAtMeeting', { count: closedHere })}</p>
      )}
      {stepFailure && !closing && !dialog && (
        <p role="alert" className={teamStyles.error}>
          {describeFailure(t, stepFailure)}
        </p>
      )}
      {dialog && (
        <ItemDialog
          key={opened}
          teamId={teamId}
          target={dialog}
          members={members}
          metrics={metrics}
          problems={problems.data ?? []}
          onClose={closeDialog}
          onRaiseTask={(problem) => open({ kind: 'task', problemId: problem.id })}
        />
      )}
      {closing && (
        <ConfirmCloseDialog
          summary={closing.item.summary}
          pending={closingMutation.isPending}
          error={closingMutation.error ? describeFailure(t, closingMutation.error) : undefined}
          onConfirm={confirmClose}
          onClose={() => setClosing(null)}
        />
      )}
    </aside>
  );
}
