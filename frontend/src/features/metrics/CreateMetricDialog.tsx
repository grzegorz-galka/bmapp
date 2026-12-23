/**
 * "Create new metric", guided in three steps (design decision 2 of
 * guided-metric-creation): where its number comes from, which metric type it
 * follows, if any, and then what is left. One request is sent at the end; the
 * steps only hold the draft, so going back and forth loses nothing.
 *
 * An inherited metric takes two: which of another team's metrics, then where
 * it sits on this board (decision 11 of add-inherited-metrics). Its definition
 * is its owning team's, so there is no type to choose and nothing to define.
 */
import { useEffect, useReducer, useRef, type FormEvent } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  DIRECTIONS,
  getMetrics,
  type MetricInherit,
  type Direction,
  type Metric,
  type MetricCreate,
  type MetricGroup,
} from '../../api/metrics';
import { metricLabel, type MetricSource } from '../../api/metricLabel';
import type { Member, Team } from '../../api/teams';
import { ApiError, listTeams } from '../../api/teams';
import { describeFieldFailure, describeOtherFailure } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import { Modal } from '../../components/Modal';
import { useHere } from '../../components/origin';
import { useMetricTypes } from '../metricTypes/useMetricTypes';
import { useProducts, useProjects } from '../projectsAndProducts/useProjectsAndProducts';
import {
  DerivationEditor,
  derivationFields,
  hasUnreadableWeight,
  isIncomplete,
  NO_DERIVATION,
  toDerivationWrite,
  type DerivationDraft,
} from './DerivationEditor';
import { Choice } from './Choice';
import { GroupSelect, HiddenSwitch, OwnerSelect, TypeDefinition } from './MetricForm';
import { describeDirection } from './display';
import { prefillFromAggregate, prefillFromSources, type Prefill } from './prefill';
import { metricsQueryKey, useAddMetric, useInheritMetric, useMetrics } from './useMetrics';
import controls from '../../styles/controls.module.css';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';
import styles from './metrics.module.css';
import own from './CreateMetricDialog.module.css';

export type Step = 'source' | 'type' | 'details';
const STEPS: readonly Step[] = ['source', 'type', 'details'];
/** An inherited metric skips the type step. */
const INHERITED_STEPS: readonly Step[] = ['source', 'details'];
/** Inherited is offered last. */
const SOURCES: readonly MetricSource[] = [
  'custom',
  'project',
  'product',
  'derivation',
  'inherited',
];

/** The project or product the project's or product's own page creates for. */
export type FixedSource =
  { kind: 'project'; id: string; code: string } | { kind: 'product'; id: string; name: string };

/** What the user has set by hand; anything else follows the type or the sources. */
interface Edited {
  typeId?: string | null;
  name?: string;
  unit?: string;
  decimals?: number;
  direction?: Direction;
}

interface State {
  step: Step;
  source: MetricSource;
  projectId: string;
  productId: string;
  /** The team an inherited metric comes from, and which of its metrics. */
  inheritTeamId: string;
  inheritMetricId: string;
  derivation: DerivationDraft;
  edited: Edited;
  group_id: string | null;
  owner_employee_id: string | null;
  hidden: boolean;
  /** Moving on was held back by a check of this step; its messages are shown. */
  held: boolean;
}

