/**
 * The email field's suggestions, from "Email fields suggest recorded
 * employees" in specs/team-membership.
 */
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmailInput } from './EmailInput';
import { renderWithLanguage } from '../test/render';

const PEOPLE = [
  { id: 'e-jan', email: 'jan.kowalski@example.com', display_name: 'Jan Kowalski' },
  { id: 'e-janina', email: 'janina.nowak@example.com', display_name: 'Janina Nowak' },
];

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fetchMock.mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify(PEOPLE), { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function Field({ exclude }: { exclude?: string[] }) {
  const [value, setValue] = useState('');
  return (
    <>
      <label htmlFor="email">Email</label>
      <EmailInput
        id="email"
        value={value}
        exclude={exclude}
        onChange={(event) => setValue(event.target.value)}
      />
    </>
  );
}

function searches(): string[] {
  return (fetchMock.mock.calls as [string][]).map(([url]) => url);
}

function offered(): [string, string][] {
  return [...document.querySelectorAll('#email-suggestions option')].map((option) => [
    option.getAttribute('value') ?? '',
    option.textContent ?? '',
  ]);
}

describe('an email field with suggestions', () => {
  it('Nothing is suggested for one character', async () => {
    await renderWithLanguage(<Field />, 'en');

    await userEvent.type(screen.getByLabelText('Email'), 'j');
    // Longer than the pause before a search, so one would have been made by now.
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(searches()).toEqual([]);
    expect(offered()).toEqual([]);
  });

  it('offers the employees found, each email labelled by display name', async () => {
    await renderWithLanguage(<Field />, 'en');

    await userEvent.type(screen.getByLabelText('Email'), 'jan');

    await waitFor(() =>
      expect(offered()).toEqual([
        ['jan.kowalski@example.com', 'Jan Kowalski'],
        ['janina.nowak@example.com', 'Janina Nowak'],
      ]),
    );
    // Typing pauses once, so one search is made for what was typed by then.
    expect(searches()).toEqual(['/api/employees?q=jan']);
    expect(screen.getByLabelText('Email')).toHaveAttribute('list', 'email-suggestions');
  });

  it('leaves out the people it is told to', async () => {
    await renderWithLanguage(<Field exclude={['Jan.Kowalski@example.com']} />, 'en');

    await userEvent.type(screen.getByLabelText('Email'), 'jan');

    await waitFor(() => expect(offered()).toEqual([['janina.nowak@example.com', 'Janina Nowak']]));
  });

  it('keeps whatever is typed, suggested or not', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify([]), { status: 200 })),
    );
    await renderWithLanguage(<Field />, 'en');
    const field = screen.getByLabelText('Email');

    await userEvent.type(field, 'new.person@example.com');

    await waitFor(() => expect(searches().length).toBeGreaterThan(0));
    expect(field).toHaveValue('new.person@example.com');
    expect(field).toHaveAttribute('type', 'email');
    expect(offered()).toEqual([]);
  });
});
