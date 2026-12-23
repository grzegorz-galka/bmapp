import { useState, type FormEvent, type HTMLAttributes, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { metricLabel } from '../../api/metricLabel';
import type { Metric } from '../../api/metrics';
import type { Member } from '../../api/teams';
import { describeFailure } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import { describeDirection, describeThreshold } from './display';
import { HiddenSwitch, MetricForm, type MetricDraft } from './MetricForm';
import { InheritedMetricRow } from './InheritedMetricRow';
import {
  DerivationReading,
  toDerivationDraft,
  toDerivationWrite,
  type DerivationDraft,
} from './DerivationEditor';
import {
  takesThreshold,
  ThresholdDialog,
  ThresholdHistory,
  type ThresholdSubject,
} from './thresholds';
import {
  useAddThreshold,
  useChangeMetric,
  useDeleteMetric,
  useDetachMetric,
  useThresholds,
} from './useMetrics';
import { Modal } from '../../components/Modal';
import { SourceIcon } from '../../components/SourceIcon';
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

type Panel = 'none' | 'edit' | 'threshold' | 'history' | 'detach';

type RowProps = {
  teamId: string;
  metric: Metric;
  members: Member[];
  mayConfigure: boolean;
  arrange?: ReactNode;
  rowProps?: HTMLAttributes<HTMLLIElement>;
  handleProps?: HTMLAttributes<HTMLSpanElement>;
};

/**
 * One metric on the settings page, with what may be done to it. `arrange`
 * holds the controls that move it in the board's layout, `rowProps` what
 * makes it a place to drop, and `handleProps` what makes its handle the one
 * place a drag starts; all come from the layout around it. Another team's
 * metric, inherited, has a row of its own: this board changes little of it.
 */
export function MetricRow(props: RowProps) {
  return props.metric.inherited ? <InheritedMetricRow {...props} /> : <OwnMetricRow {...props} />;
}

function OwnMetricRow({
  teamId,
  metric,
  members,
  mayConfigure,
  arrange,
  rowProps,
  handleProps,
}: RowProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const changeMetric = useChangeMetric(teamId);
  const deleteMetric = useDeleteMetric(teamId);
  const [panel, setPanel] = useState<Panel>('none');
  const detach = useDetachMetric(teamId);
  const [draft, setDraft] = useState<MetricDraft>(() => toDraft(metric));
  const [derivation, setDerivation] = useState<DerivationDraft>(() =>
    toDerivationDraft(metric.derivation, format),
  );
  // Among the board's metrics, a project's or product's is named after it.
  const name = metricLabel(metric);
  // A linked metric's unit, decimals, direction and thresholds are its type's:
  // the board names it, places it, derives it, retires it or detaches it.
  const linkedType = metric.metric_type;
  // A RAG metric has no threshold, and keeps its type: nothing to change, read or detach.
  const judged = takesThreshold(metric);
  // A project's or product's metric is never derived (derived-metrics), nor is a RAG one.
  const derivable = judged && !metric.project && !metric.product;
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
    detach.reset();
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
    const change = {
      name: draft.name,
      // What a linked metric takes from its type is never sent: the type changes it.
      ...(linkedType ? {} : { unit: draft.unit, decimals: draft.decimals }),
      ...placement,
      ...(unchanged ? {} : { derivation: derived }),
    };
    changeMetric.mutate({ metricId: metric.id, change }, { onSuccess: () => setPanel('none') });
  }

  const meta = [
    describeDirection(t, metric.direction),
    metric.unit,
    judged ? t('metrics.decimals', { count: metric.decimals }) : null,
    metric.owner ? t('metrics.owner', { name: metric.owner.display_name }) : null,
  ].filter(Boolean);
  const rowError =
    panel === 'edit' || panel === 'detach'
      ? undefined
      : describeFailure(t, changeMetric.error ?? deleteMetric.error);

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
          <span className={teamStyles.itemMeta}>{meta.join(' · ')}</span>
          {judged && (
            <span className={teamStyles.itemMeta}>
              {describeThreshold(t, format, metric, metric.threshold)}
              {metric.threshold &&
                ` · ${t('threshold.effectiveFrom', {
                  date: format.meetingDate(metric.threshold.effective_from),
                })}`}
            </span>
          )}
          {metric.derivation && (
            <DerivationReading
              derivation={metric.derivation}
              teamId={teamId}
              idPrefix={`metric-${metric.id}`}
            />
          )}
          {linkedType && (
            <span className={teamStyles.itemMeta}>
              {t('metrics.linkedTo', { name: linkedType.name })} ·{' '}
              {/* The note names a unit, direction and thresholds, which a RAG type has none of. */}
              {judged && `${t('metrics.linkedNote')} `}
              <Link to="/metric-types">{t('nav.metricTypes')}</Link>
            </span>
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
        </span>
        {/* Where the board shows it is the board's, for a linked metric too. */}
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
              aria-label={t('metrics.editLabel', { name })}
              onClick={() => open('edit')}
            >
              <EditIcon />
              {t('metrics.edit')}
            </button>
          )}
          {mayConfigure && !linkedType && judged && (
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
          {judged && (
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
          )}
          {mayConfigure && linkedType && judged && (
            <button
              type="button"
              className={controls.button}
              aria-haspopup="dialog"
              aria-label={t('metrics.detachLabel', { name })}
              onClick={() => open('detach')}
            >
              <UnlinkIcon />
              {t('metrics.detach')}
            </button>
          )}
        </span>
        {/* Ending, then arranging, always in this order against the right edge. */}
        {mayConfigure && (
          <span className={styles.actionsEnd}>
            {/* The board's switch cannot undo the retirement of an inactive
                project or product: reactivating it does. */}
            {retiredWith ? (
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
              aria-label={t('metrics.deleteLabel', { name })}
              onClick={() => deleteMetric.mutate(metric.id)}
            >
              <TrashIcon />
              {t('metrics.delete')}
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
            fromType={linkedType ? metric : undefined}
            // Neither a project's or product's metric nor a RAG one is derived.
            derivation={
              !derivable
                ? undefined
                : { teamId, metricId: metric.id, value: derivation, onChange: setDerivation }
            }
          />
        </div>
      )}
      {panel === 'detach' && linkedType && (
        <Modal labelledBy={`detach-metric-${metric.id}`} onClose={() => setPanel('none')}>
          <section className={styles.dialogBody}>
            <h2
              id={`detach-metric-${metric.id}`}
              className={`${meetingStyles.subheading} ${styles.dialogHeading}`}
            >
              {t('metrics.detachHeading', { name })}
            </h2>
            <p>{t('metrics.detachBody', { type: linkedType.name })}</p>
            <span className={teamStyles.actions}>
              <button
                type="button"
                className={controls.default}
                disabled={detach.isPending}
                onClick={() => detach.mutate(metric.id, { onSuccess: () => setPanel('none') })}
              >
                {detach.isPending ? t('metrics.detaching') : t('metrics.detach')}
              </button>
              <button type="button" className={controls.button} onClick={() => setPanel('none')}>
                {t('metrics.cancel')}
              </button>
            </span>
            {detach.error && (
              <p role="alert" className={teamStyles.itemError}>
                {describeFailure(t, detach.error)}
              </p>
            )}
          </section>
        </Modal>
      )}
      {panel === 'threshold' && !linkedType && judged && (
        <BoardThresholdDialog teamId={teamId} metric={metric} onClose={() => setPanel('none')} />
      )}
      {panel === 'history' && judged && <BoardThresholdHistory teamId={teamId} metric={metric} />}
      {/* Drawn centred at the top; last in the markup, so the name is read first.
          The keyboard path is the move controls, so the handle is for the pointer only. */}
      {handleProps && (
        <span {...handleProps} className={styles.dragHandle} title={t('metrics.dragHandle')}>
          <GripIcon />
        </span>
      )}
      <SourceIcon metric={metric} />
    </li>
  );
}

function toDraft(metric: Metric): MetricDraft {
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
