import { useEffect, useState, type InputHTMLAttributes } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SEARCH_MIN_LENGTH, searchEmployees } from '../api/employees';

/** How long typing must pause before a search is made. */
const DEBOUNCE_MS = 250;

/**
 * An email field that suggests the employees BMAPP has recorded.
 *
 * The suggestions are a native `<datalist>`: the browser offers them, and the
 * field keeps whatever is typed, so an address nobody has used yet is still
 * entered and submitted as before. Nothing is searched before the second
 * character. `exclude` leaves people out by email, such as a team's members
 * when adding one.
 */
export function EmailInput({
  id,
  value,
  exclude = [],
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'list' | 'value'> & {
  id: string;
  value: string;
  exclude?: readonly string[];
}) {
  const query = useDebounced(value.trim(), DEBOUNCE_MS);
  const suggestions = useEmployeeSearch(query);
  const excluded = new Set(exclude.map((email) => email.toLowerCase()));
  const offered = (suggestions.data ?? []).filter((person) => !excluded.has(person.email));
  const listId = `${id}-suggestions`;

  return (
    <>
      {/* Off, so the browser's own history does not mix into the employees offered. */}
      <input autoComplete="off" {...input} id={id} type="email" value={value} list={listId} />
      <datalist id={listId}>
        {offered.map((person) => (
          <option key={person.id} value={person.email}>
            {person.display_name}
          </option>
        ))}
      </datalist>
    </>
  );
}

/** The recorded employees matching `query`, searched from its second character. */
function useEmployeeSearch(query: string) {
  return useQuery({
    queryKey: ['employees', 'search', query.toLowerCase()],
    queryFn: () => searchEmployees(query),
    enabled: query.length >= SEARCH_MIN_LENGTH,
    // Retyping the same letters reuses what was found a moment ago.
    staleTime: 60_000,
  });
}

/** `value`, once it has stopped changing for `delay` milliseconds. */
function useDebounced(value: string, delay: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
