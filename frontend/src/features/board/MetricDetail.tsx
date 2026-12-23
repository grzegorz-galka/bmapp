import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { metricLabel } from '../../api/metricLabel';
import {
  COLOURS,
  type DerivedValue,
  type MetricDefinition,
  type Status,
  type TrendPoint,
} from '../../api/metrics';
import { describeFailure } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import { describeThreshold, describeValue, StatusBadge, ThresholdList } from '../metrics/display';
import { useThresholds, useTrend } from '../metrics/useMetrics';
import { Modal } from '../../components/Modal';
import { notDerivedMessage, sameDecimal, withoutMetricMessage } from './derivationMessages';
import { plotted, RAG_LEVEL, StatusDot } from './Sparkline';
import { FallbackMark } from './TileMarks';
import { useDerivation } from './useBoard';
import controls from '../../styles/controls.module.css';
import styles from './board.module.css';

/** What was recorded: a number, or a RAG status. */
type Recorded = Pick<TrendPoint, 'value' | 'rag'>;

/**
 * One meeting as the chart plots it: the number, or the level of a RAG status,
 * each boundary in force then, and the target value in force then, where that
 * version has one.
 */
export interface TrendRow {
  date: string;
  value: number | null;
  status: Status;
  target: number | null;
  greenLo: number | null;
  greenHi: number | null;
  amberLo: number | null;
  amberHi: number | null;
}

const plot = (value: string | null | undefined) =>
  value === null || value === undefined ? null : Number(value);

/**
 * The chart's rows. Each carries the boundaries in force on its own date, so a
 * new version shows as a step at the first meeting it applies to.
 */
export function trendRows(points: TrendPoint[]): TrendRow[] {
  return points.map((point) => ({
    date: point.date,
    value: plotted(point),
    status: point.status,
    target: plot(point.threshold?.target_value),
    greenLo: plot(point.threshold?.green_lo),
    greenHi: plot(point.threshold?.green_hi),
    amberLo: plot(point.threshold?.amber_lo),
    amberHi: plot(point.threshold?.amber_hi),
  }));
}

const BOUND_LINES = [
  ['greenLo', 'var(--status-green)', undefined],
  ['greenHi', 'var(--status-green)', undefined],
  ['amberLo', 'var(--status-amber)', '4 3'],
  ['amberHi', 'var(--status-amber)', '4 3'],
] as const;

/**
 * A metric's trend over every meeting of its team, the threshold drawn as a
 * stepped line and the target value as one of its own, and beneath it the
 * recent values, the threshold history and the corrections. Shown over the
 * board, so the board's Hide names holds here too: who recorded a threshold or
 * corrected a value is left out. A derived metric also has its sources for
 * the meeting the board shows, worked out again when asked for. A RAG metric
 * has no threshold, so nothing about one.
 */
