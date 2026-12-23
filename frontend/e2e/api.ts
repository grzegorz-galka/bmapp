/**
 * Setting a scene through the API, for steps that are not what a spec proves.
 *
 * Signed in through the backend's development login, as the browser is, so
 * the same guards are crossed.
 */
import { expect, type APIRequestContext } from '@playwright/test';
import { devSignIn } from './auth';

export async function apiAs(request: APIRequestContext, email: string) {
  const token = await devSignIn(request, email);
  const headers = { Authorization: `Bearer ${token}` };

  async function call<T>(method: 'get' | 'post' | 'put', path: string, data?: unknown) {
    const response = await request[method](`/api${path}`, { headers, data });
    expect(response.ok(), `${method.toUpperCase()} ${path}: ${await response.text()}`).toBe(true);
    return (await response.json()) as T;
  }

  return {
    registerTeam: (name: string, leaderEmail: string) =>
      call<{ id: string }>('post', '/teams', { name, leader_email: leaderEmail }),
    addMember: (teamId: string, memberEmail: string) =>
      call('post', `/teams/${teamId}/members`, { email: memberEmail }),
    team: (teamId: string) =>
      call<{ members: { employee_id: string; email: string }[] }>('get', `/teams/${teamId}`),
    /** The leader's call: the ISO weekday (Monday 1) and start time a team meets. */
    setSchedule: (teamId: string, weekday: number, time: string) =>
      call('put', `/teams/${teamId}/schedule`, { weekday, time }),
    openMeeting: (teamId: string, date: string) =>
      call<{ id: string }>('post', `/teams/${teamId}/meetings`, { date, time: '13:00' }),
    /** A group of the board's own, after its other groups. */
    addGroup: (teamId: string, name: string) =>
      call<{ id: string }>('post', `/teams/${teamId}/metric-groups`, { name }),
    addMetric: (teamId: string, metric: Record<string, unknown>) =>
      call<{ id: string }>('post', `/teams/${teamId}/metrics`, metric),
    addThreshold: (teamId: string, metricId: string, threshold: Record<string, unknown>) =>
      call('post', `/teams/${teamId}/metrics/${metricId}/thresholds`, threshold),
    /** `reason` makes it an administrator's correction, for a frozen meeting. */
    recordValue: (
      teamId: string,
      meetingId: string,
      metricId: string,
      value: string,
      reason?: string,
    ) =>
      call('put', `/teams/${teamId}/meetings/${meetingId}/values/${metricId}`, {
        value,
        manual_status: null,
        comment: null,
        reason,
      }),
    /** A RAG metric's status; red and amber need the comment. */
    recordRag: (
      teamId: string,
      meetingId: string,
      metricId: string,
      rag: 'red' | 'amber' | 'green',
      comment?: string,
    ) =>
      call('put', `/teams/${teamId}/meetings/${meetingId}/values/${metricId}`, {
        value: null,
        manual_status: null,
        rag,
        comment: comment ?? null,
      }),
    metricTypes: () => call<{ id: string; name: string }[]>('get', '/metric-types'),
    /** An administrator's call: a metric type in the company-wide catalogue. */
    addMetricType: (metricType: Record<string, unknown>) =>
      call<{ id: string; name: string }>('post', '/metric-types', metricType),
    addProject: (teamId: string, project: Record<string, unknown>) =>
      call<{ id: string; code: string }>('post', `/teams/${teamId}/projects`, project),
    raiseProblem: (teamId: string, problem: Record<string, unknown>) =>
      call<{ id: string }>('post', `/teams/${teamId}/problems`, problem),
    raiseTask: (teamId: string, task: Record<string, unknown>) =>
      call<{ id: string }>('post', `/teams/${teamId}/tasks`, task),
    /** The signed-in member's own pulse answer; texts left out are blank. */
    answerPulse: (
      teamId: string,
      meetingId: string,
      answer: { rating: number; positive?: string; negative?: string; better?: string },
    ) => call('put', `/teams/${teamId}/meetings/${meetingId}/pulse/me`, answer),
  };
}

/** A date some days from another, as the API writes dates. */
export function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** The ISO weekday of a date, Monday 1 through Sunday 7, as a schedule takes it. */
export function isoWeekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

export function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}
