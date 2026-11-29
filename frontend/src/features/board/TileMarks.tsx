/**
 * A tile's status badge and its change indicators.
 *
 * Both say in words what their colour says: the badge names its status in its
 * accessible name, an indicator whether its change is better or worse.
 */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardMetric } from '../../api/metrics';
import { useFormat } from '../../i18n/format';
import { describeTarget, describeThreshold } from '../metrics/display';
import styles from './board.module.css';

/**
 * The badge in a tile's top-right corner: filled with the status colour, grey
 * with no number or no threshold, naming the target. The full threshold sits
 * in a toggletip: the browser opens it on hover and on focus (`interestfor`)
 * and on a press or a tap (`popoverTarget`, `show` so the click after a hover
 * leaves it open), and closes it on Escape, on a click elsewhere and when
 * another hint opens. Only `aria-expanded` is kept here, from its `toggle`.
 */
export function TileBadge({ entry }: { entry: BoardMetric }) {
  const { t } = useTranslation();
  const format = useFormat();
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const { metric, status, set_by_hand: byHand } = entry;
  const target = describeTarget(t, format, metric, entry.threshold);
  const statusWord = t(`status.${status}`);
  // React does not know `interestfor` yet and passes it through as written.
  const interestFor = { interestfor: tooltipId } as Record<string, string>;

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
        <span>{describeThreshold(t, format, metric, entry.threshold)}</span>
      </span>
    </span>
  );
}

/**
 * One change: an arrow up, down or level, or a dash with nothing to compare,
 * and the signed difference. Green for better, red for worse, neutral for a
 * band or no change.
 */
export function ChangeIndicator({
  change,
  improvement,
  since,
  metric,
}: {
  change: string | null;
  improvement: boolean | null;
  since: 'previous' | 'four';
  metric: Pick<BoardMetric['metric'], 'decimals' | 'unit'>;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const caption = t(since === 'previous' ? 'tile.sincePrevious' : 'tile.sinceFour');

  if (change === null) {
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

  const falling = change.startsWith('-');
  const level = Number(change) === 0;
  const magnitude = format.metricValue(
    falling ? change.slice(1) : change,
    metric.decimals,
    metric.unit,
  );
  const signed = level ? magnitude : `${falling ? '−' : '+'}${magnitude}`;
  const arrow = level ? '→' : falling ? '▼' : '▲';
  const verdict =
    improvement === null ? t('tile.neither') : t(improvement ? 'tile.better' : 'tile.worse');

  return (
    <span
      className={styles.indicator}
      role="img"
      aria-label={t(since === 'previous' ? 'tile.previousLabel' : 'tile.fourLabel', {
        change: signed,
        verdict,
      })}
      data-improvement={String(improvement)}
    >
      <span className={styles.indicatorArrow} aria-hidden="true">
        {arrow}
      </span>
      <span className={styles.indicatorValue}>{signed}</span>
      <span className={styles.indicatorCaption}>{caption}</span>
    </span>
  );
}
