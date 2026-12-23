import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getBoard,
  getDerivedValue,
  putValue,
  type DerivedValue,
  type MeetingBoard,
  type MetricValueWrite,
} from '../../api/metrics';
import { boardQueryKey, metricsQueryKey } from '../metrics/useMetrics';

/** A team's board at one meeting. */
export function useBoard(teamId: string, meetingId: string | undefined) {
  return useQuery<MeetingBoard>({
    queryKey: boardQueryKey(teamId, meetingId ?? ''),
    queryFn: () => getBoard(teamId, meetingId ?? ''),
    enabled: meetingId !== undefined,
  });
}

/**
 * Record one metric's value at a meeting. Refetches everything under the
 * team's metrics: the board's completeness and changes, the next meeting's
 * "previous", and the metric's trend all read this value.
 */
export function useRecordValue(teamId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ metricId, write }: { metricId: string; write: MetricValueWrite }) =>
      putValue(teamId, meetingId, metricId, write),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: metricsQueryKey(teamId) }),
  });
}

/** Under the team's metrics, so recording any value asks again. */
function derivationQueryKey(teamId: string, meetingId: string, metricId: string) {
  return [...metricsQueryKey(teamId), metricId, 'derivation', meetingId];
}

/**
 * Work a derived metric's number out at a meeting. A read that records
 * nothing, asked for on demand, so a mutation rather than a cached query: the
 * sources may have changed since the last time, and nothing should be reused.
 *
 * The answer is newer than what `useDerivation` holds, so it replaces it: a row
 * must not compare its number with sources older than the ones just derived from.
 */
export function useDeriveValue(teamId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (metricId: string) => getDerivedValue(teamId, meetingId, metricId),
    onSuccess: (derived, metricId) => {
      queryClient.setQueryData(derivationQueryKey(teamId, meetingId, metricId), derived);
    },
    // Not awaited: the refusal is shown at once, whatever the query then answers.
    onError: (_error, metricId) => {
      void queryClient.resetQueries({
        queryKey: derivationQueryKey(teamId, meetingId, metricId),
      });
    },
  });
}

/**
 * A derived metric's number worked out again at a meeting, to explain where a
 * recorded value comes from. A cached query, asked for only once `enabled`:
 * the detail's sources section opens it, and reopening it reuses the answer.
 * The recording view asks too, for an aggregate with a number recorded.
 */
export function useDerivation(
  teamId: string,
  meetingId: string,
  metricId: string,
  enabled: boolean,
) {
  return useQuery<DerivedValue>({
    queryKey: derivationQueryKey(teamId, meetingId, metricId),
    queryFn: () => getDerivedValue(teamId, meetingId, metricId),
    enabled,
    // A refusal (a source with no number) is an answer, not a failure to retry.
    retry: false,
  });
}
