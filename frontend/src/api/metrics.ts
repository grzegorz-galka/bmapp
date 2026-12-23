/**
 * Typed client for metrics, their thresholds, and the values recorded at meetings.
 *
 * Every number is a decimal string ("95.3"), never a JavaScript number: the
 * server compares it with a boundary exactly, and a float could put 71.0 a
 * hair under 71. Statuses come from the server too; the interface renders the
 * status it is given and never works one out.
 */
import { request } from './client';
import type { Meeting } from './meetings';
import type { Employee } from './teams';

export type Direction = 'higher_is_better' | 'lower_is_better' | 'within_band';
export const DIRECTIONS: readonly Direction[] = [
  'higher_is_better',
  'lower_is_better',
  'within_band',
];

/**
 * What a metric's values are: a number, or a RAG status, which is red, amber
 * or green itself and has no unit, direction or threshold.
 */
export type ValueDomain = 'number' | 'rag';

/** A colour a member may set by hand over a number, and a RAG metric's value. */
export type Colour = 'green' | 'amber' | 'red';
export const COLOURS: readonly Colour[] = ['green', 'amber', 'red'];

export type Status = Colour | 'no_data' | 'no_threshold';

/** The four stored boundaries; which are set depends on the metric's direction. */
export interface Bounds {
  green_lo: string | null;
  green_hi: string | null;
  amber_lo: string | null;
  amber_hi: string | null;
}

/**
 * A threshold version as read. Its four boundaries are the resolved ones: for
 * a version with tolerances, what they amount to around the target value,
 * possibly with more than 6 decimal places. A version recorded before target
 * values existed has none, and reads as its boundaries alone.
 */
export interface Threshold extends Bounds {
  id: string;
  metric_id: string;
  effective_from: string;
  /** The number the metric aims at from this version on; null on an earlier version. */
  target_value: string | null;
  /** Per cent of the target value; set only when the target value is not 0. */
  green_pct: string | null;
  amber_pct: string | null;
  reason: string;
  recorded_by_email: string;
  /** Derived from the email when the recorder has no employee record. */
  recorded_by_display_name: string;
  recorded_at: string;
}

/**
 * The metric type a board's metric is linked to. While linked, the metric's
 * unit, decimals, direction and thresholds are the type's and read-only on the
 * board; its name and placement stay its own.
 */
export interface LinkedMetricType extends ColourMeanings {
  id: string;
  name: string;
}

/** What each colour of a RAG type means, as an administrator wrote it, or null. */
export interface ColourMeanings {
  green_meaning: string | null;
  amber_meaning: string | null;
  red_meaning: string | null;
}

/** What a colour means under a type, or null when the type does not say. */
export function meaningOf(
  type: ColourMeanings | null,
  colour: Colour | null | undefined,
): string | null {
  return type && colour ? type[`${colour}_meaning`] : null;
}

/** One of a board's own groups of metrics, named and ordered on that board. */
export interface MetricGroup {
  id: string;
  name: string;
  /** 0 for the board's first group. */
  position: number;
}

/**
 * A board's whole arrangement: every group in order with its metrics in order,
 * then the metrics in no group. Retired metrics are named too; a layout that
 * misses one, or names one the board no longer has, is refused as stale.
 */
export interface MetricLayout {
  groups: { id: string; metric_ids: string[] }[];
  ungrouped: string[];
}

/**
 * How a board's own metric is worked out from other metrics recorded in the
 * same ISO week: their mean, their sum, their mean weighted per source, or the
 * change of one since its team's previous meeting. The two colour kinds count
 * the RAG statuses of one colour an aggregate finds, or give their percentage.
 * Deriving fills the number field; what is saved is an ordinary value.
 */
export type DerivationKind =
  'mean' | 'sum' | 'weighted_mean' | 'delta' | 'colour_count' | 'colour_percentage';
export const DERIVATION_KINDS: readonly DerivationKind[] = [
  'mean',
  'sum',
  'weighted_mean',
  'delta',
  'colour_count',
  'colour_percentage',
];

/** A kind that reads RAG statuses, and so only ever works over an aggregate. */
export function isColourKind(kind: DerivationKind | null): boolean {
  return kind === 'colour_count' || kind === 'colour_percentage';
}