type Action =
  | { type: 'source'; source: MetricSource }
  | { type: 'project'; id: string }
  | { type: 'product'; id: string }
  | { type: 'inheritTeam'; id: string }
  | { type: 'inheritMetric'; id: string }
  | { type: 'derivation'; draft: DerivationDraft }
  | { type: 'edit'; edited: Edited }
  | { type: 'placement'; patch: Partial<Pick<State, 'group_id' | 'owner_employee_id' | 'hidden'>> }
  | { type: 'goto'; step: Step }
  | { type: 'hold' };

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'source':
      return { ...state, source: action.source, held: false };
    case 'project':
      return { ...state, projectId: action.id, held: false };
    case 'product':
      return { ...state, productId: action.id, held: false };
    case 'inheritTeam':
      // Another team's metrics are another list: what was chosen from the last one goes.
      return { ...state, inheritTeamId: action.id, inheritMetricId: '', held: false };
    case 'inheritMetric':
      return { ...state, inheritMetricId: action.id, held: false };
    case 'derivation':
      return { ...state, derivation: action.draft, held: false };
    case 'edit':
      return { ...state, edited: { ...state.edited, ...action.edited }, held: false };
    case 'placement':
      return { ...state, ...action.patch };
    case 'goto':
      return { ...state, step: action.step, held: false };
    case 'hold':
      return { ...state, held: true };
  }
}

function initial(fixedSource: FixedSource | undefined): State {
  return {
    // The project's or product's page has given the source already.
    step: fixedSource ? 'type' : 'source',
    source: fixedSource?.kind ?? 'custom',
    projectId: fixedSource?.kind === 'project' ? fixedSource.id : '',
    productId: fixedSource?.kind === 'product' ? fixedSource.id : '',
    inheritTeamId: '',
    inheritMetricId: '',
    derivation: NO_DERIVATION,
    edited: {},
    group_id: null,
    owner_employee_id: null,
    // A project's or product's metric arrives hidden where it is created from
    // its own page; on the board's settings page it arrives shown.
    hidden: fixedSource !== undefined,
    held: false,
  };
}

/** The step that holds the field a rejection names (decision 2). */
export function stepOf(field: string | null): Step {
  if (
    field === 'project_id' ||
    field === 'product_id' ||
    field === 'metric_id' ||
    field?.startsWith('derivation')
  ) {
    return 'source';
  }
  if (field === 'metric_type_id') return 'type';
  return 'details';
}

const DETAIL_FIELDS = [
  'name',
  'unit',
  'decimals',
  'direction',
  'group_id',
  'owner_employee_id',
  'hidden',
];

/**
 * The source metrics of a derivation, as the derivation editor reads them from
 * each source team's board: what the details are pre-filled from. Nothing
 * until every source has its metric.
 */
function useSourceMetrics(draft: DerivationDraft, enabled: boolean): Metric[] | undefined {
  const teamIds = enabled ? [...new Set(draft.sources.map((source) => source.team_id))] : [];
  const boards = useQueries({
    queries: teamIds
      .filter((teamId) => teamId !== '')
      .map((teamId) => ({
        queryKey: metricsQueryKey(teamId),
        queryFn: () => getMetrics(teamId),
      })),
  });
  if (!enabled || draft.sources.length === 0) return undefined;
  const all = boards.flatMap((board) => board.data ?? []);
  const found = draft.sources.map((source) =>
    all.find((metric) => metric.id === source.metric_id && metric.team_id === source.team_id),
  );
  return found.every((metric) => metric !== undefined) ? found : undefined;
}

