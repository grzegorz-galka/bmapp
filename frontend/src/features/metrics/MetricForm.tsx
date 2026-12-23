import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  COLOURS,
  DIRECTIONS,
  type ColourMeanings,
  type Direction,
  type MetricGroup,
  type OwnMetricCreate,
  type Threshold,
} from '../../api/metrics';
import type { MetricType } from '../../api/metricTypes';
import type { Member } from '../../api/teams';
import { describeFieldFailure, describeOtherFailure } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import controls from '../../styles/controls.module.css';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';
import styles from './metrics.module.css';
import { MeaningsFields, MeaningsList } from './ColourMeanings';
import { describeDirection, describeThreshold } from './display';
import {
  DerivationEditor,
  derivationFields,
  hasUnreadableWeight,
  isIncomplete,
  type DerivationDraft,
} from './DerivationEditor';

const DEFINITION_FIELDS = ['name', 'unit', 'decimals', 'direction'] as const;
const PLACEMENT_FIELDS = ['group_id', 'owner_employee_id'] as const;

/** What the form edits: a metric's own definition and placement. */
export type MetricDraft = Omit<OwnMetricCreate, 'direction'> & {
  /** Null for a RAG metric or type, whose form does not show it. */
  direction: Direction | null;
};

/** What a linked metric inherits, shown read-only in place of its fields. */
export type Inherited = Pick<MetricType, 'unit' | 'decimals' | 'direction'> & {
  threshold: Threshold | null;
};

/**
 * The properties of a metric, with the error the API reported against each:
 * the form that changes one. A new board's metric is created through
 * `CreateMetricDialog`, which reuses this module's fields.
 *
 * A metric has two halves: its definition (name, unit, decimals, direction)
 * and its placement on a board (group, owner). A board's metric edits both;
 * a metric type is defined in the catalogue without a placement, so the
 * placement half can be left out. The caller owns the request and decides
 * what to send.
 *
 * The group and hiding are not here: a metric moves between groups on the
 * settings page's layout, and each row has its own hiding switch.
 *
 * `derivation` adds the derivation editor. A source still without its metric,
 * or an aggregate without its type or colour, stops the submit before anything
 * is sent.
 *
 * `inherited` replaces the unit, decimals and direction fields with what a
 * linked metric takes from its type; `meanings` replaces them with what a RAG
 * type's colours mean. `afterName` is drawn between the name and those fields.
 */
export function MetricForm({
  idPrefix,
  draft,
  onChange,
  onSubmit,
  onCancel,
  members = [],
  error,
  submitLabel,
  pending,
  directionFixed = false,
  placement = true,
  derivation,
  inherited,
  meanings,
  afterName,
}: {
  idPrefix: string;
  draft: MetricDraft;
  onChange: (draft: MetricDraft) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel?: () => void;
  members?: Member[];
  error: Error | null;
  submitLabel: string;
  pending: boolean;
  directionFixed?: boolean;
  placement?: boolean;
  derivation?: {
    teamId: string;
    metricId?: string;
    value: DerivationDraft;
    onChange: (draft: DerivationDraft) => void;
  };
  inherited?: Inherited;
  meanings?: { value: ColourMeanings; onChange: (meanings: ColourMeanings) => void };
  afterName?: ReactNode;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const [stopped, setStopped] = useState(false);
  const fromType = inherited;
  const shown = [
    ...(fromType || meanings ? ['name'] : DEFINITION_FIELDS),
    ...(meanings ? COLOURS.map((colour) => `${colour}_meaning`) : []),
    ...(placement ? PLACEMENT_FIELDS : []),
    ...(derivation ? derivationFields(derivation.value) : []),
  ];
  const fieldError = (field: string) => describeFieldFailure(t, error, field);
  const otherError = describeOtherFailure(t, error, shown);
  const id = (field: string) => `${idPrefix}-${field}`;

  function text(field: 'name' | 'unit') {
    const message = fieldError(field);
    return (
      <div className={teamStyles.field}>
        <label className={teamStyles.label} htmlFor={id(field)}>
          {t(`metrics.${field}Label`)}
        </label>
        <input
          id={id(field)}
          className={teamStyles.input}
          value={draft[field]}
          onChange={(event) => onChange({ ...draft, [field]: event.target.value })}
          aria-invalid={message !== undefined}
        />
        {message && (
          <p role="alert" className={teamStyles.error}>
            {message}
          </p>
        )}
      </div>
    );
  }

  function whole(field: 'decimals', label: string) {
    const message = fieldError(field);
    return (
      <div className={`${teamStyles.field} ${styles.narrow}`}>
        <label className={teamStyles.label} htmlFor={id(field)}>
          {label}
        </label>
        <input
          id={id(field)}
          type="number"
          step={1}
          className={teamStyles.input}
          value={draft[field]}
          onChange={(event) => onChange({ ...draft, [field]: Number(event.target.value) })}
          aria-invalid={message !== undefined}
        />
        {message && (
          <p role="alert" className={teamStyles.error}>
            {message}
          </p>
        )}
      </div>
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const held =
      derivation !== undefined &&
      (isIncomplete(derivation.value) || hasUnreadableWeight(derivation.value, format));
    setStopped(held);
    if (held) {
      event.preventDefault();
      return;
    }
    onSubmit(event);
  }

  const directionError = fieldError('direction');
  const ownerError = fieldError('owner_employee_id');

  return (
    <form className={teamStyles.form} onSubmit={handleSubmit} noValidate>
      {text('name')}
      {afterName}
      {fromType && <InheritedDefinition id={id('inherited')} inherited={fromType} />}
      {meanings && <MeaningsFields idPrefix={idPrefix} {...meanings} fieldError={fieldError} />}
      {!fromType && !meanings && (
        <>
          {text('unit')}
          {whole('decimals', t('metrics.decimalsLabel'))}
          <div className={teamStyles.field}>
            <label className={teamStyles.label} htmlFor={id('direction')}>
              {t('metrics.directionLabel')}
            </label>
            <select
              id={id('direction')}
              className={meetingStyles.select}
              value={draft.direction ?? ''}
              disabled={directionFixed}
              aria-describedby={directionFixed ? id('direction-fixed') : undefined}
              onChange={(event) =>
                onChange({ ...draft, direction: event.target.value as Direction })
              }
            >
              {DIRECTIONS.map((direction) => (
                <option key={direction} value={direction}>
                  {t(`direction.${direction}`)}
                </option>
              ))}
            </select>
            {directionFixed && (
              <p id={id('direction-fixed')} className={styles.hint}>
                {t('metrics.directionFixed')}
              </p>
            )}
            {directionError && (
              <p role="alert" className={teamStyles.error}>
                {directionError}
              </p>
            )}
          </div>
        </>
      )}
      {placement && (
        <OwnerSelect
          id={id('owner')}
          value={draft.owner_employee_id}
          onChange={(owner) => onChange({ ...draft, owner_employee_id: owner })}
          members={members}
          error={ownerError}
        />
      )}
      {derivation && (
        <DerivationEditor
          idPrefix={idPrefix}
          teamId={derivation.teamId}
          metricId={derivation.metricId}
          value={derivation.value}
          onChange={(next) => {
            setStopped(false);
            derivation.onChange(next);
          }}
          error={error}
          stopped={stopped}
        />
      )}
      <span className={`${teamStyles.actions} ${teamStyles.submit}`}>
        <button type="submit" className={controls.default} disabled={pending}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className={controls.button} onClick={onCancel}>
            {t('metrics.cancel')}
          </button>
        )}
      </span>
      {otherError && (
        <p role="alert" className={teamStyles.itemError}>
          {otherError}
        </p>
      )}
    </form>
  );
}

