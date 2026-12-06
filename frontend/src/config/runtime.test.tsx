/**
 * Requirement: The broker settings are read when the page loads.
 * See specs/authentication/spec.md of add-runtime-frontend-config.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { brokerSettings } from './runtime';
import { buildSettings } from '../features/auth/config';

afterEach(() => {
  delete window.__BMAPP_CONFIG__;
  vi.unstubAllEnvs();
});

describe('the broker settings are read when the page loads', () => {
  it('The served configuration is used', () => {
    window.__BMAPP_CONFIG__ = {
      oidcAuthority: 'https://broker.example/realms/x',
      oidcClientId: 'bmapp-dev',
      oidcScope: 'openid email',
    };

    expect(brokerSettings()).toEqual({
      authority: 'https://broker.example/realms/x',
      clientId: 'bmapp-dev',
      scope: 'openid email',
    });
    const settings = buildSettings('https://bmapp.example');
    expect(settings.authority).toBe('https://broker.example/realms/x');
    expect(settings.client_id).toBe('bmapp-dev');
    expect(settings.scope).toBe('openid email');
  });

  it("The build's setting is used when none is served", () => {
    vi.stubEnv('VITE_OIDC_AUTHORITY', 'https://built-in.example');

    expect(brokerSettings().authority).toBe('https://built-in.example');
    expect(buildSettings('https://bmapp.example').authority).toBe('https://built-in.example');
  });

  it("A served setting overrides the build's", () => {
    vi.stubEnv('VITE_OIDC_AUTHORITY', 'https://built-in.example');
    window.__BMAPP_CONFIG__ = { oidcAuthority: 'https://served.example' };

    expect(brokerSettings().authority).toBe('https://served.example');
  });

  it('A blank served setting counts as absent', () => {
    vi.stubEnv('VITE_OIDC_SCOPE', 'openid profile');
    window.__BMAPP_CONFIG__ = { oidcScope: '   ', oidcClientId: '' };

    const settings = brokerSettings();
    expect(settings.scope).toBe('openid profile');
    expect(settings.clientId).toBe('bmapp');
  });

  it('Defaults apply when nothing is set', () => {
    expect(brokerSettings()).toEqual({
      authority: '',
      clientId: 'bmapp',
      scope: 'openid email profile offline_access',
    });
  });

  it('Development sign-in cannot be switched on by the configuration', async () => {
    // A served mode is not read at all: the application is built with the
    // development sign-in or without it.
    window.__BMAPP_CONFIG__ = { authMode: 'dev', devEmail: 'a@b.pl' } as never;
    vi.stubEnv('VITE_AUTH_MODE', '');

    const { App } = await import('../App');
    const { renderWithLanguage } = await import('../test/render');
    const { screen, waitFor } = await import('@testing-library/react');
    const stub = {
      getUser: async () => null,
      signinSilent: async () => {
        throw new Error('no session');
      },
      events: {
        addUserLoaded: () => {},
        removeUserLoaded: () => {},
        addSilentRenewError: () => {},
        removeSilentRenewError: () => {},
        addUserUnloaded: () => {},
        removeUserUnloaded: () => {},
      },
    } as never;

    await renderWithLanguage(<App userManager={stub} />, 'en', { auth: { email: null } });

    // The broker provider is in charge: the signed-out panel, never the
    // development login window.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Signed out' })).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