/** What an aggregate covers: the team's active projects, or its active products. */
export type AggregateScope = 'projects' | 'products';
export const AGGREGATE_SCOPES: readonly AggregateScope[] = ['projects', 'products'];

/** In place of named sources: every metric of one type in the scope, found when deriving. */
export interface AggregateWrite {
  scope: AggregateScope;
  metric_type_id: string;
  /** Given exactly for a colour kind. */
  colour?: Colour | null;
}

/** One source as sent: a metric on a named team's board. */
export interface DerivationSourceWrite {
  team_id: string;
  metric_id: string;
  /** An exact decimal greater than 0 on a `weighted_mean`'s source; absent or null otherwise. */
  weight?: string | null;
}

/**
 * A derivation as sent: `delta` takes exactly one source, the others one or
 * more, unless an aggregate takes the sources' place.
 */
export interface DerivationWrite {
  kind: DerivationKind;
  sources?: DerivationSourceWrite[];
  aggregate?: AggregateWrite | null;
}

/**
 * The project a metric belongs to, as every metric read carries it: enough to
 * label the metric "PRJ-042 · Budget consumed" and to tell whether the
 * project, and so the metric, is inactive.
 */
export interface MetricProject {
  id: string;
  code: string;
  name: string;
  active: boolean;
}

/** The product a metric belongs to, as every metric read carries it. */
export interface MetricProduct {
  id: string;
  name: string;
  active: boolean;
}

/** Whom a metric belongs to besides its board: a project, a product, or neither. */
export interface MetricParent {
  project: MetricProject | null;
  product: MetricProduct | null;
}

/** A metric named in a derivation: its identifier, its own name, and its project or product. */
export interface NamedMetric extends MetricParent {
  id: string;
  name: string;
}

/** One source as read, in order, with its team's and metric's names. */
export interface DerivationSource {
  team: { id: string; name: string };
  metric: NamedMetric;
  /** A canonical decimal on a `weighted_mean`'s source, null on any other kind. */
  weight: string | null;
}

/** A team as a metric read names it: its identifier and name. */
export interface NamedTeam {
  id: string;
  name: string;
}

/** An active project or product in an aggregate's scope with no metric of its type. */
export interface AggregateGap extends MetricParent {
  /** The team that owns it: the board's own, or one the board inherits a metric of. */
  team: NamedTeam;
}

export interface Aggregate {
  scope: AggregateScope;
  metric_type: { id: string; name: string; value_domain: ValueDomain };
  /** Set exactly for a colour kind. */
  colour: Colour | null;
  /** The active projects or products in the scope with no metric of the type. */
  without_metric: AggregateGap[];
}

export interface Derivation {
  kind: DerivationKind;
  /** Named and ordered by hand, or for an aggregate the metrics it finds now. */
  sources: DerivationSource[];
  aggregate: Aggregate | null;
}

export interface MetricDefinition extends MetricParent {
  id: string;
  team_id: string;
  /** The team that owns the metric: the board's own, unless it is inherited. */
  team: NamedTeam;
  /**
   * The board only inherits it: it is changed and recorded on its owning
   * team's board, and this board sets only its group, owner and hiding.
   */
  inherited: boolean;
  /** The metric type it follows, or none. */
  metric_type: LinkedMetricType | null;
  name: string;
  unit: string;
  decimals: number;
  /** Its type's when it is linked to one; a RAG metric always is. */
  value_domain: ValueDomain;
  /** Null exactly for a RAG metric. */
  direction: Direction | null;
  /** The board's group it sits in, or none: then it is shown among the ungrouped. */
  group: MetricGroup | null;
  /** Its place within its group, or among the ungrouped. */
  position: number;
  owner: Employee | null;
  retired: boolean;
  /** Still active and recorded, but the board shows no tile for it. */
  hidden: boolean;
  /** How its number is derived, or none. */
  derivation: Derivation | null;
}

/** A metric as the settings list it, with the threshold in force today. */
export interface Metric extends MetricDefinition {
  threshold: Threshold | null;
}

