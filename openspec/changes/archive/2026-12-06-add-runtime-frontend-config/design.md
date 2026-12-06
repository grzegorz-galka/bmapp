# Design

## Context

- `buildSettings` (`src/features/auth/config.ts`) reads `VITE_OIDC_AUTHORITY`,
  `VITE_OIDC_CLIENT_ID` and `VITE_OIDC_SCOPE`. Vite replaces each with a literal
  at build time, so the bundle names one broker.
- `frontend/Dockerfile.openshift` passes them as build arguments, which the
  deployment's build script fills per environment.
- Other `import.meta.env` uses: `VITE_API_BASE_URL` (`api/client.ts`,
  `api/auth.ts`), `VITE_AUTH_MODE` (`App.tsx`), `VITE_DEV_EMAIL`
  (`DevAuthProvider.tsx`).
- The UBI nginx image serves `/opt/app-root/src` and runs under an arbitrary UID.

## Goals / Non-Goals

**Goals:** one frontend image for every environment; the three broker settings
set per environment at deploy time; local development and the Railway demo
unchanged.

**Non-Goals:** making `VITE_AUTH_MODE` or `VITE_DEV_EMAIL` runtime settings;
templating at container start (envsubst, an entrypoint); a generic
configuration system; changing the backend.

## Decisions

1. **A static `config.js`, loaded by a classic `<script>` before the module
   bundle.** It assigns `window.__BMAPP_CONFIG__`. `index.html` gets
   `<script src="/config.js"></script>` ahead of the module script, so the
   value exists when the bundle runs. In development Vite serves
   `public/config.js`, which assigns an empty object.
   - *Alternative: fetch `/config.json` before rendering.* Rejected: it makes
     startup asynchronous and every consumer wait for it.
   - *Alternative: environment variables rendered into the file by an
     entrypoint (envsubst).* Rejected: the UBI image's entrypoint is not ours to
     extend, and a ConfigMap already is the deployment's way to set values.
2. **The ConfigMap is the file.** The overlay's ConfigMap has one key,
   `config.js`, mounted with `subPath` at `/opt/app-root/src/config.js`. No
   templating, no start-up step, nothing to write at runtime, so the arbitrary
   UID needs no write access.
3. **One module reads the settings.** `src/config/runtime.ts` exports
   `brokerSettings()` returning `{ authority, clientId, scope }` with the
   precedence: non-blank `window.__BMAPP_CONFIG__` value, else the `VITE_*`
   variable, else the default (`bmapp`, `openid email profile offline_access`,
   authority empty). `buildSettings` calls it. Read when `buildSettings` runs,
   not at import, so a test can set the window value first.
4. **`VITE_AUTH_MODE` stays build-time.** A deployed build has no broker-less
   path today because the image is simply built without it. A runtime switch
   would let a ConfigMap offer the development login window in a deployed
   environment. The backend would still refuse the token, but the property
   "the code for it is not there" is worth keeping. `VITE_DEV_EMAIL` goes with
   it. `VITE_API_BASE_URL` stays build-time: every deployment uses the
   same-origin `/api` that nginx proxies, and only the Railway demo differs.
5. **No caching of `/config.js`.** `location = /config.js` in
   `nginx.openshift.conf` sends `Cache-Control: no-store`; every other static
   file keeps its rules. A pod restart on a ConfigMap change (hash suffix from
   kustomize) keeps bundle and file together.
6. **An empty `config.js` ships in the image.** Without it a container with no
   ConfigMap would answer `/config.js` with the SPA fallback (HTML), which the
   browser would fail to parse as a script.

7. **A missing address is reported on the signed-out panel.** `AuthState` gains
   `configured: boolean`. `AuthProvider` sets it to whether `brokerSettings()`
   returns a non-blank authority; `DevAuthProvider` sets it to `true`, since its
   sign-in has its own window and no broker. `SignedOutPanel` shows a line,
   `auth.notConfigured`, and no button when `configured` is false. The title
   stays "Signed out" / *Wylogowano*; the body line is added under it, in both
   catalogues.
   - *Alternative: fail at start-up with an error page.* Rejected: the routes
     and the language toggle would disappear with it, and the panel already is
     where a person who cannot sign in lands.
   - *Alternative: keep the button and show the error after it is pressed.*
     Rejected: it sends the person to a request that is known to fail.

8. **The OpenShift Dockerfiles carry no organization's infrastructure.** Each
   base image is an `ARG` used in `FROM`, defaulting to the public UBI 9 image
   (`registry.access.redhat.com/ubi9/python-314`, `nodejs-24`, `nginx-126`) and
   `ghcr.io/astral-sh/uv`. The Python index is `PYPI_INDEX_URL` (default
   pypi.org); credentials and a CA come in as optional BuildKit secrets
   (`netrc`, `npmrc`, `ca`) that are used only when present and never reach a
   layer. A private deployment keeps its registry, mirror and CA in its own
   repository and passes them at build time.
   - *Alternative: keep the internal registry names in the Dockerfiles.*
     Rejected: this repository is public, and every other deployment would have
     to edit them.
   - The backend image always installs from `uv export --require-hashes`, even
     against pypi.org: one install path, and the lockfile's hashes hold against
     any mirror.

## Risks / Trade-offs

- A deployment with no ConfigMap and no build-time authority cannot sign in;
  the panel now says why, so the cause is visible at the first page load.
- `subPath` mounts do not follow ConfigMap updates in a running pod. That is
  intended here: the hash suffix replaces the pods instead.
