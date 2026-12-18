/**
 * What an aggregate covers, in the derivation editor: every metric of one type
 * among the team's active projects or products, and for a colour kind the
 * colour it looks for (design decision 8 of add-aggregate-metrics). What it
 * would find is not previewed: the metric's row lists it once saved.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AGGREGATE_SCOPES,
  COLOURS,
  isColourKind,
  type AggregateScope,
  type Colour,
  type DerivationKind,
} from '../../api/metrics';
import { describeFieldFailure } from '../../i18n/apiErrors';
import { useMetricTypes } from '../metricTypes/useMetricTypes';
import { Choice } from './Choice';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';
import styles from './metrics.module.css';
import own from './CreateMetricDialog.module.css';

/** An aggregate as the editor holds it; an empty type is one still to be chosen. */
export interface AggregateDraft {
  scope: AggregateScope;
  metric_type_id: string;
  colour: Colour | null;
}

/**
 * Where the number comes from: chosen metrics, or all active projects or
 * products. A colour kind has no chosen metrics.
 */
export function ScopeChoice({
  idPrefix,
  kind,
  scope,
  onChange,
  error,
}: {
  idPrefix: string;
  kind: DerivationKind;
  /** Null for chosen metrics. */
  scope: AggregateScope | null;
  onChange: (scope: AggregateScope | null) => void;
  error: Error | null;
}) {
  const { t } = useTranslation();
  const message = describeFieldFailure(t, error, 'derivation.aggregate');
  return (
    <fieldset role="radiogroup" className={own.choices} aria-invalid={message !== undefined}>
      <legend className={teamStyles.label}>{t('aggregate.scopeLegend')}</legend>
      {[...(isColourKind(kind) ? [] : [null]), ...AGGREGATE_SCOPES].map((candidate) => (
        <Choice
          key={candidate ?? 'named'}
          id={`${idPrefix}-${candidate ?? 'named'}`}
          group={idPrefix}
          label={t(`aggregate.scope_${candidate ?? 'named'}`)}
          checked={scope === candidate}
          onChange={() => onChange(candidate)}
        />
      ))}
      {message && (
        <p role="alert" className={teamStyles.error}>
          {message}
        </p>
      )}
    </fieldset>
  );
}

/** The metric type an aggregate covers and, for a colour kind, its colour. */
export function AggregateFields({
  idPrefix,
  kind,
  value,
  onChange,
  error,
  stopped,
}: {
  idPrefix: string;
  kind: DerivationKind;
  value: AggregateDraft;
  onChange: (aggregate: AggregateDraft) => void;
  error: Error | null;
  stopped: boolean;
}) {
  const { t } = useTranslation();
  const catalogue = useMetricTypes();
  // The type the aggregate was opened with stays on offer once retired, also
  // after another was looked at: the API accepts it for as long as it is kept.
  const [openedWith] = useState(value.metric_type_id);
  const coloured = isColourKind(kind);
  const types = catalogue.data?.filter(
    (type) =>
      type.value_domain === (coloured ? 'rag' : 'number') &&
      (!type.retired || type.id === value.metric_type_id || type.id === openedWith),
  );
  // A chosen type the catalogue does not hold keeps an option of its own, or the
  // field would read as not chosen while the type is still what is sent.
  const unlisted =
    value.metric_type_id !== '' && !types?.some((type) => type.id === value.metric_type_id);
  const typeError =
    stopped && value.metric_type_id === ''
      ? t('aggregate.typeRequired')
      : describeFieldFailure(t, error, 'derivation.aggregate.metric_type_id');
  const colourError =
    stopped && value.colour === null
      ? t('aggregate.colourRequired')
      : describeFieldFailure(t, error, 'derivation.aggregate.colour');

  return (
    <>
      <div className={teamStyles.field}>
        <label className={teamStyles.label} htmlFor={`${idPrefix}-type`}>
          {t('metrics.typeLabel')}
        </label>
        <select
          id={`${idPrefix}-type`}
          className={meetingStyles.select}
          value={value.metric_type_id}
          aria-describedby={`${idPrefix}-hint`}
          aria-invalid={typeError !== undefined}
          onChange={(event) => onChange({ ...value, metric_type_id: event.target.value })}
        >
          <option value="">{t('aggregate.chooseType')}</option>
          {unlisted && (
            <option value={value.metric_type_id}>
              {types
                ? t('errors.metric_type.not_found')
                : catalogue.isError
                  ? t('createMetric.typesLoadFailed')
                  : t('createMetric.typesLoading')}
            </option>
          )}
          {types?.map((type) => (
            <option key={type.id} value={type.id}>
              {type.retired ? t('metrics.retiredOption', { name: type.name }) : type.name}
            </option>
          ))}
        </select>
        <p id={`${idPrefix}-hint`} className={styles.hint}>
          {types === undefined
            ? catalogue.isError
              ? t('createMetric.typesLoadFailed')
              : t('createMetric.typesLoading')
            : types.length === 0
              ? t('aggregate.noTypes')
              : t('aggregate.hint')}
        </p>
        {typeError && (
          <p role="alert" className={teamStyles.error}>
            {typeError}
          </p>
        )}
      </div>
      {coloured && (
        <div className={teamStyles.field}>
          <label className={teamStyles.label} htmlFor={`${idPrefix}-colour`}>
            {t('aggregate.colourLabel')}
          </label>
          <select
            id={`${idPrefix}-colour`}
            className={meetingStyles.select}
            value={value.colour ?? ''}
            aria-invalid={colourError !== undefined}
            onChange={(event) =>
              onChange({ ...value, colour: (event.target.value || null) as Colour | null })
            }
          >
            <option value="">{t('aggregate.chooseColour')}</option>
            {COLOURS.map((colour) => (
              <option key={colour} value={colour}>
                {t(`status.${colour}`)}
              </option>
            ))}
          </select>
          {colourError && (
            <p role="alert" className={teamStyles.error}>
              {colourError}
            </p>
          )}
        </div>
      )}
    </>
  );
}
