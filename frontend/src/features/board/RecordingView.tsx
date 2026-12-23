import { useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  COLOURS,
  isColourKind,
  meaningOf,
  type BoardMetric,
  type Colour,
  type DerivedValue,
  type FallbackWrite,
  type MeetingBoard,
  type MetricValueWrite,
} from '../../api/metrics';
import { metricLabel } from '../../api/metricLabel';
import { describeFailure } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import { describeThreshold, describeValue, StatusBadge } from '../metrics/display';
import { notDerivedMessage, sameDecimal, withoutMetricMessage } from './derivationMessages';
import { groupMetrics } from './groupMetrics';
import { FallbackMark, ReadAtLine, useFallbackEntry } from './TileMarks';
import { useDerivation, useDeriveValue, useRecordValue } from './useBoard';
import controls from '../../styles/controls.module.css';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';
import styles from './board.module.css';

/**
 * - `edit`: inside the editing window, by someone on the team.
 * - `correct`: a frozen meeting, by an administrator; every save carries a reason.
 * - `readOnly`: everyone else, who sees the values and no fields.
 */
export type RecordingMode = 'edit' | 'correct' | 'readOnly';

/** Metric, value, status, comment and the row's state: what a full-width row spans. */
const COLUMNS = 5;

/**
 * Every active metric at one meeting, one table row each, with fields for its
 * number, comment and a colour set by hand, or for a RAG metric its status and
 * comment. A frozen meeting uses the same columns, so switching between
 * recording and reading moves nothing. Each row saves itself when a field loses
 * focus, as the team's previous tool did; there is no form-wide submit.
 */
