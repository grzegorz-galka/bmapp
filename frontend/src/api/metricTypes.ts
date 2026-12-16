/**
 * Typed client for the company-wide catalogue of metric types.
 *
 * A metric type is a standard definition - name, unit, decimals, direction and
 * a threshold history - kept once by an administrator. A board's own metric
 * may be created linked to one: it then takes the type's unit, decimals and
 * direction and is judged by the type's thresholds until it is detached. A RAG
 * type has a name and what its colours mean instead, and its metrics stay linked.
 * Anyone signed in may read the catalogue; only an administrator may write to it.
 */
import { request } from './client';
import type { ColourMeanings, Direction, Threshold, ThresholdCreate, ValueDomain } from './metrics';

export interface MetricType extends ColourMeanings {
  id: string;
  name: string;
  unit: string;
  decimals: number;
  value_domain: ValueDomain;
  /** Null exactly for a RAG type. */
  direction: Direction | null;
  retired: boolean;
  /** The version in force today, or none. */
  threshold: Threshold | null;
  /** How many metrics are linked to it, retired ones included. */
  linked_metrics: number;
}

/** A type whose metrics hold numbers. */
export interface NumberTypeCreate {
  name: string;
  unit: string;
  decimals: number;
  direction: Direction;
}

/** A RAG type: no unit, decimals or direction may be sent. */
export interface RagTypeCreate extends Partial<ColourMeanings> {
  value_domain: 'rag';
  name: string;
}

export type MetricTypeCreate = NumberTypeCreate | RagTypeCreate;

/**
 * A partial change: a key left out is left alone. Neither the direction nor the
 * value domain can change. A RAG type takes meanings and no unit or decimals, a
 * number type the reverse; a null or blank meaning clears it.
 */
export type MetricTypeChange = Partial<
  Omit<NumberTypeCreate, 'direction'> & ColourMeanings & { retired: boolean }
>;

const PATH = '/metric-types';
const enc = encodeURIComponent;

export function getMetricTypes(): Promise<MetricType[]> {
  return request<MetricType[]>(PATH);
}

export function addMetricType(metricType: MetricTypeCreate): Promise<MetricType> {
  return request<MetricType>(PATH, { method: 'POST', body: JSON.stringify(metricType) });
}

export function changeMetricType(typeId: string, change: MetricTypeChange): Promise<MetricType> {
  return request<MetricType>(`${PATH}/${enc(typeId)}`, {
    method: 'PATCH',
    body: JSON.stringify(change),
  });
}

export function deleteMetricType(typeId: string): Promise<void> {
  return request<void>(`${PATH}/${enc(typeId)}`, { method: 'DELETE' });
}

export function getMetricTypeThresholds(typeId: string): Promise<Threshold[]> {
  return request<Threshold[]>(`${PATH}/${enc(typeId)}/thresholds`);
}

export function addMetricTypeThreshold(
  typeId: string,
  threshold: ThresholdCreate,
): Promise<Threshold> {
  return request<Threshold>(`${PATH}/${enc(typeId)}/thresholds`, {
    method: 'POST',
    body: JSON.stringify(threshold),
  });
}