export function CreateMetricDialog({
  teamId,
  members,
  groups,
  onClose,
  fixedSource,
}: {
  teamId: string;
  members: Member[];
  groups: MetricGroup[];
  onClose: () => void;
  /** Given by a project's or product's page: the dialog opens at the type step. */
  fixedSource?: FixedSource;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const here = useHere('metricSettings');
  const addMetric = useAddMetric(teamId);
  const inheritMetric = useInheritMetric(teamId);
  const [state, dispatch] = useReducer(reduce, fixedSource, initial);
  const { step, source, derivation, edited } = state;
  const inheriting = source === 'inherited';
  const saving = inheriting ? inheritMetric : addMetric;
  const error = saving.error;

  // Every team but the board's own, and of the one chosen, the metrics it owns that are
  // active there and not on this board yet. The server refuses any other anyway.
  // The teams list as `useTeams` reads it, under its key, but only once Inherited is chosen.
  const teams = useQuery<Team[]>({ queryKey: ['teams'], queryFn: listTeams, enabled: inheriting });
  const otherTeams = inheriting
    ? teams.data?.filter((candidate) => candidate.id !== teamId)
    : undefined;
  const boardMetrics = useMetrics(teamId, inheriting);
  const teamMetrics = useMetrics(state.inheritTeamId, inheriting && state.inheritTeamId !== '');
  const inheritable =
    boardMetrics.data &&
    teamMetrics.data?.filter(
      (candidate) =>
        !candidate.inherited &&
        !candidate.retired &&
        !boardMetrics.data.some((placed) => placed.id === candidate.id),
    );
  // A choice no longer offered, as after a refusal re-reads the list, counts as none.
  const inherited = inheritable?.find((candidate) => candidate.id === state.inheritMetricId);
  const inheritTeam = teams.data?.find((candidate) => candidate.id === state.inheritTeamId);

  // Only active types are offered; a retired one cannot be chosen.
  const catalogue = useMetricTypes();
  // A derived metric is worked out as a number, so it is offered no RAG type.
  const types = catalogue.data?.filter(
    (type) => !type.retired && (source !== 'derivation' || type.value_domain === 'number'),
  );
  const projects = useProjects(teamId, !fixedSource && source === 'project');
  const products = useProducts(teamId, !fixedSource && source === 'product');
  const derived = source === 'derivation' && derivation.kind !== null;
  const aggregate = derived ? derivation.aggregate : null;
  const sourceMetrics = useSourceMetrics(derivation, derived && !aggregate);

  const typeOf = (id: string | null | undefined) =>
    catalogue.data?.find((candidate) => candidate.id === id);
  const aggregateType = typeOf(aggregate?.metric_type_id);
  let prefill: Prefill = {};
  if (derived && derivation.kind) {
    if (aggregate) {
      prefill = prefillFromAggregate(derivation.kind, aggregate.colour, aggregateType);
    } else if (sourceMetrics) prefill = prefillFromSources(derivation.kind, sourceMetrics);
  }

  // What the user set wins; otherwise a shared type is pre-selected, if it is still offered.
  // A RAG type chosen before the source became a derivation is dropped. Any other choice is
  // kept even once retired or deleted, for the server to refuse: without its type the metric
  // would be created as a number of its own, for good.
  const dropped = source === 'derivation' && typeOf(edited.typeId)?.value_domain === 'rag';
  const typeId =
    edited.typeId === undefined || dropped
      ? (types?.find((candidate) => candidate.id === prefill.typeId)?.id ?? null)
      : edited.typeId;
  const type = typeOf(typeId);
  const name = edited.name ?? type?.name ?? '';
  const unit = edited.unit ?? prefill.unit ?? '';
  const decimals = edited.decimals ?? prefill.decimals ?? 0;
  // A derived metric's sources may leave the direction open; any other starts higher-is-better.
  const direction: Direction | null =
    edited.direction ?? (derived ? (prefill.direction ?? null) : 'higher_is_better');
  const prefilled =
    derived &&
    !type &&
    (prefill.unit !== undefined ||
      prefill.decimals !== undefined ||
      prefill.direction !== undefined);

  const heading = useRef<HTMLParagraphElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    // Moving between steps takes the button that moved away; focus lands on the new step.
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  function sourceComplete(): boolean {
    if (inheriting) return inherited !== undefined;
    if (source === 'project') return state.projectId !== '';
    if (source === 'product') return state.productId !== '';
    if (source === 'derivation') {
      return (
        derivation.kind !== null &&
        (derivation.aggregate !== null || derivation.sources.length > 0) &&
        !isIncomplete(derivation) &&
        !hasUnreadableWeight(derivation, format)
      );
    }
    return true;
  }

  function request(): MetricCreate {
    const write = derived ? toDerivationWrite(derivation, format) : null;
    const placement = {
      group_id: state.group_id,
      owner_employee_id: state.owner_employee_id,
      hidden: state.hidden,
      ...(source === 'project' ? { project_id: state.projectId } : {}),
      ...(source === 'product' ? { product_id: state.productId } : {}),
      ...(write ? { derivation: write } : {}),
    };
    // With a type only the name and the placement go; a name left empty takes the type's.
    if (typeId) return { ...placement, metric_type_id: typeId, ...(name.trim() ? { name } : {}) };
    return { ...placement, name, unit, decimals, direction: direction ?? 'higher_is_better' };
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 'source') {
      if (!sourceComplete()) {
        dispatch({ type: 'hold' });
        return;
      }
      dispatch({ type: 'goto', step: inheriting ? 'details' : 'type' });
      return;
    }
    if (inheriting) {
      inherit();
      return;
    }
    if (step === 'type') {
      dispatch({ type: 'goto', step: 'details' });
      return;
    }
    // Asked for only where it would be sent and kept. With a type chosen it is not sent,
    // and an aggregate over a type deleted meanwhile lost its defaults with the type: that
    // is for the server to refuse, not for the user to fill in.
    const aggregateTypeGone = aggregate !== null && catalogue.data !== undefined && !aggregateType;
    if (typeId === null && direction === null && !aggregateTypeGone) {
      dispatch({ type: 'hold' });
      return;
    }
    // A rejection keeps the dialog open, on the step holding the field it names.
    addMetric.mutate(request(), {
      onSuccess: onClose,
      onError: (failure) => {
        const field = failure instanceof ApiError ? (failure.errors[0]?.field ?? null) : null;
        dispatch({ type: 'goto', step: stepOf(field) });
      },
    });
  }

  function inherit() {
    const body: MetricInherit = {
      metric_id: state.inheritMetricId,
      group_id: state.group_id,
      owner_employee_id: state.owner_employee_id,
      hidden: state.hidden,
    };
    inheritMetric.mutate(body, {
      onSuccess: onClose,
      onError: (failure) => {
        const field = failure instanceof ApiError ? (failure.errors[0]?.field ?? null) : null;
        dispatch({ type: 'goto', step: stepOf(field) });
        // A metric retired or inherited meanwhile is read again, so it is no longer offered.
        if (field === 'metric_id') {
          void teamMetrics.refetch();
          void boardMetrics.refetch();
        }
      },
    });
  }

  const allFields = [
    'project_id',
    'product_id',
    'metric_id',
    'metric_type_id',
    ...DETAIL_FIELDS,
    ...derivationFields(derivation),
  ];
  const otherError = describeOtherFailure(t, error, allFields);
  const fieldError = (field: string) => describeFieldFailure(t, error, field);
  const position = (inheriting ? INHERITED_STEPS : STEPS).indexOf(step) + 1;
  const stepName = t(`createMetric.step_${step}`);

  return (
    <Modal labelledBy="new-metric-heading" onClose={onClose}>
      <section className={styles.dialogBody}>
        <h2
          id="new-metric-heading"
          className={`${meetingStyles.subheading} ${styles.dialogHeading}`}
        >
          {t('metrics.create')}
        </h2>
        <p ref={heading} tabIndex={-1} className={own.step}>
          {inheriting
            ? t('createMetric.stepOfTwo', { step: position, name: stepName })
            : t('createMetric.step', { step: position, name: stepName })}
        </p>
        <form className={teamStyles.form} onSubmit={handleSubmit} noValidate>
          {step !== 'source' && (
            <p className={`${styles.hint} ${own.line}`}>
              {t('createMetric.sourceSummary', { source: summary() })}
            </p>
          )}
          {step === 'source' && sourceStep()}
          {step === 'type' && typeStep()}
          {step === 'details' && (inheriting ? inheritedDetailsStep() : detailsStep())}
          <span className={`${teamStyles.actions} ${own.line}`}>
            {step !== 'source' && !(step === 'type' && fixedSource) && (
              <button
                type="button"
                className={controls.button}
                onClick={() =>
                  dispatch({
                    type: 'goto',
                    step: step === 'details' && !inheriting ? 'type' : 'source',
                  })
                }
              >
                {t('createMetric.back')}
              </button>
            )}
            <button type="submit" className={controls.default} disabled={saving.isPending}>
              {step !== 'details'
                ? t('createMetric.next')
                : inheriting
                  ? inheritMetric.isPending
                    ? t('createMetric.inheriting')
                    : t('createMetric.inherit')
                  : addMetric.isPending
                    ? t('metrics.adding')
                    : t('metrics.add')}
            </button>
            <button type="button" className={controls.button} onClick={onClose}>
              {t('metrics.cancel')}
            </button>
          </span>
          {otherError && (
            <p role="alert" className={teamStyles.itemError}>
              {otherError}
            </p>
          )}
        </form>
      </section>
    </Modal>
  );

  /** The source as the later steps restate it. */
  function summary(): string {
    if (fixedSource?.kind === 'project') {
      return t('createMetric.summary_project', { code: fixedSource.code });
    }
    if (fixedSource?.kind === 'product') {
      return t('createMetric.summary_product', { name: fixedSource.name });
    }
    if (source === 'project') {
      const code = projects.data?.find((project) => project.id === state.projectId)?.code ?? '';
      return t('createMetric.summary_project', { code });
    }
    if (source === 'product') {
      const chosen = products.data?.find((product) => product.id === state.productId)?.name ?? '';
      return t('createMetric.summary_product', { name: chosen });
    }
    if (source === 'derivation' && derivation.kind) {
      return t('createMetric.summary_derivation', { kind: t(`metrics.kind_${derivation.kind}`) });
    }
    if (inheriting) return t('createMetric.summary_inherited', { team: inheritTeam?.name ?? '' });
    return t('createMetric.summary_custom');
  }

  function sourceStep() {
    return (
      <>
        <fieldset role="radiogroup" className={own.choices}>
          <legend className={teamStyles.label}>{t('createMetric.sourceLegend')}</legend>
          {SOURCES.map((candidate) => (
            <Choice
              key={candidate}
              id={`new-metric-source-${candidate}`}
              group="new-metric-source"
              label={t(`createMetric.source_${candidate}`)}
              description={t(`createMetric.sourceHint_${candidate}`)}
              checked={source === candidate}
              onChange={() => dispatch({ type: 'source', source: candidate })}
            />
          ))}
        </fieldset>
        {source === 'project' && (
          <ParentChoice
            id="new-metric-project"
            label={t('createMetric.projectLabel')}
            choose={t('createMetric.chooseProject')}
            none={t('createMetric.noProject')}
            loading={t('createMetric.projectsLoading')}
            failed={t('createMetric.projectsLoadFailed')}
            create={t('createMetric.createProject')}
            required={t('createMetric.projectRequired')}
            query={projects}
            option={(project) => `${project.code} · ${project.name}`}
            value={state.projectId}
            onChange={(id) => dispatch({ type: 'project', id })}
            held={state.held}
            error={fieldError('project_id')}
            createTo={`/teams/${encodeURIComponent(teamId)}/projects-and-products`}
            here={here}
          />
        )}
        {source === 'product' && (
          <ParentChoice
            id="new-metric-product"
            label={t('createMetric.productLabel')}
            choose={t('createMetric.chooseProduct')}
            none={t('createMetric.noProduct')}
            loading={t('createMetric.productsLoading')}
            failed={t('createMetric.productsLoadFailed')}
            create={t('createMetric.createProduct')}
            required={t('createMetric.productRequired')}
            query={products}
            option={(product) => product.name}
            value={state.productId}
            onChange={(id) => dispatch({ type: 'product', id })}
            held={state.held}
            error={fieldError('product_id')}
            createTo={`/teams/${encodeURIComponent(teamId)}/projects-and-products`}
            here={here}
          />
        )}
        {source === 'derivation' && (
          <>
            <DerivationEditor
              idPrefix="new-metric"
              teamId={teamId}
              value={derivation}
              onChange={(draft) => dispatch({ type: 'derivation', draft })}
              error={error}
              stopped={state.held}
              offerNone={false}
            />
            {state.held && derivation.kind === null && (
              <p role="alert" className={`${teamStyles.error} ${own.line}`}>
                {t('createMetric.kindRequired')}
              </p>
            )}
            {state.held &&
              derivation.kind !== null &&
              derivation.aggregate === null &&
              derivation.sources.length === 0 && (
                <p role="alert" className={`${teamStyles.error} ${own.line}`}>
                  {t('createMetric.sourcesRequired')}
                </p>
              )}
          </>
        )}
        {inheriting && inheritedChoice()}
      </>
    );
  }

  /** The team an inherited metric comes from, then which of its metrics. */
  function inheritedChoice() {
    const teamMessage =
      state.held && state.inheritTeamId === '' ? t('createMetric.teamRequired') : undefined;
    const metricMessage =
      fieldError('metric_id') ??
      (state.held && state.inheritTeamId !== '' && !inherited
        ? t('createMetric.metricRequired')
        : undefined);
    return (
      <>
        <div className={`${teamStyles.field} ${own.line}`}>
          {teams.isError ? (
            <p role="alert" className={teamStyles.error}>
              {t('createMetric.teamsLoadFailed')}
            </p>
          ) : otherTeams === undefined ? (
            <p className={styles.hint}>{t('createMetric.teamsLoading')}</p>
          ) : (
            <>
              <label className={teamStyles.label} htmlFor="new-metric-inherit-team">
                {t('createMetric.inheritedTeamLabel')}
              </label>
              <select
                id="new-metric-inherit-team"
                className={meetingStyles.select}
                value={state.inheritTeamId}
                aria-invalid={teamMessage !== undefined}
                onChange={(event) => dispatch({ type: 'inheritTeam', id: event.target.value })}
              >
                <option value="">{t('createMetric.chooseTeam')}</option>
                {otherTeams.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </>
          )}
          {teamMessage && (
            <p role="alert" className={teamStyles.error}>
              {teamMessage}
            </p>
          )}
        </div>
        {state.inheritTeamId !== '' && (
          <div className={`${teamStyles.field} ${own.line}`}>
            {teamMetrics.isError || boardMetrics.isError ? (
              <p role="alert" className={teamStyles.error}>
                {t('createMetric.inheritableLoadFailed')}
              </p>
            ) : inheritable === undefined ? (
              <p className={styles.hint}>{t('createMetric.inheritableLoading')}</p>
            ) : inheritable.length === 0 ? (
              <p className={styles.hint}>{t('createMetric.noInheritable')}</p>
            ) : (
              <>
                <label className={teamStyles.label} htmlFor="new-metric-inherit-metric">
                  {t('createMetric.inheritedMetricLabel')}
                </label>
                <select
                  id="new-metric-inherit-metric"
                  className={meetingStyles.select}
                  value={inherited?.id ?? ''}
                  aria-invalid={metricMessage !== undefined}
                  onChange={(event) => dispatch({ type: 'inheritMetric', id: event.target.value })}
                >
                  <option value="">{t('createMetric.chooseMetric')}</option>
                  {inheritable.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {metricLabel(candidate)}
                    </option>
                  ))}
                </select>
              </>
            )}
            {metricMessage && (
              <p role="alert" className={teamStyles.error}>
                {metricMessage}
              </p>
            )}
          </div>
        )}
      </>
    );
  }

  /** Where the inherited metric sits on this board; its definition is shown, not asked. */
  function inheritedDetailsStep() {
    const team = inherited?.team.name ?? inheritTeam?.name ?? '';
    return (
      <>
        {inherited && (
          <div className={own.line}>
            <p>{t('createMetric.inheritedSummary', { metric: metricLabel(inherited), team })}</p>
            <p className={styles.hint}>
              {[describeDirection(t, inherited.direction), inherited.unit]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className={styles.hint}>{t('createMetric.inheritedDefinition', { team })}</p>
          </div>
        )}
        {placementFields()}
      </>
    );
  }

  function placementFields() {
    return (
      <>
        <GroupSelect
          id="new-metric-group"
          value={state.group_id}
          onChange={(group) => dispatch({ type: 'placement', patch: { group_id: group } })}
          groups={groups}
          error={fieldError('group_id')}
        />
        <OwnerSelect
          id="new-metric-owner"
          value={state.owner_employee_id}
          onChange={(owner) => dispatch({ type: 'placement', patch: { owner_employee_id: owner } })}
          members={members}
          error={fieldError('owner_employee_id')}
        />
        <HiddenSwitch
          id="new-metric-hidden"
          checked={state.hidden}
          onChange={(hidden) => dispatch({ type: 'placement', patch: { hidden } })}
        />
      </>
    );
  }

  function typeStep() {
    const typeError = fieldError('metric_type_id');
    return (
      <fieldset
        role="radiogroup"
        className={own.choices}
        aria-describedby="new-metric-type-hint"
        aria-invalid={typeError !== undefined}
      >
        <legend className={teamStyles.label}>{t('createMetric.typeLegend')}</legend>
        <p id="new-metric-type-hint" className={styles.hint}>
          {catalogue.isError
            ? t('createMetric.typesLoadFailed')
            : types === undefined
              ? t('createMetric.typesLoading')
              : types.length === 0
                ? t('createMetric.noTypes')
                : t('createMetric.typeHint')}
        </p>
        {types !== undefined && types.length > 0 && (
          <>
            <Choice
              id="new-metric-type-none"
              group="new-metric-type"
              label={t('createMetric.noType')}
              checked={typeId === null}
              onChange={() => dispatch({ type: 'edit', edited: { typeId: null } })}
            />
            {types.map((candidate) => (
              <Choice
                key={candidate.id}
                id={`new-metric-type-${candidate.id}`}
                group="new-metric-type"
                label={candidate.name}
                description={[candidate.unit, describeDirection(t, candidate.direction)]
                  .filter(Boolean)
                  .join(' · ')}
                checked={typeId === candidate.id}
                onChange={() => dispatch({ type: 'edit', edited: { typeId: candidate.id } })}
              />
            ))}
          </>
        )}
        {type && <TypeDefinition id="new-metric-type-definition" fromType={type} meanings={type} />}
        {typeError && (
          <p role="alert" className={teamStyles.error}>
            {typeError}
          </p>
        )}
      </fieldset>
    );
  }

  function detailsStep() {
    const nameError = fieldError('name');
    const unitError = fieldError('unit');
    const decimalsError = fieldError('decimals');
    const directionError =
      fieldError('direction') ??
      (state.held && direction === null ? t('createMetric.directionRequired') : undefined);
    return (
      <>
        <div className={teamStyles.field}>
          <label className={teamStyles.label} htmlFor="new-metric-name">
            {t('metrics.nameLabel')}
          </label>
          <input
            id="new-metric-name"
            className={teamStyles.input}
            value={name}
            onChange={(event) => dispatch({ type: 'edit', edited: { name: event.target.value } })}
            aria-invalid={nameError !== undefined}
          />
          {nameError && (
            <p role="alert" className={teamStyles.error}>
              {nameError}
            </p>
          )}
        </div>
        {type ? (
          <TypeDefinition id="new-metric-from-type" fromType={type} meanings={type} />
        ) : (
          <>
            {prefilled && (
              <p className={`${styles.hint} ${own.line}`}>
                {aggregate ? t('aggregate.prefilled') : t('createMetric.prefilled')}
              </p>
            )}
            <div className={teamStyles.field}>
              <label className={teamStyles.label} htmlFor="new-metric-unit">
                {t('metrics.unitLabel')}
              </label>
              <input
                id="new-metric-unit"
                className={teamStyles.input}
                value={unit}
                onChange={(event) =>
                  dispatch({ type: 'edit', edited: { unit: event.target.value } })
                }
                aria-invalid={unitError !== undefined}
              />
              {unitError && (
                <p role="alert" className={teamStyles.error}>
                  {unitError}
                </p>
              )}
            </div>
            <div className={`${teamStyles.field} ${styles.narrow}`}>
              <label className={teamStyles.label} htmlFor="new-metric-decimals">
                {t('metrics.decimalsLabel')}
              </label>
              <input
                id="new-metric-decimals"
                type="number"
                step={1}
                className={teamStyles.input}
                value={decimals}
                onChange={(event) =>
                  dispatch({ type: 'edit', edited: { decimals: Number(event.target.value) } })
                }
                aria-invalid={decimalsError !== undefined}
              />
              {decimalsError && (
                <p role="alert" className={teamStyles.error}>
                  {decimalsError}
                </p>
              )}
            </div>
            <div className={teamStyles.field}>
              <label className={teamStyles.label} htmlFor="new-metric-direction">
                {t('metrics.directionLabel')}
              </label>
              <select
                id="new-metric-direction"
                className={meetingStyles.select}
                value={direction ?? ''}
                aria-invalid={directionError !== undefined}
                onChange={(event) =>
                  dispatch({
                    type: 'edit',
                    edited: { direction: event.target.value as Direction },
                  })
                }
              >
                {direction === null && (
                  <option value="" disabled>
                    {t('createMetric.chooseDirection')}
                  </option>
                )}
                {DIRECTIONS.map((candidate) => (
                  <option key={candidate} value={candidate}>
                    {t(`direction.${candidate}`)}
                  </option>
                ))}
              </select>
              {directionError && (
                <p role="alert" className={teamStyles.error}>
                  {directionError}
                </p>
              )}
            </div>
          </>
        )}
        {placementFields()}
      </>
    );
  }
}

