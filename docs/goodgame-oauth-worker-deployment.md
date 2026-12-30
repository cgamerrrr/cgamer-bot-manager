# GoodGame OAuth backend: deployment foundation

Status: design/deployment preparation only. This document does not enable browser OAuth and does not claim that GoodGame accepts a Cloudflare Workers URL as a registered redirect URI.

## Why a trusted backend is required

The documented GoodGame Authorization Code and refresh-token exchanges require an OAuth `client_secret`. A public Electron application cannot keep that value confidential. Never place it in renderer code, the Electron main-process bundle, repository files, build variables embedded into the installer, logs, or issue comments.

The existing manual access-token import in CGamer Bot Manager remains a separate advanced/manual path. Do not label it as browser OAuth.

## Proposed deployment shape

Use a small HTTPS Worker as the confidential OAuth client:

1. Electron creates a cryptographically random, one-time `state` value and starts an authorization attempt.
2. The Worker creates or records a short-lived authorization transaction and redirects the browser to GoodGame's documented authorization endpoint using the registered redirect URI.
3. GoodGame redirects to the exact registered HTTPS callback.
4. The Worker validates the transaction, state, expiry, and redirect URI before exchanging the authorization code server-side.
5. The Worker stores refresh credentials only in server-side secret/configuration storage or a suitable encrypted datastore. Never return the client secret to Electron.
6. Electron receives a short-lived, single-use handoff result, validates the matching local attempt, then stores user tokens with Electron `safeStorage`.
7. Refresh is performed server-side. The client must handle revoked credentials and require reauthorization.

Do not assume GoodGame supports PKCE or localhost/loopback redirects until confirmed with a registered application. Do not substitute the documented implicit flow merely to avoid the secret.

## Required Worker configuration

Configure these outside source control:

- `GOODGAME_CLIENT_ID`: registered GoodGame OAuth client ID.
- `GOODGAME_CLIENT_SECRET`: secret binding; never a plaintext committed variable.
- `GOODGAME_REDIRECT_URI`: exact HTTPS callback URI registered with GoodGame.
- `APP_ORIGIN` or an explicit allowlist: only trusted application handoff origins, if a browser handoff page is used.
- A durable, expiring transaction store for one-time state and authorization handoffs. Do not rely on process memory because Workers are stateless and requests may reach different isolates.

The deployed hostname and exact redirect URI must be confirmed before enabling the callback.

## Security requirements

- Require HTTPS and exact redirect URI matching.
- Generate state with a cryptographically secure random source; bind it to a pending transaction, expire it quickly, and consume it exactly once.
- Reject missing, mismatched, expired, replayed, or already-consumed state.
- Do not log authorization codes, access tokens, refresh tokens, client secrets, or full callback query strings.
- Apply strict request size limits, method checks, content-type checks, rate limits, and generic external error messages.
- Do not accept arbitrary redirect targets or caller-supplied token endpoint URLs.
- Do not expose a generic token-exchange proxy.
- Validate the GoodGame identity before associating credentials with a channel.
- Rotate refresh tokens if GoodGame returns a replacement; persist the replacement atomically.
- Keep per-user/per-connection credential records isolated.
- Add tests for state replay, expiry, wrong redirect, code-exchange errors, refresh rotation, revoked tokens, and concurrent callbacks.

## Deployment and acceptance checklist

- [ ] Confirm a GoodGame OAuth application is registered and identify its supported redirect URI format.
- [ ] Confirm whether GoodGame accepts the chosen HTTPS Worker hostname as the registered redirect URI.
- [ ] Create the Worker project and deploy a minimal health endpoint only.
- [ ] Add the client ID and secret using the platform's secret-management interface; do not commit them.
- [ ] Implement and test the callback transaction store and one-time handoff.
- [ ] Verify code exchange and refresh against a real GoodGame test account without exposing credentials.
- [ ] Implement Electron handoff and safeStorage integration.
- [ ] Run unit, integration, and packaged Windows Beta checks.
- [ ] Keep PR #70 in Draft until browser OAuth works end-to-end and the user has manually verified it.

## Current implementation boundary

PR #70 currently supports manual access-token validation/storage and authenticated GoodGame Chat v2 sessions. It does not implement browser launch/callback or automatic refresh. This deployment foundation intentionally does not change that runtime behavior.