export function MetricDetail({
  teamId,
  metric,
  onClose,
  hideNames = false,
  meeting,
  recorded = null,
}: {
  teamId: string;
  metric: MetricDefinition;
  onClose: () => void;
  hideNames?: boolean;
  /** The meeting the board shows; the sources section is about it alone. */
  meeting?: { id: string; date: string };
  /** The number recorded for the metric at that meeting, if any. */
  recorded?: string | null;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const trend = useTrend(teamId, metric.id);
  const close = useRef<HTMLButtonElement>(null);
  const headingId = `detail-${metric.id}-heading`;

  useEffect(() => close.current?.focus(), []);

  const rag = metric.value_domain === 'rag';
  const show = (entry: Recorded) => describeValue(t, format, metric, entry);

  return (
    // A modal in the top layer: above the sticky header, whatever the scroll.
    <Modal labelledBy={headingId} onClose={onClose} wide>
      <section className={styles.detail}>
        <header className={styles.detailHeader}>
          <span className={styles.detailTitle}>
            <h2 id={headingId} className={styles.detailHeading}>
              {metricLabel(metric)}
            </h2>
            {metric.inherited && (
              <span className={styles.muted}>
                {t('inherited.from', { team: metric.team.name })}
              </span>
            )}
          </span>
          <button ref={close} type="button" className={controls.button} onClick={onClose}>
            {t('detail.close')}
          </button>
        </header>

        {/* Deriving is its owning team's: this board only reads the number. */}
        {metric.derivation && meeting && !metric.inherited && (
          <SourcesSection teamId={teamId} metric={metric} meeting={meeting} recorded={recorded} />
        )}

        {trend.isPending ? (
          <p>{t('detail.loading')}</p>
        ) : trend.isError ? (
          <p role="alert">{describeFailure(t, trend.error) ?? t('detail.loadFailed')}</p>
        ) : (
          <>
            <TrendChart
              name={metricLabel(metric)}
              rows={trendRows(trend.data.points)}
              dateLabel={format.meetingDate}
              rag={rag}
            />
            <table className="visually-hidden">
              <caption>{t(rag ? 'rag.chartData' : 'detail.chartData')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('detail.meeting')}</th>
                  <th scope="col">{t('detail.value')}</th>
                  <th scope="col">{t('detail.status')}</th>
                  {!rag && <th scope="col">{t('detail.thresholdColumn')}</th>}
                </tr>
              </thead>
              <tbody>
                {trend.data.points.map((point) => (
                  <tr key={point.meeting_id}>
                    <th scope="row">{format.meetingDate(point.date)}</th>
                    <td>{show(point)}</td>
                    <td>{t(`status.${point.status}`)}</td>
                    {!rag && <td>{describeThreshold(t, format, metric, point.threshold)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>

            <h3 id={`${headingId}-values`} className={styles.detailSubheading}>
              {t('detail.valuesHeading')}
            </h3>
            <ValuesGrid
              labelledBy={`${headingId}-values`}
              points={trend.data.points}
              show={show}
              owningTeam={metric.inherited ? metric.team.name : null}
            />

            <h3 className={styles.detailSubheading}>{t('detail.correctionsHeading')}</h3>
            {trend.data.corrections.length === 0 ? (
              <p>{t('detail.noCorrections')}</p>
            ) : (
              <ul className={styles.plainList}>
                {trend.data.corrections.map((correction) => {
                  const meeting = trend.data.points.find(
                    (point) => point.meeting_id === correction.meeting_id,
                  );
                  return (
                    <li key={correction.id}>
                      <strong>{meeting ? format.meetingDate(meeting.date) : ''}</strong>{' '}
                      {t('detail.correction', {
                        old: show({ value: correction.old_value, rag: correction.old_rag }),
                        new: show({ value: correction.new_value, rag: correction.new_rag }),
                      })}
                      <span className={styles.muted}>
                        {correction.reason} ·{' '}
                        {hideNames
                          ? format.dateTime(correction.corrected_at)
                          : t('detail.recordedBy', {
                              name: correction.corrected_by_display_name,
                              date: format.dateTime(correction.corrected_at),
                            })}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {!rag && <ThresholdHistory teamId={teamId} metric={metric} hideNames={hideNames} />}
      </section>
    </Modal>
  );
}

/** The versions of the metric's threshold, its type's when it is linked to one. */
function ThresholdHistory({
  teamId,
  metric,
  hideNames,
}: {
  teamId: string;
  metric: MetricDefinition;
  hideNames: boolean;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const thresholds = useThresholds(teamId, metric.id);
  return (
    <>
      <h3 className={styles.detailSubheading}>{t('detail.thresholdsHeading')}</h3>
      {thresholds.isPending ? (
        <p>{t('detail.loading')}</p>
      ) : thresholds.isError ? (
        <p role="alert">{t('detail.loadFailed')}</p>
      ) : thresholds.data.length === 0 ? (
        <p>{t('detail.noThresholds')}</p>
      ) : (
        <ThresholdList
          metric={metric}
          versions={thresholds.data}
          format={format}
          hideNames={hideNames}
        />
      )}
    </>
  );
}

/**
 * Where a derived value comes from, collapsed until opened. Opening it derives
 * the number again - nothing is recorded - so it shows the sources as they are
 * now, and says so when they no longer give the number recorded. An aggregate's
 * are what is active today: which ones were active then is not recorded.
 */
function SourcesSection({
  teamId,
  metric,
  meeting,
  recorded,
}: {
  teamId: string;
  metric: MetricDefinition;
  meeting: { id: string; date: string };
  recorded: string | null;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  // Once opened, the answer is kept: closing and reopening asks nothing again.
  const [opened, setOpened] = useState(false);
  const scope = metric.derivation?.aggregate?.scope;
  const derivation = useDerivation(teamId, meeting.id, metric.id, opened);

  return (
    <details
      className={styles.detailSources}
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary className={styles.detailSourcesSummary}>{t('detail.sourcesHeading')}</summary>
      <p className={styles.muted}>
        {t(scope ? `aggregate.detailIntro_${scope}` : 'detail.sourcesIntro', {
          date: format.meetingDate(meeting.date),
        })}
      </p>
      {!opened ? null : derivation.isPending ? (
        <p>{t('detail.sourcesLoading')}</p>
      ) : derivation.isError ? (
        <p role="alert">{notDerivedMessage(t, { metric }, derivation.error)}</p>
      ) : (
        <SourcesTable metric={metric} derived={derivation.data} recorded={recorded} />
      )}
    </details>
  );
}

function SourcesTable({
  metric,
  derived,
  recorded,
}: {
  metric: MetricDefinition;
  derived: DerivedValue;
  recorded: string | null;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const weighted = derived.sources.some((source) => source.weight !== null);
  const delta = derived.kind === 'delta';
  const { aggregate } = derived;
  const rag = aggregate?.metric_type.value_domain === 'rag';
  const gap = withoutMetricMessage(t, aggregate, metric.team_id);
  // Every place the number has, never rounded to the metric's decimals: a
  // difference in the sixth place is still a difference.
  const exact = (value: string) =>
    metric.unit ? `${format.exactDecimal(value)}\u00a0${metric.unit}` : format.exactDecimal(value);

  return (
    <>
      <div className={styles.gridScroll}>
        <table
          className={styles.valuesGrid}
          aria-label={t('detail.sourcesLabel', { name: metric.name })}
        >
          <thead>
            <tr>
              <th scope="col">{t('detail.sourceTeam')}</th>
              <th scope="col">{t('detail.sourceMetric')}</th>
              <th scope="col">{t('detail.sourceMeeting')}</th>
              <th scope="col">{t(rag ? 'aggregate.sourceStatus' : 'detail.sourceNumber')}</th>
              {weighted && <th scope="col">{t('detail.sourceWeight')}</th>}
              {delta && <th scope="col">{t('detail.sourcePrevious')}</th>}
            </tr>
          </thead>
          <tbody>
            {derived.sources.map((source) => (
              <tr key={`${source.team.id}/${source.metric.id}`}>
                <td>{source.team.name}</td>
                <th scope="row">{aggregate ? metricLabel(source.metric) : source.metric.name}</th>
                <td className={styles.gridDate}>{format.meetingDate(source.date)}</td>
                {rag ? (
                  <td>{source.rag && <StatusBadge status={source.rag} />}</td>
                ) : (
                  <td className={styles.gridNumber}>
                    {source.value === null ? '' : format.exactDecimal(source.value)}
                  </td>
                )}
                {weighted && (
                  <td className={styles.gridNumber}>
                    {source.weight === null ? '' : format.exactDecimal(source.weight)}
                  </td>
                )}
                {delta && (
                  <td className={styles.gridNumber}>
                    {source.previous
                      ? t('detail.sourcePreviousValue', {
                          value: format.exactDecimal(source.previous.value),
                          date: format.meetingDate(source.previous.date),
                        })
                      : ''}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {gap && <p className={styles.muted}>{gap}</p>}
      <p className={styles.detailDerived}>
        {t('detail.derivedValue', { value: exact(derived.value) })}
      </p>
      {recorded !== null && !sameDecimal(recorded, derived.value) && (
        <p className={styles.detailSourcesChanged}>
          {t(aggregate ? `aggregate.detailChanged_${aggregate.scope}` : 'detail.sourcesChanged', {
            recorded: exact(recorded),
            derived: exact(derived.value),
          })}
        </p>
      )}
    </>
  );
}

/** The trend. A RAG metric's axis has its three levels, named in words. */
function TrendChart({
  name,
  rows,
  dateLabel,
  rag,
}: {
  name: string;
  rows: TrendRow[];
  dateLabel: (date: string) => string;
  rag: boolean;
}) {
  const { t } = useTranslation();
  const levelName = (level: number) => {
    const colour = COLOURS.find((candidate) => RAG_LEVEL[candidate] === level);
    return colour ? t(`status.${colour}`) : '';
  };
  const present = new Set(
    BOUND_LINES.filter(([key]) => rows.some((row) => row[key] !== null)).map(([key]) => key),
  );
  return (
    <div role="img" aria-label={t('detail.chartLabel', { name })} className={styles.chart}>
      <LineChart
        responsive
        style={{ width: '100%', height: 240 }}
        data={rows}
        margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
      >
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={dateLabel}
          stroke="var(--ink-3)"
          tick={{ fill: 'var(--ink-2)', fontSize: 11 }}
        />
        <YAxis
          // Half a level of room at each end, so a point never sits on the edge.
          {...(rag
            ? {
                domain: [0.5, 3.5],
                ticks: Object.values(RAG_LEVEL),
                interval: 0,
                tickFormatter: levelName,
              }
            : { domain: ['auto', 'auto'] })}
          stroke="var(--ink-3)"
          tick={{ fill: 'var(--ink-2)', fontSize: 11 }}
          width={rag ? 72 : 48}
        />
        <Tooltip
          {...(rag && {
            formatter: (level: unknown) => [levelName(Number(level)), t('detail.status')],
          })}
          labelFormatter={(label) => dateLabel(String(label))}
          contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line-control)' }}
        />
        {BOUND_LINES.filter(([key]) => present.has(key)).map(([key, colour, dash]) => (
          <Line
            key={key}
            type="stepAfter"
            dataKey={key}
            stroke={colour}
            strokeDasharray={dash}
            strokeWidth={1.5}
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
        ))}
        {rows.some((row) => row.target !== null) && (
          <Line
            type="stepAfter"
            dataKey="target"
            stroke="var(--accent)"
            strokeDasharray="8 4"
            strokeWidth={1.5}
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
        )}
        <Line
          type={rag ? 'stepAfter' : 'linear'}
          dataKey="value"
          stroke="var(--ink-2)"
          strokeWidth={2}
          // As on the tile: a meeting without a RAG status is a gap.
          connectNulls={!rag}
          dot={StatusDot}
          isAnimationActive={false}
        />
      </LineChart>
    </div>
  );
}

/**
 * Every meeting with something recorded, newest first, as a grid. The date is
 * the meeting's ISO date as the API sends it, the same in both languages, so
 * it sorts and compares at a glance; the number follows the active language.
 *
 * An inherited metric's lists every meeting of the board, recorded or not,
 * each with the owning team's meeting of that week its number comes from.
 */
function ValuesGrid({
  labelledBy,
  points,
  show,
  owningTeam,
}: {
  labelledBy: string;
  points: TrendPoint[];
  show: (entry: Recorded) => string;
  /** The owning team of an inherited metric, null for the board's own. */
  owningTeam: string | null;
}) {
  const { t } = useTranslation();
  const inherited = owningTeam !== null;
  const recorded = points
    .filter(
      (point) =>
        inherited ||
        point.value !== null ||
        point.rag ||
        point.manual_status !== null ||
        point.comment,
    )
    .reverse();
  if (recorded.length === 0) return <p>{t('detail.noValues')}</p>;
  return (
    <div className={styles.gridScroll}>
      <table className={styles.valuesGrid} aria-labelledby={labelledBy}>
        <thead>
          <tr>
            <th scope="col">{t('detail.date')}</th>
            {inherited && <th scope="col">{t('inherited.readAtColumn', { team: owningTeam })}</th>}
            <th scope="col">{t('detail.value')}</th>
            <th scope="col">{t('detail.status')}</th>
            <th scope="col">{t('detail.commentColumn')}</th>
          </tr>
        </thead>
        <tbody>
          {recorded.map((point) => (
            <tr key={point.meeting_id}>
              <th scope="row" className={styles.gridDate}>
                {point.date}
              </th>
              {inherited && <td className={styles.gridDate}>{point.read_at?.date}</td>}
              <td className={styles.gridNumber}>
                {show(point)}
                <FallbackMark fallback={point.fallback} />
              </td>
              <td>
                <StatusBadge status={point.status} setByHand={point.set_by_hand} />
              </td>
              <td>{point.comment}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
