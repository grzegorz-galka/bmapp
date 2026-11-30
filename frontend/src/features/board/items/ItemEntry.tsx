import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProblemRead, Stage, TaskRead } from '../../../api/items';
import { useFormat } from '../../../i18n/format';
import { PdcaBall } from './PdcaBall';
import controls from '../../../styles/controls.module.css';
import styles from './items.module.css';

/** The entry's way back from a step just taken from its ball. */
export interface EntryUndo {
  /** The stage the step came from, where Undo moves the item back to. */
  previous: Stage;
  onUndo: () => void;
  /** Whether Undo is hovered or focused, so its time does not run out under the reader. */
  onHold: (held: boolean) => void;
}

/**
 * "Undo" after the ball. It reports hover and focus as one "held" state: the
 * time limit waits while either lasts and starts again once both have left.
 */
function UndoButton({ summary, undo }: { summary: string; undo: EntryUndo }) {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const { onHold } = undo;

  useEffect(() => onHold(held), [held, onHold]);

  return (
    <button
      type="button"
      className={`${controls.button} ${styles.undo}`}
      aria-label={t('items.undoLabel', { summary, stage: t(`pdca.${undo.previous}`) })}
      onClick={undo.onUndo}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      {t('items.undo')}
    </button>
  );
}

/**
 * One active problem or task on the board: its summary, who is responsible,
 * when it is due, its stage, and the marks the sample shows beside them.
 *
 * Given `onOpen` the summary opens the item for changing, and given
 * `onMoveOn` the ball moves the stage on; a viewer who may do neither reads
 * the same entry without controls.
 */
export function ItemEntry({
  item,
  meetingId,
  onOpen,
  onMoveOn,
  busy = false,
  undo,
  hideNames = false,
  marked = false,
}: {
  item: ProblemRead | TaskRead;
  /** The meeting the board shows: an item raised at it is new. */
  meetingId: string | undefined;
  onOpen?: () => void;
  onMoveOn?: () => void;
  /** Its step is saving: the ball takes no further activation. */
  busy?: boolean;
  /** Given right after a step from the ball, the entry offers to take it back. */
  undo?: EntryUndo;
  /** Names hidden for screen sharing: the responsible member is left out. */
  hideNames?: boolean;
  /** The entry the address names: marked in words as well as by an outline. */
  marked?: boolean;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const isNew = meetingId !== undefined && item.raised_meeting?.id === meetingId;
  const problem = 'problem' in item ? item.problem : null;
  // Only a task carries the problem it came from.
  const kind = 'problem' in item ? 'task' : 'problem';

  return (
    // The id is the item's own address on the board (`#task-<id>`). With no
    // summary button to take focus, a marked entry takes it itself.
    <li
      id={`${kind}-${item.id}`}
      className={marked ? `${styles.entry} ${styles.marked}` : styles.entry}
      aria-current={marked ? 'true' : undefined}
      tabIndex={marked && !onOpen ? -1 : undefined}
    >
      {marked && <span className="visually-hidden">{t('items.askedFor')} </span>}
      <span className={styles.entryHead}>
        {onOpen ? (
          <button
            type="button"
            className={styles.summary}
            aria-label={t('items.editLabel', { summary: item.summary })}
            onClick={onOpen}
          >
            {item.summary}
          </button>
        ) : (
          <span className={styles.summaryText}>{item.summary}</span>
        )}
        <span className={styles.stageControls}>
          <PdcaBall stage={item.stage} onMoveOn={onMoveOn} busy={busy} itemId={item.id} />
          {undo && <UndoButton summary={item.summary} undo={undo} />}
        </span>
      </span>
      <span className={styles.meta}>
        {!hideNames && <span>{item.responsible?.display_name ?? t('items.noResponsible')}</span>}
        {item.due_on === null ? (
          <span>{t('items.noDueDate')}</span>
        ) : item.overdue ? (
          <span className={styles.late}>
            {t('items.overdueSince', { date: format.date(item.due_on) })}
          </span>
        ) : (
          <span>{t('items.due', { date: format.date(item.due_on) })}</span>
        )}
        {isNew && (
          <span className={styles.new} title={t('items.newLabel')}>
            {t('items.new')}
          </span>
        )}
        {problem && <span>{t('items.fromProblem', { summary: problem.summary })}</span>}
        {item.metric && <span>{t('items.metric', { name: item.metric.name })}</span>}
      </span>
    </li>
  );
}
