# Proposal

## Why

The frontend reads the identity broker's address, its client id and the scope it
asks for from `VITE_OIDC_*` variables, which Vite inlines into the JavaScript
bundle when the image is built. An image therefore works against one broker
only: a test environment may use one broker (say Keycloak) and production
another, so each environment needs its own build. What was tested in one environment is
not what is deployed to the next.

The backend already takes all of this from its environment. Only the frontend
ties an image to an environment.

## What Changes

- **The broker settings are read when the page loads.** The authority, the
  client id and the scope come from a small `config.js` the web server serves
  beside the bundle, loaded before it. In OpenShift the file is a ConfigMap
  mounted into the container, so one image is deployed to every environment and
  only the ConfigMap differs.
- **Order of precedence per setting:** the value in `config.js`, else the
  `VITE_*` variable the bundle was built with (local development, the Railway
  demo and the compose stack keep working unchanged), else the application's
  default. A blank value counts as absent.
- **The image stops baking the broker in.** `frontend/Dockerfile.openshift`
  loses its `VITE_OIDC_*` build arguments and ships an empty `config.js`, so a
  container started with no ConfigMap still serves a valid script.
- **The OpenShift images are generic.** Base images and package indexes are
  build arguments defaulting to public sources (Red Hat UBI 9, pypi.org,
  npmjs.org), so an organization's own registry, mirror and CA are passed at
  build time and stay out of this repository.
- **`/config.js` is never cached by the browser.**
- **A deployment with no broker address says so.** The "Signed out" panel
  (*Wylogowano*) then states that sign-in is not configured for this
  environment and offers no "Sign in" button, instead of sending the person to a
  broker request that cannot work.
- **Unchanged:** `VITE_AUTH_MODE` (development sign-in) and `VITE_DEV_EMAIL` stay
  build-time on purpose, and so does `VITE_API_BASE_URL`; see design.

## Impact

- Frontend: new `src/config/runtime.ts`, `index.html`, `public/config.js`,
  `src/features/auth/config.ts`, `AuthProvider.tsx`, `SignedOutPanel.tsx`,
  both i18n catalogues, `nginx.openshift.conf`, `Dockerfile.openshift`; tests
  for the precedence rule and the panel.
- Deployment manifests (outside this repository): the frontend Deployment
  mounts a ConfigMap generated per environment and stops passing the OIDC build
  arguments.
- No backend, API or migration change.

## Assumptions

- `config.js` holds no secret: the authority, a public client id and a scope are
  all visible to anyone who loads the page today. It is served without
  authentication, like the rest of the static files.
- A change of the ConfigMap restarts the frontend pods (the overlay generates
  the ConfigMap with a content hash in its name), so a running page never mixes
  a new bundle with an old file.