/** What every metric takes when created, linked to a type or not. */
interface MetricPlacementCreate {
  /** Placed last in this group, or last among the ungrouped when null. */
  group_id: string | null;
  owner_employee_id: string | null;
  /**
   * Hidden on the board as it arrives. Left out, a project's or product's
   * metric is hidden and any other is shown.
   */
  hidden?: boolean;
  /**
   * None when left out. On a change: left out leaves it alone, null removes
   * it, a derivation replaces it. Never given to a project's or product's metric.
   */
  derivation?: DerivationWrite | null;
  /** The team's project the metric belongs to; at most one of this and `product_id`. */
  project_id?: string | null;
  /** The team's product the metric belongs to. */
  product_id?: string | null;
}

interface MetricDefinitionCreate {
  name: string;
  unit: string;
  decimals: number;
  direction: Direction;
}

/** A metric with a definition of its own. */
export interface OwnMetricCreate extends MetricPlacementCreate, MetricDefinitionCreate {
  metric_type_id?: undefined;
}

/**
 * A metric linked to a metric type: the unit, decimals and direction are the
 * type's and must not be sent, and the name is the type's unless one is given.
 */
export interface LinkedMetricCreate extends MetricPlacementCreate {
  metric_type_id: string;
  name?: string;
  unit?: never;
  decimals?: never;
  direction?: never;
}

export type MetricCreate = OwnMetricCreate | LinkedMetricCreate;

/**
 * Another team's metric placed on this board, read-only. Only what the
 * receiving board sets: its group, hiding (shown when left out) and owner.
 */
export interface MetricInherit {
  metric_id: string;
  group_id?: string | null;
  hidden?: boolean;
  owner_employee_id?: string | null;
}

/**
 * A partial change: a key left out is left alone. The direction cannot change,
 * nor the project or product a metric belongs to.
 * A new `group_id` puts the metric last in that group; `null` ungroups it.
 */
export type MetricChange = Partial<
  Omit<MetricPlacementCreate, 'project_id' | 'product_id'> &
    Omit<MetricDefinitionCreate, 'direction'>
> & { retired?: boolean };

/**
 * A threshold version. A target value other than 0 takes `green_pct` and
 * `amber_pct`, tolerances in per cent of it, and no boundary. A target value
 * of 0 takes boundaries instead: `green` and `amber` for a one-sided metric,
 * the four `_lo` / `_hi` for a band.
 */
export interface ThresholdCreate {
  effective_from: string;
  reason: string;
  target_value: string;
  green_pct?: string;
  amber_pct?: string;
  green?: string;
  amber?: string;
  green_lo?: string;
  green_hi?: string;
  amber_lo?: string;
  amber_hi?: string;
}

/**
 * What is recorded for a metric at a meeting, sent whole every time: a number
 * and a colour set by hand, or for a RAG metric `rag` with both of them null.
 */
export interface MetricValueWrite {
  value: string | null;
  manual_status: Colour | null;
  rag?: Colour | null;
  comment: string | null;
  /** Only read for an administrator's correction at a frozen meeting. */
  reason?: string;
  /**
   * The inherited sources a derived aggregate read in the week before, as
   * deriving reported them. Left out, any stored ones are cleared.
   */
  fallback?: FallbackWrite[];
}

/** An inherited source read in the week before, as a write names it. */
export interface FallbackWrite {
  metric_id: string;
  /** The source's owning team's meeting its value was read at. */
  meeting_id: string;
}

/** An inherited source a saved number read in the week before: what, whose and from when. */
export interface Fallback {
  team: NamedTeam;
  metric: NamedMetric;
  meeting_id: string;
  date: string;
}

/** The owning team's meeting an inherited metric's value is read at. */
export interface ReadAt {
  meeting_id: string;
  date: string;
}

export interface MetricValue {
  metric_id: string;
  meeting_id: string;
  value: string | null;
  manual_status: Colour | null;
  rag: Colour | null;
  comment: string | null;
  status: Status;
  set_by_hand: boolean;
  recorded_by_email: string | null;
  recorded_by_display_name: string | null;
  recorded_at: string | null;
  /** The sources the number read in the week before, as it was saved. */
  fallback: Fallback[];
}

export interface SparklinePoint {
  meeting_id: string;
  date: string;
  value: string | null;
  rag: Colour | null;
  status: Status;
}

