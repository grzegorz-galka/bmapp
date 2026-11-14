/** The client for the employee search: its path and how the query is encoded. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { searchEmployees } from './employees';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fetchMock.mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify([{ id: 'e-1', email: 'jan@example.com', display_name: 'Jan' }]), {
        status: 200,
      }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the employee search client', () => {
  it('asks for the employees matching the query and returns them', async () => {
    const found = await searchEmployees('kowal');

    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit | undefined];
    expect(url).toBe('/api/employees?q=kowal');
    expect(init?.method ?? 'GET').toBe('GET');
    expect(found).toEqual([{ id: 'e-1', email: 'jan@example.com', display_name: 'Jan' }]);
  });

  it('encodes the query, so an address or a space travels intact', async () => {
    await searchEmployees('jan kow+a@b&c');

    const [url] = fetchMock.mock.calls.at(-1) as [string];
    expect(url).toBe('/api/employees?q=jan%20kow%2Ba%40b%26c');
  });
});
