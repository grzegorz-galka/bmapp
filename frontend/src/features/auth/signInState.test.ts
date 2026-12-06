/**
 * Requirement: A person signs in through the identity broker.
 *
 * The state of a sign-in has to outlive the page: signing in sends the browser
 * to the broker and back, which forgets the page's memory. Each test therefore
 * completes a sign-in with a second UserManager built from fresh settings, as
 * the page loaded on return does.
 *
 * oidc-client-ts 3.5.0 (checked in node_modules): `processSigninResponse` removes
 * the stored state when it reads the response, before validating it, and
 * `createSigninRequest` sweeps states older than `staleStateAgeInSeconds`.
 */
import { OidcClient, UserManager, type UserManagerSettings } from 'oidc-client-ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALLBACK_PATH, buildSettings } from './config';

const ORIGIN = 'https://bmapp.example';
const AUTHORITY = 'https://broker.example/realms/test';

function settings(): UserManagerSettings {
  return {
    ...buildSettings(ORIGIN),
    authority: AUTHORITY,
    client_id: 'bmapp',
    automaticSilentRenew: false,
    // Given, so no discovery request is made.
    metadata: {
      issuer: AUTHORITY,
      authorization_endpoint: `${AUTHORITY}/auth`,
      token_endpoint: `${AUTHORITY}/token`,
      jwks_uri: `${AUTHORITY}/certs`,
    },
  };
}

function base64Url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** The token response a broker would send for the sign-in that carried `nonce`. */
function tokenResponse(nonce: string | null): Response {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: AUTHORITY,
    sub: 'user-1',
    aud: 'bmapp',
    exp: now + 600,
    iat: now,
    email: 'jan.kowalski@example.com',
    ...(nonce ? { nonce } : {}),
  };
  const idToken = `${base64Url({ alg: 'none', typ: 'JWT' })}.${base64Url(claims)}.`;
  return new Response(
    JSON.stringify({
      access_token: 'an-access-token',
      token_type: 'Bearer',
      expires_in: 300,
      id_token: idToken,
      scope: 'openid email profile',
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

async function startSignIn(): Promise<{ state: string; nonce: string | null }> {
  // The request `signinRedirect` would navigate to, built without navigating.
  const request = await new OidcClient(settings()).createSigninRequest({
    request_type: 'si:r',
  });
  const url = new URL(request.url);
  return { state: url.searchParams.get('state') ?? '', nonce: url.searchParams.get('nonce') };
}

function returnedFromBroker(params: Record<string, string>): string {
  return `${ORIGIN}${CALLBACK_PATH}?${new URLSearchParams(params)}`;
}

function storedKeys(): string[] {
  return Object.keys(window.sessionStorage);
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe('a person signs in through the identity broker', () => {
  it('The sign-in survives the trip to the broker', async () => {
    const { state, nonce } = await startSignIn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => tokenResponse(nonce)),
    );

    // A new manager: the page that started the sign-in is gone.
    const user = await new UserManager(settings()).signinCallback(
      returnedFromBroker({ code: 'a-code', state }),
    );

    expect(user?.access_token).toBe('an-access-token');
    expect(user?.profile.email).toBe('jan.kowalski@example.com');
  });

  it("The sign-in's state is removed once its response is read", async () => {
    // Accepted.
    const accepted = await startSignIn();
    expect(storedKeys().length).toBeGreaterThan(0);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => tokenResponse(accepted.nonce)),
    );
    await new UserManager(settings()).signinCallback(
      returnedFromBroker({ code: 'a-code', state: accepted.state }),
    );
    expect(storedKeys()).toEqual([]);

    // Refused by the broker.
    const refused = await startSignIn();
    await expect(
      new UserManager(settings()).signinCallback(
        returnedFromBroker({ error: 'access_denied', state: refused.state }),
      ),
    ).rejects.toThrow();
    expect(storedKeys()).toEqual([]);

    // Never a token in storage, whichever way it went.
    expect(JSON.stringify({ ...window.sessionStorage, ...window.localStorage })).not.toContain(
      'an-access-token',
    );
  });

  it('A returning response that does not match the request is refused', async () => {
    await startSignIn();
    const fetchMock = vi.fn(async () => tokenResponse(null));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      new UserManager(settings()).signinCallback(
        returnedFromBroker({ code: 'a-code', state: 'not-the-state-we-sent' }),
      ),
    ).rejects.toThrow(/state/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