/**
 * One of the team's active projects or products, and a way to the page that
 * creates one. That page leads back here, to the settings page; the draft is
 * not kept (decision 4).
 */
function ParentChoice<T extends { id: string; active: boolean }>({
  id,
  label,
  choose,
  none,
  loading,
  failed,
  create,
  required,
  query,
  option,
  value,
  onChange,
  held,
  error,
  createTo,
  here,
}: {
  id: string;
  label: string;
  choose: string;
  none: string;
  loading: string;
  failed: string;
  create: string;
  required: string;
  query: { data: T[] | undefined; isError: boolean };
  option: (item: T) => string;
  value: string;
  onChange: (id: string) => void;
  held: boolean;
  error: string | undefined;
  createTo: string;
  here: ReturnType<typeof useHere>;
}) {
  const active = query.data?.filter((item) => item.active);
  const message = error ?? (held && value === '' ? required : undefined);
  return (
    <div className={`${teamStyles.field} ${own.line}`}>
      {query.isError ? (
        <p role="alert" className={teamStyles.error}>
          {failed}
        </p>
      ) : active === undefined ? (
        <p className={styles.hint}>{loading}</p>
      ) : active.length === 0 ? (
        <p className={styles.hint}>{none}</p>
      ) : (
        <>
          <label className={teamStyles.label} htmlFor={id}>
            {label}
          </label>
          <select
            id={id}
            className={meetingStyles.select}
            value={value}
            aria-invalid={message !== undefined}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">{choose}</option>
            {active.map((item) => (
              <option key={item.id} value={item.id}>
                {option(item)}
              </option>
            ))}
          </select>
        </>
      )}
      {message && (
        <p role="alert" className={teamStyles.error}>
          {message}
        </p>
      )}
      <span>
        <Link className={controls.link} to={createTo} state={here}>
          {create}
        </Link>
      </span>
    </div>
  );
}
