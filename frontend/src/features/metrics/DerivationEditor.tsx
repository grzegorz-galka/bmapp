/**
 * A board's own metric worked out from other metrics recorded in the same
 * week: the editor in the create dialog and the change form, and how a
 * derivation reads on the metric's row.
 */
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  DERIVATION_KINDS,
  type Derivation,
  type DerivationKind,
  type DerivationWrite,
  type MetricParent,
} from '../../api/metrics';
import { metricLabel } from '../../api/metricLabel';
import { describeFieldFailure } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  PlusIcon,
  TrashIcon,
} from '../../components/icons';
import { useTeams } from '../teams/useTeams';
import { useMetrics } from './useMetrics';
import controls from '../../styles/controls.module.css';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';
import styles from './metrics.module.css';

/**
 * One source as the editor holds it. `weight` is the field's text as typed, in
 * the active language's format, and is there only on a weighted mean's source.
 */
export interface DerivationSourceDraft {
  team_id: string;
  metric_id: string;
  weight?: string;
}

/** What the editor holds: no kind for a metric that is typed in. */
export interface DerivationDraft {
  kind: DerivationKind | null;
  sources: DerivationSourceDraft[];
}

/** Reading and writing a weight in the active language: `useFormat()` provides both. */
export interface DecimalText {
  parseDecimal: (text: string) => string | null;
  editableDecimal: (value: string | null) => string;
}

export const NO_DERIVATION: DerivationDraft = { kind: null, sources: [] };

/** The weight a weighted mean's new source starts at: every source counts alike. */
const FIRST_WEIGHT = '1';

export function toDerivationDraft(
  derivation: Derivation | null,
  numbers: DecimalText,
): DerivationDraft {
  if (!derivation) return NO_DERIVATION;
  const weighted = derivation.kind === 'weighted_mean';
  return {
    kind: derivation.kind,
    sources: derivation.sources.map((source) => ({
      team_id: source.team.id,
      metric_id: source.metric.id,
      ...(weighted ? { weight: numbers.editableDecimal(source.weight ?? FIRST_WEIGHT) } : {}),
    })),
  };
}

/**
 * The request's form of a draft: null for none. A weight goes as the canonical
 * decimal, and only on a weighted mean; one that cannot be read is held back
 * by `hasUnreadableWeight` before this is sent.
 */
export function toDerivationWrite(
  draft: DerivationDraft,
  numbers: DecimalText,
): DerivationWrite | null {
  if (draft.kind === null) return null;
  const weighted = draft.kind === 'weighted_mean';
  return {
    kind: draft.kind,
    sources: draft.sources.map(({ team_id, metric_id, weight = '' }) => ({
      team_id,
      metric_id,
      ...(weighted ? { weight: numbers.parseDecimal(weight) ?? weight } : {}),
    })),
  };
}

/** A source still waiting for its metric to be chosen; it cannot be sent. */
export function isIncomplete(draft: DerivationDraft): boolean {
  return draft.kind !== null && draft.sources.some((source) => source.metric_id === '');
}

/**
 * A weighted mean's weight that is not a number at all. A number of 0 or less
 * is sent, and the API says why it is refused.
 */
export function hasUnreadableWeight(draft: DerivationDraft, numbers: DecimalText): boolean {
  return (
    draft.kind === 'weighted_mean' &&
    draft.sources.some((source) => numbers.parseDecimal(source.weight ?? '') === null)
  );
}

/** The fields the API reports a derivation's errors against. */
export function derivationFields(draft: DerivationDraft): string[] {
  return [
    'derivation',
    'derivation.kind',
    'derivation.sources',
    ...draft.sources.flatMap((_, index) => [
      `derivation.sources[${index}]`,
      `derivation.sources[${index}].weight`,
    ]),
  ];
}

/**
 * A source by its metric's label, the project or product first, followed by
 * its team's name when that is another team.
 */
export function sourceName(
  t: TFunction,
  source: { team: { id: string; name: string }; metric: MetricParent & { name: string } },
  ownTeamId: string,
): string {
  const label = metricLabel(source.metric);
  return source.team.id === ownTeamId
    ? label
    : t('metrics.sourceOfTeam', { metric: label, team: source.team.name });
}

/**
 * A delta takes one source; anything past it is dropped. A weighted mean gives
 * every source without a weight the first one, and any other kind drops them.
 */
function withKind(draft: DerivationDraft, kind: DerivationKind | null): DerivationDraft {
  const kept = kind === 'delta' ? draft.sources.slice(0, 1) : draft.sources;
  const sources = kept.map(({ weight, ...source }) =>
    kind === 'weighted_mean' ? { ...source, weight: weight ?? FIRST_WEIGHT } : source,
  );
  return { kind, sources };
}

