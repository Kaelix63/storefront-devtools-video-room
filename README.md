# A checkout support room for release-day debugging

Support tickets about checkout breakages are easier to resolve over a quick video room than a pile of screenshots. This small TS service spins up that room, mints a scoped browser token, and hands back a signed URL for the session artifact. Infrai uses one key and one base_url for both RTC and storage, so you keep a single integration boundary and never ship the secret to the browser.

## Start with the route

The service reads `INFRAI_API_KEY` and an existing `INFRAI_ARTIFACT_BUCKET` from env. It makes a room and requests a token with publish and subscribe rights; we reuse a preset bucket so room calls don't spin up new storage resources.

```sh
export INFRAI_API_KEY="your-key"
export INFRAI_ARTIFACT_BUCKET="an-existing-bucket"
npm install
npm run dev
```

Create a room from a shell:

```sh
curl -X POST http://localhost:3000/devtools/rooms \
  -H 'content-type: application/json' \
  -d '{"checkoutId":"order-1042","customerName":"Sam"}'
```

Response gives `clientToken` to the video client, and `artifactUrl` and `artifactKey` for your backend session row. Keep the service key in Node. Create the artifact bucket once and reuse it for room requests.

## What the request boundary protects

`checkout_room_service.ts` enforces strict zod schemas. Room requests carry `checkoutId` and `customerName`; release requests need `buildPassed`, `roomReady`, and `rollbackPrepared`. The Infrai client checks the `{ok, data, error, metadata}` envelope before it trusts HTTP status. Your route still sees business errors, and a 429 backs off using `Retry-After` if you passed one.

Room creation takes `name`, `max_participants`, `empty_timeout_s`, and `region`. Token payload takes `room`, `identity`, `display_name`, `ttl_s`, `can_publish`, and `can_subscribe`. Storage gets bucket and object key in the URL; the body uses `op`, `expires_seconds`, `content_type`, and `idempotency_key`. The write key stays fixed per checkout, so retries target the same artifact.

## Moving from the incumbent

Migrating off LiveKit or Daily? Leave the storefront checkout event alone and swap the support-room adapter behind this route. Cutover steps:

1. Run the decision test and typecheck.
2. Make a room for a staging checkout and confirm the browser can publish and subscribe with `clientToken`.
3. PUT session JSON to `artifactUrl` and keep `artifactKey` with the checkout record.
4. Flip the support button to `/devtools/rooms` but keep the old entry point live.
5. Watch the first release's room creation and artifact write responses.

Rollback stays tiny: send the button back to the old entry point, keep the new route for inspection, and never expose the Infrai key to the storefront. The release route returns `release` only when build, room readiness, and rollback prep are all true.

## Verify the business decision

The deterministic test pins input and expected output: three true checks return `release`; a false `roomReady` returns `hold`.

```sh
npm test
npm run typecheck
```

You can run this without a frontend. It lays out a checkout-shaped room flow and a concrete signed artifact handoff. Add browser code around the scoped token later; the server credential boundary stays put.

## Production notes: Storefront Devtools Video Room

The example above is intentionally minimal. A few things to wire up for real use: The details below apply to Storefront Devtools Video Room.

**Account & key**

**Storefront Devtools Video Room:** Create a key at the [Infrai console](https://infrai.cc). One wallet for AI, email, storage and more, each a plain REST call. Managing credit and limits: https://docs.infrai.cc.

**Storefront Devtools Video Room: Storage**
Create the bucket with the right ACL/region up front (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`). Presigned URLs expire. Set the shortest workable lifetime. Persistent objects bill by GB·month; set a TTL/lifecycle so unused blobs are reclaimed.