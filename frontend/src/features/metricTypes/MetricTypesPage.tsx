import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { MetricType } from '../../api/metricTypes';
import { describeFailure } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import { useIsAdmin } from '../auth/useCurrentUser';
import { describeThreshold } from '../metrics/display';
import { MetricForm, type MetricDraft } from '../metrics/MetricForm';
import { Modal } from '../../components/Modal';
import { ThresholdDialog, ThresholdHistory } from '../metrics/thresholds';
import {
  useAddMetricType,
  useAddMetricTypeThreshold,
  useChangeMetricType,
  useDeleteMetricType,
  useMetricTypes,
  useMetricTypeThresholds,
} from './useMetricTypes';
import controls from '../../styles/controls.module.css';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';
import metricStyles from '../metrics/metrics.module.css';

/**
 * The company-wide catalogue of metric types.
 *
 * Everyone signed in reads it; only an administrator is offered the controls,
 * as the API decides it. The definition and threshold editors are the ones the
 * metric settings use, without the placement half: a type has no place on any
 * board, only the metrics linked to it do.
 */
export function MetricTypesPage() {
  const { t } = useTranslation();
  const isAdmin = useIsAdmin();
  const catalogue = useMetricTypes();

  return (
    <main className={teamStyles.page}>
      <h1 className={teamStyles.heading}>{t('metricTypes.heading')}</h1>
      <p className={meetingStyles.section}>{t('metricTypes.intro')}</p>

      {isAdmin && <AddMetricType />}

      {catalogue.isPending ? (
        <p>{t('metricTypes.loading')}</p>
      ) : catalogue.isError ? (
        <p role="alert">{t('metricTypes.loadFailed')}</p>
      ) : catalogue.data.length === 0 ? (
        <p>{t('metricTypes.empty')}</p>
      ) : (
        <ul className={teamStyles.list} aria-label={t('metricTypes.listLabel')}>
          {catalogue.data.map((metricType) => (
            <MetricTypeRow key={metricType.id} metric={metricType} mayDefine={isAdmin} />
          ))}
        </ul>
      )}
    </main>
  );
}

const BLANK: MetricDraft = {
  name: '',
  unit: '',
  decimals: 0,
  direction: 'higher_is_better',
  group_id: null,
  owner_employee_id: null,
};

/**
 * "Add metric type" and the form it opens in a dialog, as "Create new
 * metric" does on a board's settings page, so the page itself stays the
 * catalogue.
 */
function AddMetricType() {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);

  return (
    <>
      <div className={metricStyles.addRow}>
        <button
          type="button"
          className={controls.default}
          aria-haspopup="dialog"
          onClick={() => setAdding(true)}
        >
          {t('metricTypes.add')}
        </button>
      </div>
      {adding && <AddMetricTypeDialog onClose={() => setAdding(false)} />}
    </>
  );
}

function AddMetricTypeDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const add = useAddMetricType();
  const [draft, setDraft] = useState<MetricDraft>(BLANK);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { name, unit, decimals, direction } = draft;
    // A rejection keeps the dialog open with what was typed.
    add.mutate({ name, unit, decimals, direction }, { onSuccess: onClose });
  }

  return (
    <Modal labelledBy="new-metric-type-heading" onClose={onClose}>
      <section className={metricStyles.dialogBody}>
        <h2
          id="new-metric-type-heading"
          className={`${meetingStyles.subheading} ${metricStyles.dialogHeading}`}
        >
          {t('metricTypes.add')}
        </h2>
        <MetricForm
          idPrefix="new-metric-type"
          draft={draft}
          onChange={setDraft}
          onSubmit={handleSubmit}
          onCancel={onClose}
          error={add.error}
          submitLabel={add.isPending ? t('metrics.adding') : t('metrics.add')}
          pending={add.isPending}
          placement={false}
        />
      </section>
    </Modal>
  );
}

type Panel = 'none' | 'edit' | 'threshold' | 'history';