function moved<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/**
 * The kind, then the ordered sources, each a team and then a metric of that
 * team's board. `metricId` is the metric being changed, never offered as its
 * own source; `stopped` says a save was held back by the editor's own checks:
 * a source without its metric, or a weight that is not a number. Without
 * `offerNone`, as where a derivation was chosen as the metric's source, a kind
 * must be chosen and "not derived" is not offered.
 */
export function DerivationEditor({
  idPrefix,
  teamId,
  metricId,
  value,
  onChange,
  error,
  stopped,
  offerNone = true,
}: {
  idPrefix: string;
  teamId: string;
  metricId?: string;
  value: DerivationDraft;
  onChange: (draft: DerivationDraft) => void;
  error: Error | null;
  stopped: boolean;
  offerNone?: boolean;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const weighted = value.kind === 'weighted_mean';
  const id = (field: string) => `${idPrefix}-derivation-${field}`;
  const kindError =
    describeFieldFailure(t, error, 'derivation') ??
    describeFieldFailure(t, error, 'derivation.kind');
  const countError = describeFieldFailure(t, error, 'derivation.sources');
  const full = value.kind === 'delta' && value.sources.length >= 1;

  function setSource(index: number, source: DerivationSourceDraft) {
    onChange({ ...value, sources: value.sources.map((s, i) => (i === index ? source : s)) });
  }

  return (
    <fieldset className={styles.derivation} aria-describedby={id('hint')}>
      <legend className={teamStyles.label}>{t('metrics.derivationHeading')}</legend>
      <p id={id('hint')} className={styles.hint}>
        {t('metrics.derivationHint')}
      </p>
      <div className={teamStyles.field}>
        <label className={teamStyles.label} htmlFor={id('kind')}>
          {t('metrics.derivationKindLabel')}
        </label>
        <select
          id={id('kind')}
          className={meetingStyles.select}
          value={value.kind ?? ''}
          aria-invalid={kindError !== undefined}
          onChange={(event) =>
            onChange(withKind(value, (event.target.value || null) as DerivationKind | null))
          }
        >
          {offerNone ? (
            <option value="">{t('metrics.derivationNone')}</option>
          ) : (
            <option value="" disabled>
              {t('createMetric.chooseKind')}
            </option>
          )}
          {DERIVATION_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(`metrics.kind_${kind}`)}
            </option>
          ))}
        </select>
        {kindError && (
          <p role="alert" className={teamStyles.error}>
            {kindError}
          </p>
        )}
      </div>
      {value.kind !== null && (
        <>
          <ol className={styles.sources} aria-label={t('metrics.sourcesLabel')}>
            {value.sources.map((source, index) => (
              <SourceRow
                // Sources have no identity of their own until both halves are chosen.
                key={index}
                idPrefix={id(`source-${index}`)}
                position={index + 1}
                count={value.sources.length}
                teamId={teamId}
                metricId={metricId}
                source={source}
                onChange={(next) => setSource(index, next)}
                onRemove={() =>
                  onChange({ ...value, sources: value.sources.filter((_, i) => i !== index) })
                }
                onMove={(to) => onChange({ ...value, sources: moved(value.sources, index, to) })}
                error={describeFieldFailure(t, error, `derivation.sources[${index}]`)}
                weightError={
                  !weighted
                    ? undefined
                    : stopped && format.parseDecimal(source.weight ?? '') === null
                      ? t('metrics.weightUnreadable', { example: format.exactDecimal('0.5') })
                      : describeFieldFailure(t, error, `derivation.sources[${index}].weight`)
                }
              />
            ))}
          </ol>
          {value.kind === 'delta' && <p className={styles.hint}>{t('metrics.deltaHint')}</p>}
          {!full && (
            <span>
              <button
                type="button"
                className={controls.button}
                onClick={() =>
                  onChange({
                    ...value,
                    sources: [
                      ...value.sources,
                      {
                        team_id: teamId,
                        metric_id: '',
                        ...(weighted ? { weight: FIRST_WEIGHT } : {}),
                      },
                    ],
                  })
                }
              >
                <PlusIcon />
                {t('metrics.addSource')}
              </button>
            </span>
          )}
          {countError && (
            <p role="alert" className={teamStyles.error}>
              {countError}
            </p>
          )}
          {stopped && isIncomplete(value) && (
            <p role="alert" className={teamStyles.error}>
              {t('metrics.derivationIncomplete')}
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

/**
 * One source: every team, the board's own first, then that team's placed
 * metrics, and on a weighted mean the source's weight.
 */
function SourceRow({
  idPrefix,
  position,
  count,
  teamId,
  metricId,
  source,
  onChange,
  onRemove,
  onMove,
  error,
  weightError,
}: {
  idPrefix: string;
  position: number;
  count: number;
  teamId: string;
  metricId?: string;
  source: DerivationSourceDraft;
  onChange: (source: DerivationSourceDraft) => void;
  onRemove: () => void;
  onMove: (to: number) => void;
  error: string | undefined;
  weightError: string | undefined;
}) {
  const { t } = useTranslation();
  const teams = useTeams();
  const metrics = useMetrics(source.team_id, source.team_id !== '');
  const all = teams.data ?? [];
  const ordered = [
    ...all.filter((team) => team.id === teamId),
    ...all.filter((team) => team.id !== teamId),
  ];
  // A RAG metric has no number to derive from.
  const candidates = (metrics.data ?? []).filter(
    (metric) =>
      metric.value_domain === 'number' && !(source.team_id === teamId && metric.id === metricId),
  );
  const index = position - 1;

  return (
    <li className={styles.source}>
      <select
        id={`${idPrefix}-team`}
        className={`${meetingStyles.select} ${styles.sourceSelect}`}
        aria-label={t('metrics.sourceTeamLabel', { position })}
        value={source.team_id}
        onChange={(event) => onChange({ ...source, team_id: event.target.value, metric_id: '' })}
      >
        <option value="">{t('metrics.chooseTeam')}</option>
        {ordered.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
      <select
        id={`${idPrefix}-metric`}
        className={`${meetingStyles.select} ${styles.sourceSelect}`}
        aria-label={t('metrics.sourceMetricLabel', { position })}
        value={source.metric_id}
        disabled={source.team_id === ''}
        aria-invalid={error !== undefined}
        onChange={(event) => onChange({ ...source, metric_id: event.target.value })}
      >
        <option value="">{t('metrics.chooseMetric')}</option>
        {candidates.map((metric) => (
          <option key={metric.id} value={metric.id}>
            {metric.retired
              ? t('metrics.retiredOption', { name: metricLabel(metric) })
              : metricLabel(metric)}
          </option>
        ))}
      </select>
      {source.weight !== undefined && (
        <input
          id={`${idPrefix}-weight`}
          className={`${teamStyles.input} ${styles.weight}`}
          inputMode="decimal"
          aria-label={t('metrics.sourceWeightLabel', { position })}
          value={source.weight}
          aria-invalid={weightError !== undefined}
          onChange={(event) => onChange({ ...source, weight: event.target.value })}
        />
      )}
      <span className={teamStyles.actions}>
        {/* A lone source has nowhere to move, so it keeps no room for the arrows. */}
        {count > 1 &&
          (index > 0 ? (
            <button
              type="button"
              className={controls.iconOnly}
              aria-label={t('metrics.sourceUpLabel', { position })}
              title={t('metrics.moveUp')}
              onClick={() => onMove(index - 1)}
            >
              <ArrowUpIcon />
            </button>
          ) : (
            <span className={styles.moveSlot} />
          ))}
        {count > 1 &&
          (index < count - 1 ? (
            <button
              type="button"
              className={controls.iconOnly}
              aria-label={t('metrics.sourceDownLabel', { position })}
              title={t('metrics.moveDown')}
              onClick={() => onMove(index + 1)}
            >
              <ArrowDownIcon />
            </button>
          ) : (
            <span className={styles.moveSlot} />
          ))}
        <button
          type="button"
          className={controls.button}
          aria-label={t('metrics.removeSourceLabel', { position })}
          onClick={onRemove}
        >
          <TrashIcon />
          {t('metrics.removeSource')}
        </button>
      </span>
      {error && (
        <p role="alert" className={teamStyles.error}>
          {error}
        </p>
      )}
      {weightError && (
        <p role="alert" className={teamStyles.error}>
          {weightError}
        </p>
      )}
    </li>
  );
}

/**
 * How a derivation reads on the metric's row - "Mean of 6 metrics" - with its
 * sources in order on expand. Reading it is open to anyone who sees the row.
 */
export function DerivationReading({
  derivation,
  teamId,
  idPrefix,
}: {
  derivation: Derivation;
  teamId: string;
  idPrefix: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  // A weighted mean's sources read with their weights; no other kind has one.
  const names = derivation.sources.map((source) => {
    const name = sourceName(t, source, teamId);
    return derivation.kind === 'weighted_mean' && source.weight != null
      ? t('metrics.sourceWithWeight', { source: name, weight: format.exactDecimal(source.weight) })
      : name;
  });
  const listId = `${idPrefix}-sources`;

  // A change since the previous meeting has one source, named in the reading itself.
  if (derivation.kind === 'delta') {
    return (
      <span className={teamStyles.itemMeta}>
        {t('metrics.derived_delta', { source: names[0] ?? '' })}
      </span>
    );
  }

  // A native disclosure: the summary is the reading, and opening it lists the sources.
  return (
    <details className={`${teamStyles.itemMeta} ${styles.sourcesPanel}`}>
      <summary>
        <ChevronRightIcon className={styles.chevron} width={14} height={14} />
        {t(`metrics.derived_${derivation.kind}`, { count: names.length })}
      </summary>
      <ol id={listId} className={styles.sourceList}>
        {names.map((name, index) => (
          <li key={index}>{name}</li>
        ))}
      </ol>
    </details>
  );
}