export function RecordingView({
  teamId,
  board,
  mode,
  hideNames = false,
}: {
  teamId: string;
  board: MeetingBoard;
  mode: RecordingMode;
  /** Names hidden for screen sharing: missing metrics are listed without owners. */
  hideNames?: boolean;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const [reason, setReason] = useState('');
  const { recorded, total, missing } = board.completeness;

  return (
    <section aria-labelledby="recording-heading" className={styles.recording}>
      <h2 id="recording-heading" className={meetingStyles.subheading}>
        {t('recording.heading', { date: format.meetingDate(board.meeting.date) })}
      </h2>
      <p className={styles.completeness}>{t('recording.completeness', { recorded, total })}</p>
      {missing.length === 0 ? (
        <p className={styles.muted}>{t('recording.allRecorded')}</p>
      ) : (
        <p className={styles.muted}>
          {t('recording.missing')}:{' '}
          {missing
            .map((metric) =>
              metric.owner && !hideNames
                ? t('recording.missingOwner', {
                    name: metricLabel(metric),
                    owner: metric.owner.display_name,
                  })
                : metricLabel(metric),
            )
            .join(', ')}
        </p>
      )}
      {mode === 'readOnly' && !board.editable && <p>{t('recording.readOnly')}</p>}
      {mode === 'correct' && (
        <div className={`${teamStyles.field} ${styles.reason}`}>
          <label className={teamStyles.label} htmlFor="correction-reason">
            {t('recording.reasonLabel')}
          </label>
          <input
            id="correction-reason"
            className={teamStyles.input}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-describedby="correction-reason-hint"
          />
          <p id="correction-reason-hint" className={styles.muted}>
            {t('recording.reasonHint')}
          </p>
        </div>
      )}
      {/* Its own sideways scroll: a long metric line never widens the page. */}
      <div className={styles.recordScroll}>
        <table className={styles.recordTable}>
          <thead>
            <tr>
              <th scope="col">{t('recording.metricColumn')}</th>
              <th scope="col">{t('recording.value')}</th>
              <th scope="col">{t('recording.status')}</th>
              <th scope="col">{t('recording.comment')}</th>
              <th scope="col">
                <span className="visually-hidden">{t('recording.stateColumn')}</span>
              </th>
            </tr>
          </thead>
          {/* One body per group under the one header, so the columns line up
            across groups; a hidden metric still takes a value, so it is listed. */}
          {groupMetrics(board, { hidden: true }).map(({ key, group, entries }) => (
            <tbody key={key}>
              <tr className={styles.groupRow}>
                <th colSpan={COLUMNS} scope="rowgroup">
                  {group?.name ?? t('board.noGroup')}
                </th>
              </tr>
              {entries.map((entry) => (
                <RecordingRow
                  key={entry.metric.id}
                  teamId={teamId}
                  meetingId={board.meeting.id}
                  entry={entry}
                  mode={mode}
                  reason={reason}
                />
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}

/**
 * Each choice of the status list in its own colour, and the closed list in the
 * chosen one; the option's name and the badge beside it say it in words too.
 */
const COLOUR_CLASS: Record<Colour | '', string | undefined> = {
  '': styles.statusAutomatic,
  green: styles.statusGreen,
  amber: styles.statusAmber,
  red: styles.statusRed,
};

/** The colours to choose from, after an empty choice named for what it means on the row. */
function ColourSelect({
  id,
  label,
  empty,
  value,
  describedBy,
  onChange,
  onBlur,
}: {
  id: string;
  label: string;
  empty: string;
  value: Colour | '';
  describedBy?: string;
  onChange: (colour: Colour | '') => void;
  onBlur: () => void;
}) {
  const { t } = useTranslation();
  return (
    <select
      id={id}
      aria-label={label}
      aria-describedby={describedBy}
      className={`${teamStyles.input} ${styles.statusSelect} ${COLOUR_CLASS[value] ?? ''}`}
      value={value}
      onChange={(event) => onChange(event.target.value as Colour | '')}
      onBlur={onBlur}
    >
      {(['', ...COLOURS] as const).map((option) => (
        <option key={option || 'empty'} value={option} className={COLOUR_CLASS[option]}>
          {option ? t(`status.${option}`) : empty}
        </option>
      ))}
    </select>
  );
}

/**
 * - `notDerived`: "Derive" was refused, and the field was left as it was.
 * - `commentNeeded`: red or amber was left without a comment, and not sent.
 */
type RowState =
  'idle' | 'saving' | 'saved' | 'notANumber' | 'commentNeeded' | 'failed' | 'notDerived';

type Format = ReturnType<typeof useFormat>;

/** The numbers a derived value was worked out from, or how many statuses have the colour. */
function derivedNote(t: TFunction, format: Format, derived: DerivedValue): string {
  if (derived.kind === 'delta') {
    const [source] = derived.sources;
    return t('recording.derivedNote_delta', {
      value: format.exactDecimal(source?.value ?? derived.value),
      date: source ? format.meetingDate(source.date) : '',
      previous: source?.previous ? format.exactDecimal(source.previous.value) : '',
      previousDate: source?.previous ? format.meetingDate(source.previous.date) : '',
    });
  }
  if (derived.kind === 'colour_count' || derived.kind === 'colour_percentage') {
    const colour = derived.aggregate?.colour;
    return t('aggregate.noteColour', {
      colour: colour ? t(`status.${colour}`) : '',
      n: derived.sources.filter((source) => source.rag === colour).length,
      total: derived.sources.length,
    });
  }
  // A weighted mean names each number with the weight it was given.
  const weighted = derived.kind === 'weighted_mean';
  return t(`recording.derivedNote_${derived.kind}`, {
    n: derived.sources.length,
    values: derived.sources
      .map((source) => {
        const value = source.value === null ? '' : format.exactDecimal(source.value);
        return weighted && source.weight != null
          ? t('recording.weightedValue', { value, weight: format.exactDecimal(source.weight) })
          : value;
      })
      .join(' · '),
  });
}

/** Whether the board shows two numbers alike, at the metric's decimals. */
function shownAlike(format: Format, decimals: number, a: string, b: string): boolean {
  // Rounded by the board's own formatter and read back, so that the two never
  // round differently and "-0" is 0. Decimal strings throughout, never a float.
  const shown = (value: string) =>
    format.parseDecimal(format.metricValue(value, decimals, '')) ?? value;
  return sameDecimal(shown(a), shown(b));
}

/**
 * What "Derive" last gave on a row: the lines that explain it, the number, and
 * the inherited sources it read in the week before, sent with it when saved.
 */
interface DerivedNote {
  lines: string[];
  value: string;
  fallback: FallbackWrite[];
}

/** The same fallbacks, in any order. */
function sameFallback(a: FallbackWrite[], b: FallbackWrite[]): boolean {
  const key = ({ metric_id, meeting_id }: FallbackWrite) => `${metric_id}/${meeting_id}`;
  const keys = new Set(a.map(key));
  return a.length === b.length && b.every((each) => keys.has(key(each)));
}

function RecordingRow({
  teamId,
  meetingId,
  entry,
  mode,
  reason,
}: {
  teamId: string;
  meetingId: string;
  entry: BoardMetric;
  mode: RecordingMode;
  reason: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const record = useRecordValue(teamId, meetingId);
  const derive = useDeriveValue(teamId, meetingId);
  const { metric } = entry;
  const rag = metric.value_domain === 'rag';
  const [note, setNote] = useState<DerivedNote | null>(null);
  const aggregate = metric.derivation?.aggregate ?? null;
  // Asked only where a difference could still be put right by recording again.
  const now = useDerivation(
    teamId,
    meetingId,
    metric.id,
    mode === 'edit' && !metric.inherited && aggregate !== null && entry.value !== null,
  );
  // Seeded once: what the member is typing is never overwritten by a refetch.
  const [value, setValue] = useState(() => format.editableDecimal(entry.value));
  const [comment, setComment] = useState(entry.comment ?? '');
  // A RAG metric's value, or the colour set by hand over a number.
  const [colour, setColour] = useState<Colour | ''>((rag ? entry.rag : entry.manual_status) ?? '');
  const [state, setState] = useState<RowState>('idle');
  const lacksComment = rag && (colour === 'amber' || colour === 'red') && !comment.trim();
  const id = (field: string) => `value-${metric.id}-${field}`;
  const fallbackEntry = useFallbackEntry();
  const stored = entry.fallback.map(({ metric: source, meeting_id }) => ({
    metric_id: source.id,
    meeting_id,
  }));

  /**
   * The fallbacks that go with a number: those of the answer it was derived
   * as, else those stored with it while it stays the recorded number, so that
   * saving a comment keeps them. A number typed over either sends none.
   */
  function fallbackOf(number: string | null): FallbackWrite[] {
    if (number === null) return [];
    if (note && sameDecimal(number, note.value)) return note.fallback;
    return entry.value !== null && sameDecimal(number, entry.value) ? stored : [];
  }

  /**
   * `text` is the field's content, passed when it was just set and not yet
   * rendered; `derived` the fallbacks of an answer not yet in the note.
   */
  function save(text: string = value, derived?: FallbackWrite[]) {
    // The API refuses it, and the member is most likely on the way to the comment.
    if (lacksComment) {
      setState('commentNeeded');
      return;
    }
    const number = text.trim() === '' ? null : format.parseDecimal(text);
    if (number === null && text.trim() !== '') {
      setState('notANumber');
      return;
    }
    const fallback = derived ?? fallbackOf(number);
    const write: MetricValueWrite = {
      value: number,
      manual_status: rag ? null : colour || null,
      ...(rag ? { rag: colour || null } : {}),
      comment: comment.trim() || null,
      ...(mode === 'correct' ? { reason } : {}),
      // Left out, the server clears any stored: as for a typed number.
      ...(fallback.length > 0 ? { fallback } : {}),
    };
    const unchanged =
      write.value === entry.value &&
      write.manual_status === entry.manual_status &&
      (write.rag ?? null) === entry.rag &&
      write.comment === entry.comment &&
      sameFallback(fallback, stored);
    if (unchanged) {
      if (state === 'commentNeeded') setState('idle');
      return;
    }
    // An earlier save may finish while a later choice waits for its comment:
    // "Saved" beside a red that was not sent would be wrong.
    const settle = (next: RowState) =>
      setState((current) => (current === 'commentNeeded' ? current : next));
    setState('saving');
    record.mutate(
      { metricId: metric.id, write },
      { onSuccess: () => settle('saved'), onError: () => settle('failed') },
    );
  }

  /**
   * Fill the field with the derived number and save it as if typed: a number
   * derived but never saved would be the worst outcome. A refusal leaves the
   * field as it was.
   */
  function handleDerive() {
    derive.mutate(metric.id, {
      onSuccess: (derived) => {
        const text = format.editableDecimal(derived.value);
        setValue(text);
        const gap = withoutMetricMessage(t, derived.aggregate, metric.team_id);
        const used = derivedNote(t, format, derived);
        // Named before the number is saved, as the saved value will name them.
        const behind = derived.sources.filter((source) => source.fallback);
        const fallback = behind.map(({ metric: source, meeting_id }) => ({
          metric_id: source.id,
          meeting_id,
        }));
        const fallbackLines =
          behind.length === 0
            ? []
            : [
                t(behind.length === 1 ? 'inherited.fallbackNote' : 'inherited.fallbackNoteSeveral'),
                ...behind.map((source) => fallbackEntry(source)),
              ];
        setNote({
          lines: [used, ...(gap ? [gap] : []), ...fallbackLines],
          value: derived.value,
          fallback,
        });
        setState('idle');
        save(text, fallback);
      },
      onError: () => {
        setNote(null);
        setState('notDerived');
      },
    });
  }

  const label = metricLabel(metric);
  const thresholdText = describeThreshold(t, format, metric, entry.threshold);
  const previous = t('recording.previous', {
    value: describeValue(t, format, metric, { value: entry.previous, rag: entry.previous_rag }),
  });
  // The column captions, shown before each cell when a narrow screen stacks the row.
  const captions = {
    metric: t('recording.metricColumn'),
    value: t('recording.value'),
    status: t('recording.status'),
    comment: t('recording.comment'),
    state: t('recording.stateColumn'),
  };
  const metricCell = (
    <th scope="row" data-label={captions.metric} className={styles.metricCell}>
      <span className={teamStyles.itemMain}>
        <span className={teamStyles.itemName}>{label}</span>
        {metric.unit && (
          <span className={teamStyles.itemMeta}>{t('recording.unit', { unit: metric.unit })}</span>
        )}
        <span className={`${teamStyles.itemMeta} ${styles.metricMeta}`}>
          {thresholdText} · {previous}
        </span>
      </span>
    </th>
  );

  if (metric.inherited) {
    // Recorded on its owning team's board: read here, whatever the mode.
    const noData = entry.value === null && entry.rag === null;
    return (
      <tr>
        <th scope="row" data-label={captions.metric} className={styles.metricCell}>
          <span className={teamStyles.itemMain}>
            <span className={teamStyles.itemName}>{label}</span>
            {metric.unit && (
              <span className={teamStyles.itemMeta}>
                {t('recording.unit', { unit: metric.unit })}
              </span>
            )}
            <span className={`${teamStyles.itemMeta} ${styles.metricMeta}`}>
              {t('inherited.recordedBy', { team: metric.team.name })}
            </span>
          </span>
        </th>
        <td data-label={captions.value} className={styles.readValue}>
          {noData ? t('inherited.noData') : describeValue(t, format, metric, entry)}
          {!noData && entry.read_at && (
            <ReadAtLine team={metric.team.name} date={entry.read_at.date} />
          )}
        </td>
        <td data-label={captions.status}>
          <StatusBadge status={noData ? 'no_data' : entry.status} setByHand={entry.set_by_hand} />
        </td>
        <td data-label={captions.comment} className={styles.rowComment}>
          {entry.comment}
        </td>
        <td data-label={captions.state} />
      </tr>
    );
  }

  if (mode === 'readOnly') {
    return (
      <tr>
        {metricCell}
        <td data-label={captions.value} className={styles.readValue}>
          {describeValue(t, format, metric, entry)}
          <FallbackMark fallback={entry.fallback} />
        </td>
        <td data-label={captions.status}>
          <StatusBadge status={entry.status} setByHand={entry.set_by_hand} />
        </td>
        <td data-label={captions.comment} className={styles.rowComment}>
          {entry.comment}
        </td>
        <td data-label={captions.state} />
      </tr>
    );
  }

  const alike = (a: string, b: string) => shownAlike(format, metric.decimals, a, b);
  /*
   * What the sources give now, when that is not what is recorded. A refusal says
   * nothing, also one that follows an answer: the query then still holds the old
   * data, hence `isSuccess`. Nor is there anything to add while the note gives
   * the same number, as between "Derive" and the board reading back what it saved.
   */
  const stale =
    aggregate &&
    entry.value !== null &&
    now.isSuccess &&
    !alike(entry.value, now.data.value) &&
    !(note && alike(note.value, now.data.value))
      ? t(isColourKind(now.data.kind) ? 'aggregate.staleStatuses' : 'aggregate.staleNumbers', {
          value: format.metricValue(now.data.value, metric.decimals, metric.unit),
        })
      : null;
  // Once the sources give something else, what "Derive" said of them is out of date.
  const currentNote = stale ? null : note;

  const message =
    state === 'notANumber'
      ? t('recording.notANumber', { example: format.metricValue('95.3', 1, '') })
      : state === 'failed'
        ? describeFailure(t, record.error)
        : state === 'notDerived' && !stale
          ? notDerivedMessage(t, entry, derive.error)
          : state === 'commentNeeded' && lacksComment
            ? t('rag.commentNeeded', { status: t(`status.${colour}`) })
            : undefined;
  const meaning = rag && colour ? meaningOf(metric.metric_type, colour) : null;

  // The row's message, on a line of its own as wide as the table, so a refusal
  // naming several sources does not stretch any one column (D4).
  const hasMessage = Boolean(currentNote) || Boolean(stale) || Boolean(meaning) || Boolean(message);
  const describedBy = hasMessage ? id('message') : undefined;

  return (
    <>
      <tr className={hasMessage ? styles.rowWithMessage : undefined}>
        {metricCell}
        <td data-label={captions.value}>
          <div className={styles.valueField}>
            {rag ? (
              <ColourSelect
                id={id('rag')}
                label={t('rag.valueLabel', { name: label })}
                empty={t('rag.noStatus')}
                value={colour}
                describedBy={describedBy}
                onChange={setColour}
                onBlur={() => save()}
              />
            ) : (
              <input
                id={id('number')}
                aria-label={t('recording.valueLabel', { name: label })}
                aria-describedby={describedBy}
                inputMode="decimal"
                size={10}
                className={`${teamStyles.input} ${styles.valueInput}`}
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  // Typed over, the number is no longer the one the note names.
                  setNote(null);
                }}
                onBlur={() => save()}
                aria-invalid={state === 'notANumber'}
              />
            )}
            {metric.derivation && (
              <button
                type="button"
                className={`${controls.button} ${styles.deriveButton}`}
                aria-label={t('recording.deriveLabel', { name: label })}
                disabled={derive.isPending}
                onClick={handleDerive}
              >
                {derive.isPending ? t('recording.deriving') : t('recording.derive')}
              </button>
            )}
          </div>
          {/* What "Derive" just said names them already. */}
          {!currentNote && <FallbackMark fallback={entry.fallback} />}
        </td>
        <td data-label={captions.status}>
          <div className={styles.statusField}>
            {!rag && (
              <ColourSelect
                id={id('status')}
                label={t('recording.statusLabel', { name: label })}
                empty={t('recording.automatic')}
                value={colour}
                onChange={setColour}
                onBlur={() => save()}
              />
            )}
            <StatusBadge status={entry.status} setByHand={entry.set_by_hand} />
          </div>
        </td>
        <td data-label={captions.comment} className={styles.commentCell}>
          <input
            id={id('comment')}
            aria-label={t('recording.commentLabel', { name: label })}
            className={teamStyles.input}
            aria-describedby={rag ? describedBy : undefined}
            aria-invalid={rag ? state === 'commentNeeded' && lacksComment : undefined}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            onBlur={() => save()}
          />
        </td>
        <td data-label={captions.state} className={styles.rowState}>
          <span aria-live="polite">
            {state === 'saving' && t('recording.saving')}
            {state === 'saved' && t('recording.saved')}
          </span>
        </td>
      </tr>
      {hasMessage && (
        <tr className={styles.messageRow}>
          <td id={id('message')} colSpan={COLUMNS}>
            {currentNote?.lines.map((line) => (
              <p key={line} className={styles.messageNote}>
                {line}
              </p>
            ))}
            {stale && <p className={styles.messageNote}>{stale}</p>}
            {meaning && colour && (
              <p className={styles.messageNote}>
                {t('rag.meaning', { status: t(`status.${colour}`), meaning })}
              </p>
            )}
            {message && (
              <p role="alert" className={teamStyles.itemError}>
                {message}
              </p>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
