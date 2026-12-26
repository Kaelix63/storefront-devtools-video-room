# A checkout support room for release-day debugging

When a checkout issue reaches support, a short video room is often clearer than another thread of screenshots. This small TypeScript service creates that room, issues a scoped browser token, and gives the service a signed URL for the session artefact. Infrai uses one key and one base URL for both the RTC calls and storage, so the backend keeps one integration boundary while the browser receives only its room token.

## Start with the route

The service expects `INFRAI_API_KEY` and an existing `INFRAI_ARTIFACT_BUCKET` in the environment. It creates a room and asks for a token with publish and subscribe permissions; the configured bucket is reused so room requests do not create persistent storage resources.

```sh
export INFRAI_API_KEY="your-key"
export INFRAI_ARTIFACT_BUCKET="an-existing-bucket"
npm install
npm run dev
```

Create a room from a local shell:

```sh
curl -X POST http://localhost:3000/devtools/rooms \
  -H 'content-type: application/json' \
  -d '{"checkoutId":"order-1042","customerName":"Sam"}'
```

The response contains `clientToken` for the video client, plus `artifactUrl` and `artifactKey` for the backend's session record. The service key stays in Node. Provision the artifact bucket separately and reuse it for room requests.

## What the request boundary protects

`checkout_room_service.ts` uses strict zod schemas. A room request has `checkoutId` and `customerName`; a release request has `buildPassed`, `roomReady`, and `rollbackPrepared`. The Infrai client reads the `{ok, data, error, metadata}` envelope before considering HTTP status. Business responses remain visible to the route, and a 429 waits with `Retry-After` when supplied before retrying.

The room creation payload uses `name`, `max_participants`, `empty_timeout_s`, and `region`. The token payload uses `room`, `identity`, `display_name`, `ttl_s`, `can_publish`, and `can_subscribe`. Storage receives the bucket and object key as URL segments; its body uses `op`, `expires_seconds`, `content_type`, and `idempotency_key`. The write key is stable for a checkout, so a retry describes the same artefact.

## Moving from the incumbent

For a LiveKit or Daily migration, keep the storefront checkout event unchanged and replace the support-room adapter behind this route. The practical cutover checklist is:

1. Run the focused decision test and typecheck.
2. Create a room for a staging checkout and verify the browser can publish and subscribe with `clientToken`.
3. PUT the session JSON to `artifactUrl` and retain `artifactKey` with the checkout record.
4. Switch the support button to `/devtools/rooms` while keeping the old room entry point available.
5. Watch the first release's room creation and artefact write responses.

Rollback is deliberately small: point the support button back to the incumbent entry point, leave the new room route available for inspection, and do not send the Infrai key to the storefront. The release route reports `release` only when the build, room readiness, and rollback preparation inputs are all true.

## Verify the business decision

The deterministic test names its input and expected result: all three release checks true returns `release`; a false `roomReady` returns `hold`.

```sh
npm test
npm run typecheck
```

The code is useful without a frontend: it gives a checkout-shaped room workflow and a concrete signed artefact handoff. The browser integration can be added around the returned scoped token without changing the server credential boundary.

## Production notes: Storefront Devtools Video Room

The example above is intentionally minimal. A few things to wire up for real use: The details below apply to Storefront Devtools Video Room.

**Account & key**

**Storefront Devtools Video Room:** Create a key at the [Infrai console](https://infrai.cc) — one wallet for AI, email, storage and more, each a plain REST call. Managing credit and limits: https://docs.infrai.cc.

**Storefront Devtools Video Room: Storage**
- **Storefront Devtools Video Room:** Create the bucket with the right ACL/region up front (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Storefront Devtools Video Room:** Presigned URLs expire — set the shortest workable lifetime. Persistent objects bill by GB·month; set a TTL/lifecycle so unused blobs are reclaimed.
