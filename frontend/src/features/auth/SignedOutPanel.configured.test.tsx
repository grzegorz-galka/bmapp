/**
 * Requirement: A deployment with no broker address says so.
 * See specs/authentication/spec.md of add-runtime-frontend-config.
 */
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { SignedOutPanel } from './SignedOutPanel';
import { AuthContext, type AuthState } from './AuthProvider';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';

async function show(configured: boolean, language: Language = 'en') {
  const session: AuthState = {
    status: 'signedOut',
    email: null,
    configured,
    signIn: async () => {},
    signOut: async () => {},
  };
  await renderWithLanguage(
    <AuthContext.Provider value={session}>
      <SignedOutPanel />
    </AuthContext.Provider>,
    language,
    { auth: { email: null } },
  );
}

describe('a deployment with no broker address says so', () => {
  it('No broker address is configured', async () => {
    await show(false);

    expect(screen.getByText(en.auth.notConfigured)).toBeTruthy();
    expect(screen.queryByRole('button', { name: en.auth.signIn })).toBeNull();
  });

  it('A broker address is configured', async () => {
    await show(true);

    expect(screen.getByRole('button', { name: en.auth.signIn })).toBeTruthy();
    expect(screen.queryByText(en.auth.notConfigured)).toBeNull();
  });

  it('The message is in the active language', async () => {
    await show(false, 'pl');

    expect(screen.getByText(pl.auth.notConfigured)).toBeTruthy();
    expect(pl.auth.notConfigured).not.toBe(en.auth.notConfigured);
  });
});
