/**
 * Typed client for searching the recorded employees.
 *
 * Only people BMAPP has already recorded - assigned to a team, or named as a
 * project's manager or a product's owner - can be found; the search is a
 * suggestion while an email is typed and never restricts what is submitted.
 */
import { request } from './client';

/** A recorded employee offered while an email is typed. */
export interface EmployeeSuggestion {
  id: string;
  email: string;
  /** How the interface names the person; computed by the server. */
  display_name: string;
}

/** The fewest characters a search takes; the server refuses fewer. */
export const SEARCH_MIN_LENGTH = 2;

/** Up to ten employees whose email, name or surname contains `query`, by email. */
export function searchEmployees(query: string): Promise<EmployeeSuggestion[]> {
  return request<EmployeeSuggestion[]>(`/employees?q=${encodeURIComponent(query)}`);
}
