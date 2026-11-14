import { useState, type FormEvent, type HTMLAttributes, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { metricLabel } from '../../api/metricLabel';
import type { Metric, MetricCreate } from '../../api/metrics';
import type { Member } from '../../api/teams';
import { describeFailure } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import { describeThreshold, GlobalMark } from './display';
import { HiddenSwitch, MetricForm } from './MetricForm';
import {
  DerivationReading,
  toDerivationDraft,
  toDerivationWrite,
  type DerivationDraft,
} from './DerivationEditor';
import { ThresholdDialog, ThresholdHistory } from './thresholds';
import { useAddThreshold, useChangeMetric, useDeleteMetric, useThresholds } from './useMetrics';
import {
  ArchiveIcon,
  EditIcon,
  GaugeIcon,
  GripIcon,
  HistoryIcon,
  RestoreIcon,
  TrashIcon,
  UnlinkIcon,
} from '../../components/icons';
import controls from '../../styles/controls.module.css';
import styles from './metrics.module.css';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';

type Panel = 'none' | 'edit' | 'threshold' | 'history';

/** What a threshold's dialog and history need of a metric. */
type ThresholdSubject = Pick<Metric, 'id' | 'name' | 'unit' | 'decimals' | 'direction'>;

/**
 * One metric on the settings page, with what may be done to it. `arrange`
 * holds the controls that move it in the board's layout, `rowProps` what
 * makes it a place to drop, and `handleProps` what makes its handle the one
 * place a drag starts; all come from the layout around it.
 */
export function MetricRow({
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
  const format = useFormat();
  const changeMetric = useChangeMetric(teamId);
  const deleteMetric = useDeleteMetric(teamId);
  const [panel, setPanel] = useState<Panel>('none');
  const [draft, setDraft] = useState<MetricCreate>(() => toDraft(metric));
  const [derivation, setDerivation] = useState<DerivationDraft>(() =>
    toDerivationDraft(metric.derivation, format),
  );
  // Among the board's metrics, a project's or product's is named after it.
  const name = metricLabel(metric);
  // A global metric's definition and thresholds are the catalogue's: the
  // board places it, retires it here or removes it, and nothing else.
  const global = metric.scope === 'global';
  // A project's or product's metric is never derived (derived-metrics).
  const derivable = !global && !metric.project && !metric.product;
  // Retired because its project or product is inactive: the placement's own
  // switch is not what retired it, so it is not offered.
  const retiredWith =
    metric.project?.active === false
      ? 'project'
      : metric.product?.active === false
        ? 'product'
        : null;

  function open(next: Panel) {
    changeMetric.reset();
    deleteMetric.reset();
    if (next === 'edit') {
      setDraft(toDraft(metric));
      setDerivation(toDerivationDraft(metric.derivation, format));
    }
    setPanel(panel === next ? 'none' : next);
  }

  function handleEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The direction is never sent: it cannot change, and the form cannot change it.
    // The group changes on the layout, by dragging or the move controls.
    const placement = { owner_employee_id: draft.owner_employee_id };
    // The derivation is sent only when it changed: left out, it is left alone.
    const derived = toDerivationWrite(derivation, format);
    const unchanged =
      JSON.stringify(derived) ===
      JSON.stringify(toDerivationWrite(toDerivationDraft(metric.derivation, format), format));
    const change = global
      ? placement
      : {
          name: draft.name,
          unit: draft.unit,
          decimals: draft.decimals,
          ...placement,
          ...(unchanged ? {} : { derivation: derived }),
        };
    changeMetric.mutate({ metricId: metric.id, change }, { onSuccess: () => setPanel('none') });
  }

  const meta = [
    t(`direction.${metric.direction}`),
    metric.unit,
    t('metrics.decimals', { count: metric.decimals }),
    metric.owner ? t('metrics.owner', { name: metric.owner.display_name }) : null,
  ].filter(Boolean);
  const rowError =
    panel === 'edit' ? undefined : describeFailure(t, changeMetric.error ?? deleteMetric.error);

  return (
    <li
      {...rowProps}
      className={`${teamStyles.item} ${handleProps ? styles.withHandle : ''} ${rowProps?.className ?? ''}`}
    >
      <div className={styles.rowHead}>
        <span className={teamStyles.itemMain}>
          <span className={teamStyles.itemName}>
            {name}
            {global && (
              <>
                {' '}
                <GlobalMark />
              </>
            )}
            {metric.retired && (
              <span className={teamStyles.leaderMark}>{t('metrics.retired')}</span>
            )}
            {metric.hidden && (
              <span className={teamStyles.leaderMark}>{t('metrics.hiddenMark')}</span>
            )}
          </span>
          <span className={teamStyles.itemMeta}>{meta.join(' · ')}</span>
          <span className={teamStyles.itemMeta}>
            {describeThreshold(t, format, metric, metric.threshold)}
            {metric.threshold &&
              ` · ${t('threshold.effectiveFrom', {
                date: format.meetingDate(metric.threshold.effective_from),
              })}`}
          </span>
          {metric.derivation && (
            <DerivationReading
              derivation={metric.derivation}
              teamId={teamId}
              idPrefix={`metric-${metric.id}`}
            />
          )}
          {metric.retired_in_catalogue && (
            <span className={teamStyles.itemMeta}>{t('metrics.retiredInCatalogue')}</span>
          )}
          {retiredWith && (
            <span className={teamStyles.itemMeta}>
              {t(
                retiredWith === 'project'
                  ? 'metrics.retiredWithProject'
                  : 'metrics.retiredWithProduct',
              )}
            </span>
          )}
          {global && (
            <span className={teamStyles.itemMeta}>
              {t('metrics.globalNote')} <Link to="/global-metrics">{t('nav.globalMetrics')}</Link>
            </span>
          )}
        </span>
        {/* Where the board shows it is the board's, for a global metric too. */}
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
      <div className={styles.rowActions}>
        {/* Changing, then viewing, always in this order from the left. */}
        <span className={styles.actionsStart}>
          {mayConfigure && (
            <button
              type="button"
              className={controls.button}
              aria-label={t(global ? 'metrics.editPlacementLabel' : 'metrics.editLabel', { name })}
              onClick={() => open('edit')}
            >
              <EditIcon />
              {global ? t('metrics.editPlacement') : t('metrics.edit')}
            </button>
          )}
          {mayConfigure && !global && (
            <button
              type="button"
              className={controls.button}
              aria-label={t('metrics.changeThresholdLabel', { name })}
              onClick={() => open('threshold')}
            >
              <GaugeIcon />
              {t('metrics.changeThreshold')}
            </button>
          )}
          <button
            type="button"
            className={controls.button}
            aria-expanded={panel === 'history'}
            aria-label={t('metrics.historyLabel', { name })}
            onClick={() => open('history')}
          >
            <HistoryIcon />
            {t('metrics.history')}
          </button>
        </span>
        {/* Ending, then arranging, always in this order against the right edge. */}
        {mayConfigure && (
          <span className={styles.actionsEnd}>
            {/* The board's switch cannot undo the catalogue's retirement, nor
                that of an inactive project or product: reactivating it does. */}
            {metric.retired_in_catalogue || retiredWith ? (
              <span className={styles.steadyWidth} />
            ) : (
              <button
                type="button"
                className={`${controls.button} ${styles.steadyWidth}`}
                disabled={changeMetric.isPending}
                aria-label={t(metric.retired ? 'metrics.bringBackLabel' : 'metrics.retireLabel', {
                  name,
                })}
                onClick={() =>
                  changeMetric.mutate({ metricId: metric.id, change: { retired: !metric.retired } })
                }
              >
                {metric.retired ? <RestoreIcon /> : <ArchiveIcon />}
                {metric.retired ? t('metrics.bringBack') : t('metrics.retire')}
              </button>
            )}
            <button
              type="button"
              className={`${controls.button} ${styles.steadyWidth}`}
              disabled={deleteMetric.isPending}
              aria-label={t(global ? 'metrics.removeLabel' : 'metrics.deleteLabel', { name })}
              onClick={() => deleteMetric.mutate(metric.id)}
            >
              {global ? <UnlinkIcon /> : <TrashIcon />}
              {global ? t('metrics.remove') : t('metrics.delete')}
            </button>
            {arrange}
          </span>
        )}
      </div>
      {rowError && (
        <p role="alert" className={teamStyles.itemError}>
          {rowError}
        </p>
      )}
      {panel === 'edit' && (
        <div className={meetingStyles.rowForm}>
          <MetricForm
            idPrefix={`metric-${metric.id}`}
            draft={draft}
            onChange={setDraft}
            onSubmit={handleEdit}
            onCancel={() => setPanel('none')}
            members={members}
            error={changeMetric.error}
            submitLabel={changeMetric.isPending ? t('metrics.saving') : t('metrics.save')}
            pending={changeMetric.isPending}
            directionFixed
            definition={!global}
            // A global metric is never derived: its definition is the catalogue's.
            // Nor is a project's or product's metric.
            derivation={
              !derivable
                ? undefined
                : { teamId, metricId: metric.id, value: derivation, onChange: setDerivation }
            }
          />
        </div>
      )}
      {panel === 'threshold' && !global && (
        <BoardThresholdDialog teamId={teamId} metric={metric} onClose={() => setPanel('none')} />
      )}
      {panel === 'history' && <BoardThresholdHistory teamId={teamId} metric={metric} />}
      {/* Drawn centred at the top; last in the markup, so the name is read first.
          The keyboard path is the move controls, so the handle is for the pointer only. */}
      {handleProps && (
        <span {...handleProps} className={styles.dragHandle} title={t('metrics.dragHandle')}>
          <GripIcon />
        </span>
      )}
    </li>
  );
}

function toDraft(metric: Metric): MetricCreate {
  return {
    name: metric.name,
    unit: metric.unit,
    decimals: metric.decimals,
    direction: metric.direction,
    group_id: metric.group?.id ?? null,
    owner_employee_id: metric.owner?.id ?? null,
  };
}

/** A threshold version recorded on this board. */
export function BoardThresholdDialog({
  teamId,
  metric,
  onClose,
}: {
  teamId: string;
  metric: ThresholdSubject;
  onClose: () => void;
}) {
  const addThreshold = useAddThreshold(teamId);
  return (
    <ThresholdDialog
      metric={metric}
      onSave={(threshold) =>
        addThreshold.mutate({ metricId: metric.id, threshold }, { onSuccess: onClose })
      }
      onClose={onClose}
      pending={addThreshold.isPending}
      error={addThreshold.error}
    />
  );
}

/** Every version of a metric's threshold, as the board reads it. */
export function BoardThresholdHistory({
  teamId,
  metric,
}: {
  teamId: string;
  metric: ThresholdSubject;
}) {
  const history = useThresholds(teamId, metric.id);
  return <ThresholdHistory metric={metric} history={history} />;
}
