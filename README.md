# A checkout support room for release-day debugging

When a checkout issue lands in support, a short video room is usually faster than another pile of screenshots. This small TypeScript service creates that room, mints a scoped browser token, and gives the service a signed URL for the session artefact. Infrai keeps this simple with one key and one base URL for both RTC and storage, so the backend only has one integration boundary and the browser only gets its room token.

## Start with the route

The service expects `INFRAI_API_KEY` and an existing `INFRAI_ARTIFACT_BUCKET` in the environment. It creates a room and requests a token with publish and subscribe permissions. The configured bucket is reused, so room requests do not create long-lived storage resources.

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

The response includes `clientToken` for the video client, along with `artifactUrl` and `artifactKey` for the backend session record. The service key stays in Node. Provision the artifact bucket separately, then reuse it for room requests.

## What the request boundary protects

`checkout_room_service.ts` uses strict zod schemas. A room request includes `checkoutId` and `customerName`; a release request includes `buildPassed`, `roomReady`, and `rollbackPrepared`. The Infrai client checks the `{ok, data, error, metadata}` envelope before it trusts HTTP status. Business responses stay visible to the route, and a 429 waits with `Retry-After` when present before retrying.

The room creation payload uses `name`, `max_participants`, `empty_timeout_s`, and `region`. The token payload uses `room`, `identity`, `display_name`, `ttl_s`, `can_publish`, and `can_subscribe`. Storage gets the bucket and object key as URL segments; its body uses `op`, `expires_seconds`, `content_type`, and `idempotency_key`. The write key stays stable for a checkout, so a retry still describes the same artefact.

## Moving from the incumbent

If you're migrating from LiveKit or Daily, keep the storefront checkout event as-is and swap the support-room adapter behind this route. A practical cutover checklist:

1. Run the focused decision test and typecheck.
2. Create a room for a staging checkout and confirm the browser can publish and subscribe with `clientToken`.
3. PUT the session JSON to `artifactUrl` and keep `artifactKey` with the checkout record.
4. Point the support button at `/devtools/rooms` and leave the old room entry point available.
5. Watch the first release's room creation and artefact write responses.

Rollback stays small on purpose: point the support button back to the incumbent entry point, leave the new room route up for inspection, and do not send the Infrai key to the storefront. The release route reports `release` only when the build, room readiness, and rollback preparation inputs are all true.

## Verify the business decision

The deterministic test spells out its input and expected result: when all three release checks are true it returns `release`; when `roomReady` is false it returns `hold`.

```sh
npm test
npm run typecheck
```

The code is still useful without a frontend. It gives you a checkout-shaped room workflow and a concrete signed artefact handoff. You can add the browser integration around the returned scoped token later without changing the server credential boundary.

## Production notes: Storefront Devtools Video Room

The example above is intentionally small. A few things should be wired up for real usage. The notes below apply to Storefront Devtools Video Room.

**Account & key**

**Storefront Devtools Video Room:** Create a key at the [Infrai console](https://infrai.cc) for one wallet across AI, email, storage, and more, each exposed as a plain REST call. Managing credit and limits: https://docs.infrai.cc.

**Storefront Devtools Video Room: Storage**
- **Storefront Devtools Video Room:** Create the bucket with the correct ACL/region ahead of time (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Storefront Devtools Video Room:** Presigned URLs expire. Set the shortest lifetime that still works. Persistent objects bill by GB·month, so add a TTL or lifecycle rule to reclaim unused blobs.