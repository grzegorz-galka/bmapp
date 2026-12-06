/**
 * The identity broker's settings, as the page was deployed.
 *
 * One built application serves every environment, so the broker's address, the
 * client id and the scope are not baked into the bundle. The web server serves
 * `/config.js`, which index.html loads ahead of the bundle and which assigns
 * `window.__BMAPP_CONFIG__`; in OpenShift that file is a ConfigMap.
 *
 * Per setting, a served value that is not blank wins, then the `VITE_*`
 * variable the bundle was built with (local development and the Railway demo),
 * then the default. Whether development sign-in is offered is deliberately not
 * read from here: see `VITE_AUTH_MODE` in App.tsx.
 */

interface ServedConfig {
  oidcAuthority?: unknown;
  oidcClientId?: unknown;
  oidcScope?: unknown;
}

declare global {
  interface Window {
    __BMAPP_CONFIG__?: ServedConfig;
  }
}

export interface BrokerSettings {
  authority: string;
  clientId: string;
  scope: string;
}

export const DEFAULT_CLIENT_ID = 'bmapp';
export const DEFAULT_SCOPE = 'openid email profile offline_access';

/** The first value that is a non-blank string, trimmed; otherwise an empty string. */
function firstSet(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim() !== '') return candidate.trim();
  }
  return '';
}

/** Read when asked, not at import, so a test can set the served values first. */
export function brokerSettings(): BrokerSettings {
  const served = window.__BMAPP_CONFIG__ ?? {};
  return {
    authority: firstSet(served.oidcAuthority, import.meta.env.VITE_OIDC_AUTHORITY),
    clientId:
      firstSet(served.oidcClientId, import.meta.env.VITE_OIDC_CLIENT_ID) || DEFAULT_CLIENT_ID,
    scope: firstSet(served.oidcScope, import.meta.env.VITE_OIDC_SCOPE) || DEFAULT_SCOPE,
  };
}
