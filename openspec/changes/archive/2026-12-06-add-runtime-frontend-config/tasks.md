# Tasks

Every scenario in the delta spec maps onto one named test, given in the task
that implements it. Frontend tests use `describe('<requirement>')` and
`it('<Scenario>')`. Deployment steps that cannot be a unit test are verified by
the command given.

## 1. The settings module

- [x] 1.1 Add `public/config.js` assigning an empty `window.__BMAPP_CONFIG__`,
  and `<script src="/config.js"></script>` before the module script in
  `index.html` (design 1, 6).
- [x] 1.2 Add `src/config/runtime.ts` with `brokerSettings()` and the
  precedence of design 3, typed for `window.__BMAPP_CONFIG__`.
  - Tests, in `src/config/runtime.test.tsx`,
    `describe('the broker settings are read when the page loads')`:
    `it('The served configuration is used')`,
    `it("The build's setting is used when none is served")`,
    `it("A served setting overrides the build's")`,
    `it('A blank served setting counts as absent')`,
    `it('Defaults apply when nothing is set')`.
- [x] 1.3 Make `buildSettings` (`src/features/auth/config.ts`) take the three
  values from `brokerSettings()`.
  - Test: `it('Development sign-in cannot be switched on by the configuration')`
    in `src/config/runtime.test.tsx`: a served `authMode: 'dev'`
    leaves the broker provider in place.
  - Verify: `npm run test`, `npm run lint && npm run typecheck`.

- [x] 1.4 `AuthState.configured` (design 7): `AuthProvider` from
  `brokerSettings().authority`, `DevAuthProvider` as `true`; `SignedOutPanel`
  shows `auth.notConfigured` and no button when it is false. Add the key to
  `src/i18n/en.ts` ("Sign-in is not configured for this environment. Ask the
  administrator.") and `pl.ts` ("Logowanie nie jest skonfigurowane dla tego
  środowiska. Skontaktuj się z administratorem.").
  - Tests, in `SignedOutPanel.configured.test.tsx`,
    `describe('a deployment with no broker address says so')`:
    `it('No broker address is configured')`,
    `it('A broker address is configured')`,
    `it('The message is in the active language')`.

## 2. Image

- [x] 2.1 `frontend/Dockerfile.openshift`: remove `ARG VITE_OIDC_AUTHORITY`,
  `VITE_OIDC_CLIENT_ID` and `VITE_OIDC_SCOPE`; copy the built `config.js` as it
  is (the empty one).
- [x] 2.2 `nginx.openshift.conf`: add `location = /config.js` with
  `Cache-Control: no-store` (design 5).
  - Verify (container, arbitrary UID): `curl -sI /config.js` shows `no-store`;
    with a file mounted over it, `curl /config.js` returns the mounted content;
    a built bundle contains no broker address.

## 3. Deployment (manifests outside this repository)

- [x] 3.1 The frontend Deployment mounts a ConfigMap, key `config.js`, at
  `/opt/app-root/src/config.js` with `subPath`.
- [x] 3.2 Each environment generates that ConfigMap with a hash suffix, so a
  change restarts the pods; the image build drops the OIDC build arguments.
  - Verify: the rendered manifests show the generated ConfigMap and a
    Deployment volume referencing its hashed name; sign in with the one image;
    the same image digest is accepted by a second environment.
- [x] 3.3 Make both `Dockerfile.openshift` generic (design 8): base images,
  `PYPI_INDEX_URL` and optional `netrc` / `npmrc` / `ca` secrets as build
  inputs with public defaults.
  - Verify: both images build with no build arguments and no secrets.

## 4. Documentation

- [x] 4.1 `README.md` (identity section and the Railway note about `VITE_*`),
  `.env.example` (`config.js` and the precedence) and `CLAUDE.md` (the
  authentication paragraph).

## 5. Finish

- [x] 5.1 `npm run lint && npm run typecheck && npm run test`; backend suite
  untouched.