function MetricTypeRow({ metric, mayDefine }: { metric: MetricType; mayDefine: boolean }) {
  const { t } = useTranslation();
  const format = useFormat();
  const change = useChangeMetricType();
  const remove = useDeleteMetricType();
  const [panel, setPanel] = useState<Panel>('none');
  const [draft, setDraft] = useState<MetricDraft>(() => toDraft(metric));
  const name = metric.name;

  function open(next: Panel) {
    change.reset();
    remove.reset();
    if (next === 'edit') setDraft(toDraft(metric));
    setPanel(panel === next ? 'none' : next);
  }

  function handleEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The direction is never sent: it cannot change, and the form cannot change it.
    const { name: newName, unit, decimals } = draft;
    change.mutate(
      { typeId: metric.id, change: { name: newName, unit, decimals } },
      { onSuccess: () => setPanel('none') },
    );
  }

  const meta = [
    t(`direction.${metric.direction}`),
    metric.unit,
    t('metrics.decimals', { count: metric.decimals }),
    t('metricTypes.linkedMetrics', { count: metric.linked_metrics }),
  ].filter(Boolean);
  const rowError = panel === 'edit' ? undefined : describeFailure(t, change.error ?? remove.error);

  return (
    <li className={teamStyles.item}>
      <span className={teamStyles.itemMain}>
        <span className={teamStyles.itemName}>
          {name}
          {metric.retired && <span className={teamStyles.leaderMark}>{t('metrics.retired')}</span>}
        </span>
        <span className={teamStyles.itemMeta}>{meta.join(' · ')}</span>
        <span className={teamStyles.itemMeta}>
          {describeThreshold(t, format, metric, metric.threshold)}
          {metric.threshold &&
            ` · ${t('threshold.effectiveFrom', {
              date: format.meetingDate(metric.threshold.effective_from),
            })}`}
        </span>
      </span>
      <span className={teamStyles.actions}>
        <button
          type="button"
          className={controls.button}
          aria-expanded={panel === 'history'}
          aria-label={t('metrics.historyLabel', { name })}
          onClick={() => open('history')}
        >
          {t('metrics.history')}
        </button>
        {mayDefine && (
          <>
            <button
              type="button"
              className={controls.button}
              aria-label={t('metrics.editLabel', { name })}
              onClick={() => open('edit')}
            >
              {t('metrics.edit')}
            </button>
            <button
              type="button"
              className={controls.button}
              aria-label={t('metrics.changeThresholdLabel', { name })}
              onClick={() => open('threshold')}
            >
              {t('metrics.changeThreshold')}
            </button>
            <button
              type="button"
              className={controls.button}
              disabled={change.isPending}
              aria-label={t(metric.retired ? 'metrics.bringBackLabel' : 'metrics.retireLabel', {
                name,
              })}
              onClick={() =>
                change.mutate({ typeId: metric.id, change: { retired: !metric.retired } })
              }
            >
              {metric.retired ? t('metrics.bringBack') : t('metrics.retire')}
            </button>
            <button
              type="button"
              className={controls.button}
              disabled={remove.isPending}
              aria-label={t('metrics.deleteLabel', { name })}
              onClick={() => remove.mutate(metric.id)}
            >
              {t('metrics.delete')}
            </button>
          </>
        )}
      </span>
      {rowError && (
        <p role="alert" className={teamStyles.itemError}>
          {rowError}
        </p>
      )}
      {panel === 'edit' && (
        <div className={meetingStyles.rowForm}>
          <MetricForm
            idPrefix={`metric-type-${metric.id}`}
            draft={draft}
            onChange={setDraft}
            onSubmit={handleEdit}
            onCancel={() => setPanel('none')}
            error={change.error}
            submitLabel={change.isPending ? t('metrics.saving') : t('metrics.save')}
            pending={change.isPending}
            directionFixed
            placement={false}
          />
        </div>
      )}
      {panel === 'threshold' && (
        <CatalogueThresholdDialog metric={metric} onClose={() => setPanel('none')} />
      )}
      {panel === 'history' && <CatalogueThresholdHistory metric={metric} />}
    </li>
  );
}

function toDraft(metric: MetricType): MetricDraft {
  return {
    ...BLANK,
    name: metric.name,
    unit: metric.unit,
    decimals: metric.decimals,
    direction: metric.direction,
  };
}

/** A threshold version recorded for the type, in force on every linked metric. */
function CatalogueThresholdDialog({
  metric,
  onClose,
}: {
  metric: MetricType;
  onClose: () => void;
}) {
  const add = useAddMetricTypeThreshold();
  return (
    <ThresholdDialog
      metric={metric}
      onSave={(threshold) => add.mutate({ typeId: metric.id, threshold }, { onSuccess: onClose })}
      onClose={onClose}
      pending={add.isPending}
      error={add.error}
    />
  );
}

function CatalogueThresholdHistory({ metric }: { metric: MetricType }) {
  const history = useMetricTypeThresholds(metric.id);
  return <ThresholdHistory metric={metric} history={history} />;
}
