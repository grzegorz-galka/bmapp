/**
 * Typed client for the company-wide catalogue of metric types.
 *
 * A metric type is a standard definition - name, unit, decimals, direction and
 * a threshold history - kept once by an administrator. A board's own metric
 * may be created linked to one: it then takes the type's unit, decimals and
 * direction and is judged by the type's thresholds until it is detached.
 * Anyone signed in may read the catalogue; only an administrator may write to it.
 */
import { request } from './client';
import type { Direction, Threshold, ThresholdCreate } from './metrics';

export interface MetricType {
  id: string;
  name: string;
  unit: string;
  decimals: number;
  direction: Direction;
  retired: boolean;
  /** The version in force today, or none. */
  threshold: Threshold | null;
  /** How many metrics are linked to it, retired ones included. */
  linked_metrics: number;
}

export interface MetricTypeCreate {
  name: string;
  unit: string;
  decimals: number;
  direction: Direction;
}

/** A partial change: a key left out is left alone. The direction cannot change. */
export type MetricTypeChange = Partial<Omit<MetricTypeCreate, 'direction'>> & {
  retired?: boolean;
};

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
