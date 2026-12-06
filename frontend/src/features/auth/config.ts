/**
 * How the application talks to the identity broker.
 *
 * BMAPP is a public client: it holds no client secret, because anything given
 * to a single-page application ships inside the bundle. Authorization Code
 * with PKCE is what replaces the secret.
 */
import { UserManager, WebStorageStateStore, type UserManagerSettings } from 'oidc-client-ts';
import { brokerSettings } from '../../config/runtime';

/** Where the broker sends the browser back to after authenticating. */
export const CALLBACK_PATH = '/auth/callback';

/**
 * A store that keeps nothing.
 *
 * oidc-client-ts defaults to `sessionStorage`, which would leave the access
 * and refresh tokens readable by any script that reaches the page. The
 * specification requires that no token outlive the page, so the library is
 * given somewhere to put them that is forgotten on reload.
 *
 * It is for the tokens only. The state of a sign-in in progress cannot live
 * here: signing in is a full page navigation to the broker and back, which
 * forgets the page's memory, and the library would then refuse the response
 * for want of a matching state. See `buildSettings`.
 *
 * It implements the `Storage` interface the library expects, backed by a Map
 * rather than by the browser.
 */
export class InMemoryStorage implements Storage {
  private readonly entries = new Map<string, string>();

  get length(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }

  getItem(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.entries.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.entries.delete(key);
  }

  setItem(key: string, value: string): void {
    this.entries.set(key, value);
  }
}

export function buildSettings(origin: string = window.location.origin): UserManagerSettings {
  const store = new InMemoryStorage();
  const broker = brokerSettings();
  return {
    authority: broker.authority,
    client_id: broker.clientId,
    redirect_uri: `${origin}${CALLBACK_PATH}`,
    post_logout_redirect_uri: origin,
    response_type: 'code',
    scope: broker.scope,
    // Tokens are kept in memory only. The state parameter and PKCE verifier of
    // a sign-in in progress are not tokens and must survive the trip to the
    // broker, so they go to this tab's session storage; the library removes
    // them as soon as it reads the broker's response, accepted or not, and
    // sweeps abandoned ones when the next sign-in starts.
    userStore: new WebStorageStateStore({ store }),
    stateStore: new WebStorageStateStore({ store: window.sessionStorage }),
    // The library renews before expiry rather than after, so a request is
    // never sent with a token that has just died.
    automaticSilentRenew: true,
    accessTokenExpiringNotificationTimeInSeconds: 60,
    // The browser still holds the broker's own session cookie after a reload,
    // so the session can be restored without the person being asked again.
    monitorSession: false,
  };
}

export function createUserManager(): UserManager {
  return new UserManager(buildSettings());
}
