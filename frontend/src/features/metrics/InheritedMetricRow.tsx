import { useState, type HTMLAttributes, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { metricLabel } from '../../api/metricLabel';
import type { Metric } from '../../api/metrics';
import type { Member } from '../../api/teams';
import { describeFailure } from '../../i18n/apiErrors';
import { Modal } from '../../components/Modal';
import { SourceIcon } from '../../components/SourceIcon';
import { GripIcon, UnlinkIcon } from '../../components/icons';
import { describeDirection } from './display';
import { HiddenSwitch, OwnerSelect } from './MetricForm';
import { useChangeMetric, useDeleteMetric } from './useMetrics';
import controls from '../../styles/controls.module.css';
import styles from './metrics.module.css';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';

/**
 * Another team's metric on this board's settings page (decision 11 of
 * add-inherited-metrics). Its definition, thresholds and values are its owning
 * team's, so this board sets only where it sits, who answers for it here and
 * whether it is hidden, and may stop inheriting it. Its group and position
 * change on the layout, through `arrange` and the handle, as any metric's do.
 */
export function InheritedMetricRow({
  teamId,
  metric,
  members,
  mayConfigure,
  arrange,
  rowProps,
  handleProps,
}: {
  teamId: string;
  metric: Metric;
  members: Member[];
  mayConfigure: boolean;
  arrange?: ReactNode;
  rowProps?: HTMLAttributes<HTMLLIElement>;
  handleProps?: HTMLAttributes<HTMLSpanElement>;
}) {
  const { t } = useTranslation();
  const changeMetric = useChangeMetric(teamId);
  const stop = useDeleteMetric(teamId);
  const [stopping, setStopping] = useState(false);
  const name = metricLabel(metric);
  const team = metric.team.name;

  const meta = [
    describeDirection(t, metric.direction),
    metric.unit,
    // Without the controls, the owner is read here instead.
    !mayConfigure && metric.owner ? t('metrics.owner', { name: metric.owner.display_name }) : null,
  ].filter(Boolean);
  const rowError = describeFailure(t, changeMetric.error);

  function openStop() {
    stop.reset();
    setStopping(true);
  }

  return (
    <li
      {...rowProps}
      className={`${teamStyles.item} ${styles.withSource} ${handleProps ? styles.withHandle : ''} ${rowProps?.className ?? ''}`}
    >
      <div className={styles.rowHead}>
        <span className={teamStyles.itemMain}>
          <span className={teamStyles.itemName}>
            {name}
            {metric.retired && (
              <span className={teamStyles.leaderMark}>{t('metrics.retired')}</span>
            )}
            {metric.hidden && (
              <span className={teamStyles.leaderMark}>{t('metrics.hiddenMark')}</span>
            )}
          </span>
          <span className={teamStyles.itemMeta}>{t('inherited.from', { team })}</span>
          <span className={teamStyles.itemMeta}>{meta.join(' · ')}</span>
          {mayConfigure && (
            <span className={teamStyles.itemMeta}>{t('inherited.settingsNote', { team })}</span>
          )}
        </span>
        {mayConfigure && (
          <span className={styles.rowCorner}>
            <HiddenSwitch
              id={`metric-${metric.id}-hidden`}
              name={name}
              checked={metric.hidden}
              disabled={changeMetric.isPending}
              onChange={(hidden) =>
                changeMetric.mutate({ metricId: metric.id, change: { hidden } })
              }
            />
          </span>
        )}
      </div>
      {mayConfigure && (
        <div className={styles.rowActions}>
          <span className={styles.actionsStart}>
            {/* One of this board's team answers for it here, whoever does on its own board. */}
            <OwnerSelect
              id={`metric-${metric.id}-owner`}
              value={metric.owner?.id ?? null}
              onChange={(owner) =>
                changeMetric.mutate({ metricId: metric.id, change: { owner_employee_id: owner } })
              }
              members={members}
              error={undefined}
            />
          </span>
          <span className={styles.actionsEnd}>
            <button
              type="button"
              className={`${controls.button} ${styles.steadyWidth}`}
              aria-haspopup="dialog"
              aria-label={t('inherited.stopLabel', { name })}
              onClick={openStop}
            >
              <UnlinkIcon />
              {t('inherited.stop')}
            </button>
            {arrange}
          </span>
        </div>
      )}
      {rowError && (
        <p role="alert" className={teamStyles.itemError}>
          {rowError}
        </p>
      )}
      {stopping && (
        <Modal labelledBy={`stop-inheriting-${metric.id}`} onClose={() => setStopping(false)}>
          <section className={styles.dialogBody}>
            <h2
              id={`stop-inheriting-${metric.id}`}
              className={`${meetingStyles.subheading} ${styles.dialogHeading}`}
            >
              {t('inherited.stopHeading', { name })}
            </h2>
            <p>{t('inherited.stopBody', { team })}</p>
            <span className={teamStyles.actions}>
              <button
                type="button"
                className={controls.default}
                disabled={stop.isPending}
                onClick={() => stop.mutate(metric.id, { onSuccess: () => setStopping(false) })}
              >
                {stop.isPending ? t('inherited.stopping') : t('inherited.stopConfirm')}
              </button>
              <button type="button" className={controls.button} onClick={() => setStopping(false)}>
                {t('inherited.cancel')}
              </button>
            </span>
            {stop.error && (
              <p role="alert" className={teamStyles.itemError}>
                {describeFailure(t, stop.error)}
              </p>
            )}
          </section>
        </Modal>
      )}
      {handleProps && (
        <span {...handleProps} className={styles.dragHandle} title={t('metrics.dragHandle')}>
          <GripIcon />
        </span>
      )}
      <SourceIcon metric={metric} />
    </li>
  );
}