export interface BoardMetric {
  metric: MetricDefinition;
  threshold: Threshold | null;
  value: string | null;
  /** A RAG metric's value; its number, changes and threshold are then null. */
  rag: Colour | null;
  status: Status;
  set_by_hand: boolean;
  comment: string | null;
  manual_status: Colour | null;
  previous: string | null;
  change: string | null;
  /** A RAG metric's value at the team's previous meeting. */
  previous_rag: Colour | null;
  /** True or false for a one-sided or RAG metric; null for a band, or with no change. */
  improvement: boolean | null;
  /** The number at the team's meeting four meetings before this one, and the change since. */
  previous_4: string | null;
  change_4: string | null;
  previous_4_rag: Colour | null;
  improvement_4: boolean | null;
  sparkline: SparklinePoint[];
  /**
   * For an inherited metric, its owning team's meeting in this meeting's ISO
   * week, with or without a value; null if that team did not meet, and for
   * the board's own metric.
   */
  read_at: ReadAt | null;
  /** The sources the value read in the week before, as it was saved. */
  fallback: Fallback[];
}

export interface MissingMetric extends MetricParent {
  metric_id: string;
  name: string;
  owner: Employee | null;
}

export interface MeetingBoard {
  meeting: Meeting;
  editable: boolean;
  /** `owing` counts the people still owing a value or a pulse answer, each once. */
  completeness: { recorded: number; total: number; missing: MissingMetric[]; owing: number };
  metrics: BoardMetric[];
}

/** A number at one meeting of a source's team. */
export interface DerivedReading {
  meeting_id: string;
  date: string;
  value: string;
}

/**
 * A source as deriving read it: where, and the number found, and for a delta
 * the one before. A RAG source has its status and no number.
 */
export interface DerivedSource extends Omit<DerivedReading, 'value'> {
  value: string | null;
  rag: Colour | null;
  team: { id: string; name: string };
  metric: NamedMetric;
  previous: DerivedReading | null;
  /** The source's weight on a `weighted_mean`, null on any other kind. */
  weight: string | null;
  /**
   * An aggregate's inherited source read in the week before, for want of a
   * value in the meeting's week; `meeting_id` and `date` say where.
   */
  fallback: boolean;
}

/** A derived number and the numbers it was worked out from. Nothing is recorded. */
export interface DerivedValue {
  value: string;
  kind: DerivationKind;
  sources: DerivedSource[];
  aggregate: Aggregate | null;
}

export interface TrendPoint {
  meeting_id: string;
  date: string;
  value: string | null;
  rag: Colour | null;
  status: Status;
  set_by_hand: boolean;
  manual_status: Colour | null;
  comment: string | null;
  threshold: Threshold | null;
  /** As on a board's tile: an inherited metric's owning team's meeting that week. */
  read_at: ReadAt | null;
  fallback: Fallback[];
}

export interface Correction {
  id: string;
  meeting_id: string;
  old_value: string | null;
  old_manual_status: Colour | null;
  old_rag: Colour | null;
  old_comment: string | null;
  new_value: string | null;
  new_manual_status: Colour | null;
  new_rag: Colour | null;
  new_comment: string | null;
  reason: string;
  corrected_by_email: string;
  corrected_by_display_name: string;
  corrected_at: string;
}

export interface MetricTrend {
  metric: MetricDefinition;
  /** Every meeting of the team, earliest first. */
  points: TrendPoint[];
  /** Most recent first. */
  corrections: Correction[];
}

const enc = encodeURIComponent;

function metricsPath(teamId: string): string {
  return `/teams/${enc(teamId)}/metrics`;
}

export function getMetrics(teamId: string): Promise<Metric[]> {
  return request<Metric[]>(metricsPath(teamId));
}

export function addMetric(teamId: string, metric: MetricCreate): Promise<Metric> {
  return request<Metric>(metricsPath(teamId), { method: 'POST', body: JSON.stringify(metric) });
}

export function changeMetric(
  teamId: string,
  metricId: string,
  change: MetricChange,
): Promise<Metric> {
  return request<Metric>(`${metricsPath(teamId)}/${enc(metricId)}`, {
    method: 'PATCH',
    body: JSON.stringify(change),
  });
}

