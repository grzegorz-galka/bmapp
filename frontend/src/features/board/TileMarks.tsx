/**
 * A tile's status badge and its change indicators.
 *
 * Both say in words what their colour says: the badge names its status in its
 * accessible name, an indicator whether its change is better or worse.
 */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { metricLabel } from '../../api/metricLabel';
import { meaningOf, type BoardMetric, type Colour, type Fallback } from '../../api/metrics';
import { useFormat } from '../../i18n/format';
import { describeTarget, describeThreshold } from '../metrics/display';
import controls from '../../styles/controls.module.css';
import styles from './board.module.css';

/**
 * The badge in a tile's top-right corner: filled with the status colour, grey
 * with no number or no threshold, naming the target. The full threshold sits
 * in a toggletip: the browser opens it on hover and on focus (`interestfor`)
 * and on a press or a tap (`popoverTarget`, `show` so the click after a hover
 * leaves it open), and closes it on Escape, on a click elsewhere and when
 * another hint opens. Only `aria-expanded` is kept here, from its `toggle`.
 *
 * A RAG metric's says what its colour means instead. A type that does not say
 * leaves nothing to open, so the badge is then plain text.
 */
export function TileBadge({ entry }: { entry: BoardMetric }) {
  const { t } = useTranslation();
  const format = useFormat();
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const { metric, status, set_by_hand: byHand } = entry;
  const target = describeTarget(t, format, metric, entry.threshold);
  const statusWord = t(`status.${status}`);
  const rag = metric.value_domain === 'rag';
  const definition = rag
    ? meaningOf(metric.metric_type, entry.rag)
    : describeThreshold(t, format, metric, entry.threshold);
  // React does not know `interestfor` yet and passes it through as written.
  const interestFor = { interestfor: tooltipId } as Record<string, string>;

  if (definition === null) {
    return (
      <span className={styles.badgeWrap}>
        <span className={styles.badge} data-status={status}>
          <span aria-hidden="true">{target}</span>
          <span className="visually-hidden">
            {t('tile.badgeLabel', { status: statusWord, target })}
          </span>
        </span>
      </span>
    );
  }

  return (
    <span className={styles.badgeWrap}>
      {byHand && (
        <span className={styles.byHandMark} aria-hidden="true">
          ✎
        </span>
      )}
      <button
        type="button"
        className={styles.badge}
        data-status={status}
        aria-label={t(byHand ? 'tile.badgeLabelByHand' : 'tile.badgeLabel', {
          status: statusWord,
          target,
        })}
        aria-expanded={open}
        {...interestFor}
        popoverTarget={tooltipId}
        popoverTargetAction="show"
      >
        {target}
      </button>
      <span
        id={tooltipId}
        popover="hint"
        role="tooltip"
        className={styles.tooltip}
        onToggle={(event) => setOpen(event.newState === 'open')}
      >
        <span className={styles.tooltipStatus}>
          {statusWord}
          {byHand && ` · ${t('status.setByHand')}`}
        </span>{' '}
        <span>{definition}</span>
      </span>
    </span>
  );
}

interface IndicatorProps {
  /** True for better, false for worse, null for neither. */
  improvement: boolean | null;
  since: 'previous' | 'four';
}

/**
 * One change: an arrow up, down or level, or a dash with nothing to compare,
 * and the signed difference. Green for better, red for worse, neutral for a
 * band or no change.
 */
export function ChangeIndicator({
  change,
  metric,
  ...shared
}: IndicatorProps & {
  change: string | null;
  metric: Pick<BoardMetric['metric'], 'decimals' | 'unit'>;
}) {
  const format = useFormat();
  if (change === null) return <NothingToCompare since={shared.since} />;

  const falling = change.startsWith('-');
  const level = Number(change) === 0;
  const magnitude = format.metricValue(
    falling ? change.slice(1) : change,
    metric.decimals,
    metric.unit,
  );
  return (
    <Indicator
      {...shared}
      arrow={level ? '→' : falling ? '▼' : '▲'}
      text={level ? magnitude : `${falling ? '−' : '+'}${magnitude}`}
    />
  );
}

/**
 * The same for a RAG status: the arrow points up for better, and what the
 * status was stands in place of a difference.
 */
