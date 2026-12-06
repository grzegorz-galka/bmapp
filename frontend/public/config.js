// Served beside the bundle and read before it runs (index.html). Empty here: a
// deployment replaces this file - in OpenShift with a ConfigMap - to say which
// identity broker to sign in with. Keys: oidcAuthority, oidcClientId, oidcScope.
// Nothing in it is a secret: it is public to anyone who loads the page.
window.__BMAPP_CONFIG__ = {};