/**
 * Place another team's metric on the board, read-only. Refused with
 * `metric.not_found`, `metric_inherit.own_team`, `metric_inherit.duplicate`,
 * `metric_inherit.retired` or `metric_owner.not_member`.
 */
export function inheritMetric(teamId: string, body: MetricInherit): Promise<Metric> {
  return request<Metric>(`/teams/${enc(teamId)}/inherited-metrics`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * Delete a metric with no values, or stop inheriting one. Refused with
 * `metric.inherited_elsewhere` while another board inherits it.
 */
export function deleteMetric(teamId: string, metricId: string): Promise<void> {
  return request<void>(`${metricsPath(teamId)}/${enc(metricId)}`, { method: 'DELETE' });
}

/**
 * Detaches a metric from its metric type: the type's threshold history is
 * copied onto it, and from then on it is an ordinary metric of the board.
 */
export function detachMetric(teamId: string, metricId: string): Promise<Metric> {
  return request<Metric>(`${metricsPath(teamId)}/${enc(metricId)}/type`, { method: 'DELETE' });
}

function groupsPath(teamId: string): string {
  return `/teams/${enc(teamId)}/metric-groups`;
}

/** A board's groups in order, the empty ones included. */
export function getMetricGroups(teamId: string): Promise<MetricGroup[]> {
  return request<MetricGroup[]>(groupsPath(teamId));
}

export function addMetricGroup(teamId: string, name: string): Promise<MetricGroup> {
  return request<MetricGroup>(groupsPath(teamId), {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function renameMetricGroup(
  teamId: string,
  groupId: string,
  name: string,
): Promise<MetricGroup> {
  return request<MetricGroup>(`${groupsPath(teamId)}/${enc(groupId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });
}

/** Its metrics move, in order, after the board's ungrouped ones. */
export function deleteMetricGroup(teamId: string, groupId: string): Promise<void> {
  return request<void>(`${groupsPath(teamId)}/${enc(groupId)}`, { method: 'DELETE' });
}

/** Replace the board's whole arrangement; the response is not read. */
export function putMetricLayout(teamId: string, layout: MetricLayout): Promise<unknown> {
  return request<unknown>(`/teams/${enc(teamId)}/metric-layout`, {
    method: 'PUT',
    body: JSON.stringify(layout),
  });
}

export function getThresholds(teamId: string, metricId: string): Promise<Threshold[]> {
  return request<Threshold[]>(`${metricsPath(teamId)}/${enc(metricId)}/thresholds`);
}

export function addThreshold(
  teamId: string,
  metricId: string,
  threshold: ThresholdCreate,
): Promise<Threshold> {
  return request<Threshold>(`${metricsPath(teamId)}/${enc(metricId)}/thresholds`, {
    method: 'POST',
    body: JSON.stringify(threshold),
  });
}

export function getTrend(teamId: string, metricId: string): Promise<MetricTrend> {
  return request<MetricTrend>(`${metricsPath(teamId)}/${enc(metricId)}/trend`);
}

export function getBoard(teamId: string, meetingId: string): Promise<MeetingBoard> {
  return request<MeetingBoard>(`/teams/${enc(teamId)}/meetings/${enc(meetingId)}/board`);
}

/**
 * Work a derived metric's number out for a meeting. Refused with 409 and one
 * `derivation.source_missing` entry per missing source (`sources[i]`, or
 * `sources[<metric id>]` for an aggregate), with `derivation.no_sources` when
 * an aggregate finds none, or
 * `derivation.previous_missing` for a delta's previous meeting.
 */
export function getDerivedValue(
  teamId: string,
  meetingId: string,
  metricId: string,
): Promise<DerivedValue> {
  return request<DerivedValue>(
    `/teams/${enc(teamId)}/meetings/${enc(meetingId)}/metrics/${enc(metricId)}/derivation`,
  );
}

export function putValue(
  teamId: string,
  meetingId: string,
  metricId: string,
  write: MetricValueWrite,
): Promise<MetricValue> {
  return request<MetricValue>(
    `/teams/${enc(teamId)}/meetings/${enc(meetingId)}/values/${enc(metricId)}`,
    { method: 'PUT', body: JSON.stringify(write) },
  );
}
