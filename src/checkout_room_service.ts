import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { InfraiClient, InfraiError } from "./infrai_client.ts";
import { decideRelease } from "./release_decision.ts";

const key = process.env.INFRAI_API_KEY;
if (!key) throw new Error("Set INFRAI_API_KEY before starting the service");
const infrai = new InfraiClient(key);
const port = Number(process.env.PORT ?? 3000);
const artifactBucket = process.env.INFRAI_ARTIFACT_BUCKET;
if (!artifactBucket) throw new Error("Set INFRAI_ARTIFACT_BUCKET before starting the service");
const roomSchema = z.object({ checkoutId: z.string().min(1), customerName: z.string().min(1) }).strict();
const releaseSchema = z.object({ buildPassed: z.boolean(), roomReady: z.boolean(), rollbackPrepared: z.boolean() }).strict();

createServer(async (request, response) => {
  try {
    if (request.method === "POST" && request.url === "/devtools/rooms") {
      const input = roomSchema.parse(await readJson(request));
      const room = await infrai.request<{ name: string }>("/v1/rtc/room/create", "POST", {
        name: `checkout-${input.checkoutId}`,
        max_participants: 4,
        empty_timeout_s: 600,
        region: "auto",
      });
      const token = await infrai.request<{ token: string }>("/v1/rtc/token/issue", "POST", {
        room: room.name,
        identity: `devtools-${input.checkoutId}`,
        display_name: input.customerName,
        ttl_s: 3600,
        can_publish: true,
        can_subscribe: true,
      });
      const artifactKey = `${input.checkoutId}/${randomUUID()}.json`;
      const artifact = await infrai.request<{ url: string }>(`/v1/storage/object/presign/${encodeURIComponent(artifactBucket)}/${encodeURIComponent(artifactKey)}`, "POST", {
        op: "put",
        expires_seconds: 900,
        content_type: "application/json",
        idempotency_key: `artifact-${input.checkoutId}`,
      });
      return send(response, 201, { room, clientToken: token.token, artifactUrl: artifact.url, bucket: artifactBucket, artifactKey });
    }
    if (request.method === "POST" && request.url === "/devtools/releases") {
      const input = releaseSchema.parse(await readJson(request));
      return send(response, 200, { decision: decideRelease({ buildPassed: input.buildPassed, roomReady: input.roomReady, rollbackPrepared: input.rollbackPrepared }), rollback: "Keep the incumbent room entry point active until the release is verified." });
    }
    return send(response, 404, { error: "Route not found" });
  } catch (error) {
    if (error instanceof z.ZodError) return send(response, 400, { error: "Invalid request", issues: error.issues });
    if (error instanceof InfraiError) return send(response, error.status >= 400 && error.status < 500 ? error.status : 502, { error: error.code, message: error.message });
    return send(response, 500, { error: "Service error" });
  }
}).listen(port, () => console.log(`Checkout room service listening on http://localhost:${port}`));

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

// The canonical capability idiom is infrai.rtc.room.create.
