import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addMetricType,
  addMetricTypeThreshold,
  changeMetricType,
  deleteMetricType,
  getMetricTypes,
  getMetricTypeThresholds,
  type MetricType,
  type MetricTypeChange,
  type MetricTypeCreate,
} from '../../api/metricTypes';
import type { Threshold, ThresholdCreate } from '../../api/metrics';

export const METRIC_TYPES_QUERY_KEY = ['metricTypes'] as const;

/** The catalogue, by name, retired types included. */
export function useMetricTypes(enabled = true) {
  return useQuery<MetricType[]>({
    queryKey: METRIC_TYPES_QUERY_KEY,
    queryFn: getMetricTypes,
    enabled,
  });
}

export function useMetricTypeThresholds(typeId: string) {
  return useQuery<Threshold[]>({
    queryKey: [...METRIC_TYPES_QUERY_KEY, typeId, 'thresholds'],
    queryFn: () => getMetricTypeThresholds(typeId),
  });
}

/*
 * A catalogue write reaches every metric linked to the type - a new unit
 * shows on them, a back-dated threshold recolours them - so it refreshes
 * every team's metrics as well as the catalogue itself.
 */
function useCatalogueMutation<Variables, Result>(
  mutationFn: (variables: Variables) => Promise<Result>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: METRIC_TYPES_QUERY_KEY }),
        queryClient.invalidateQueries({
          predicate: ({ queryKey }) => queryKey[0] === 'teams' && queryKey[2] === 'metrics',
        }),
      ]),
  });
}

export function useAddMetricType() {
  return useCatalogueMutation((metricType: MetricTypeCreate) => addMetricType(metricType));
}

export function useChangeMetricType() {
  return useCatalogueMutation(({ typeId, change }: { typeId: string; change: MetricTypeChange }) =>
    changeMetricType(typeId, change),
  );
}

export function useDeleteMetricType() {
  return useCatalogueMutation((typeId: string) => deleteMetricType(typeId));
}

export function useAddMetricTypeThreshold() {
  return useCatalogueMutation(
    ({ typeId, threshold }: { typeId: string; threshold: ThresholdCreate }) =>
      addMetricTypeThreshold(typeId, threshold),
  );
}