/**
 * Whether the board leaves a metric's tile out. A hidden metric is still
 * active: it is recorded, counted and charted. In a dialog it carries a hint
 * saying so; on a metric's row, `name` names the metric in its accessible name.
 */
export function HiddenSwitch({
  id,
  checked,
  onChange,
  name,
  disabled = false,
}: {
  id: string;
  checked: boolean;
  onChange: (hidden: boolean) => void;
  name?: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const hint = name === undefined ? `${id}-hint` : undefined;
  return (
    <span className={name === undefined ? styles.switchField : undefined}>
      <label className={styles.check}>
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-label={name === undefined ? undefined : t('metrics.hiddenLabel', { name })}
          aria-describedby={hint}
          onChange={(event) => onChange(event.target.checked)}
        />
        {t('metrics.hidden')}
      </label>
      {hint && (
        <p id={hint} className={styles.hint}>
          {t('metrics.hiddenHint')}
        </p>
      )}
    </span>
  );
}

/** Who answers for a metric on a board: one of the team, or nobody. */
export function OwnerSelect({
  id,
  value,
  onChange,
  members,
  error,
}: {
  id: string;
  value: string | null;
  onChange: (owner: string | null) => void;
  members: Member[];
  error: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <div className={teamStyles.field}>
      <label className={teamStyles.label} htmlFor={id}>
        {t('metrics.ownerLabel')}
      </label>
      <select
        id={id}
        className={meetingStyles.select}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">{t('metrics.noOwner')}</option>
        {members.map((member) => (
          <option key={member.employee_id} value={member.employee_id}>
            {member.display_name}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className={teamStyles.error}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Which of the board's groups a metric arrives in, or none: then it is last among the ungrouped. */
export function GroupSelect({
  id,
  value,
  onChange,
  groups,
  error,
}: {
  id: string;
  value: string | null;
  onChange: (group: string | null) => void;
  groups: MetricGroup[];
  error: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <div className={teamStyles.field}>
      <label className={teamStyles.label} htmlFor={id}>
        {t('metrics.groupLabel')}
      </label>
      <select
        id={id}
        className={meetingStyles.select}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        aria-invalid={error !== undefined}
      >
        <option value="">{t('metrics.noGroupOption')}</option>
        {groups.map((group) => (
          <option key={group.id} value={group.id}>
            {group.name}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className={teamStyles.error}>
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * A linked metric's unit, decimals, direction and threshold, which only its type
 * changes. A RAG type has none of them: it is named as one, with what its
 * colours mean where `meanings` gives them.
 */
export function InheritedDefinition({
  id,
  inherited,
  meanings,
}: {
  id: string;
  inherited: Inherited;
  meanings?: ColourMeanings;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  if (inherited.direction === null) {
    return (
      <div id={id} className={styles.inheritedRag}>
        <p className={styles.hint}>{t('metrics.fromType', { definition: t('rag.kind') })}</p>
        {meanings && <MeaningsList type={meanings} />}
      </div>
    );
  }
  const definition = [
    describeDirection(t, inherited.direction),
    inherited.unit,
    t('metrics.decimals', { count: inherited.decimals }),
    describeThreshold(t, format, inherited, inherited.threshold),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <p id={id} className={styles.hint}>
      {t('metrics.fromType', { definition })}
    </p>
  );
}