export function RagChangeIndicator({
  current,
  earlier,
  ...shared
}: IndicatorProps & { current: Colour | null; earlier: Colour | null }) {
  const { t } = useTranslation();
  if (current === null || earlier === null) return <NothingToCompare since={shared.since} />;

  const { improvement } = shared;
  return (
    <Indicator
      {...shared}
      arrow={improvement === null ? '→' : improvement ? '▲' : '▼'}
      text={t('rag.was', { status: t(`status.${earlier}`) })}
    />
  );
}

function useCaption(since: IndicatorProps['since']): string {
  const { t } = useTranslation();
  return t(since === 'previous' ? 'tile.sincePrevious' : 'tile.sinceFour');
}

function NothingToCompare({ since }: { since: IndicatorProps['since'] }) {
  const { t } = useTranslation();
  const caption = useCaption(since);
  return (
    <span
      className={styles.indicator}
      role="img"
      aria-label={t(since === 'previous' ? 'tile.previousNone' : 'tile.fourNone')}
      data-improvement="null"
    >
      <span className={styles.indicatorValue}>–</span>
      <span className={styles.indicatorCaption}>{caption}</span>
    </span>
  );
}

function Indicator({
  improvement,
  since,
  arrow,
  text,
}: IndicatorProps & { arrow: string; text: string }) {
  const { t } = useTranslation();
  const caption = useCaption(since);
  const verdict =
    improvement === null ? t('tile.neither') : t(improvement ? 'tile.better' : 'tile.worse');

  return (
    <span
      className={styles.indicator}
      role="img"
      aria-label={t(since === 'previous' ? 'tile.previousLabel' : 'tile.fourLabel', {
        change: text,
        verdict,
      })}
      data-improvement={String(improvement)}
    >
      <span className={styles.indicatorArrow} aria-hidden="true">
        {arrow}
      </span>
      <span className={styles.indicatorValue}>{text}</span>
      <span className={styles.indicatorCaption}>{caption}</span>
    </span>
  );
}

/** One fallback in words: "PRJ-042 · RAG Status of CKI-P, from Tue, 6 Oct 2026". */
export function useFallbackEntry(): (
  fallback: Pick<Fallback, 'metric' | 'team' | 'date'>,
) => string {
  const { t } = useTranslation();
  const format = useFormat();
  return (fallback) =>
    t('inherited.fallbackEntry', {
      metric: metricLabel(fallback.metric),
      team: fallback.team.name,
      date: format.meetingDate(fallback.date),
    });
}

/**
 * The warning that a saved number read inherited sources in the week before:
 * a sentence, never colour alone, naming each in its accessible name and
 * listing them in a toggletip opened as the badge's is. Nothing without any.
 */
export function FallbackMark({ fallback }: { fallback: Fallback[] }) {
  const { t } = useTranslation();
  const entry = useFallbackEntry();
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  if (fallback.length === 0) return null;

  const title = t(
    fallback.length === 1 ? 'inherited.fallbackTitle' : 'inherited.fallbackTitleSeveral',
  );
  const entries = fallback.map(entry);
  const interestFor = { interestfor: tooltipId } as Record<string, string>;

  return (
    <span className={styles.fallbackMark}>
      <button
        type="button"
        className={controls.link}
        aria-label={t('inherited.fallbackLabel', { name: entries.join('; ') })}
        aria-expanded={open}
        {...interestFor}
        popoverTarget={tooltipId}
        popoverTargetAction="show"
      >
        <span aria-hidden="true">⚠ </span>
        {title}
      </button>
      <span
        id={tooltipId}
        popover="hint"
        role="tooltip"
        className={styles.tooltip}
        onToggle={(event) => setOpen(event.newState === 'open')}
      >
        <span className={styles.tooltipStatus}>{title}</span>
        <ul className={styles.fallbackList}>
          {entries.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </span>
    </span>
  );
}

/**
 * The owning team's meeting an inherited value comes from: the date in sight,
 * the team as well to assistive technology.
 */
export function ReadAtLine({ team, date }: { team: string; date: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  const shown = format.meetingDate(date);
  return (
    <span className={styles.readAt}>
      <span aria-hidden="true">{t('inherited.readAt', { date: shown })}</span>
      <span className="visually-hidden">{t('inherited.readAtLabel', { team, date: shown })}</span>
    </span>
  );
}
