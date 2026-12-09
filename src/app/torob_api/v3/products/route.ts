import { env } from "@/lib/env";
import { validTorobToken } from "@/lib/torob-auth";
import { listTorobProducts, torobRequestSchema } from "@/lib/torob-products";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 64 * 1024;
const responseHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const error = (message: string, status = 400) => Response.json({ error: message }, { status, headers: responseHeaders });

async function readJson(request: Request) {
  if (!request.body || Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw new Error("Invalid request size");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw new Error("Invalid request size");
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const site = new URL(env.APP_URL);
  if (!validTorobToken(request.headers, site.host)) return error("Valid Torob authentication is required", 401);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return error("Content-Type must be application/json");
  }

  let body: unknown;
  try {
    body = await readJson(request);
  } catch {
    return error("Request body must be valid JSON and must not exceed 64 KiB");
  }
  const input = torobRequestSchema.safeParse(body);
  if (!input.success) {
    return error("Provide one of: page_urls, page_uniques, page with a date sort, or product_id_desc with an optional cursor");
  }

  try {
    return Response.json(await listTorobProducts(input.data, site), { headers: responseHeaders });
  } catch (cause) {
    console.error("Torob product API: catalog query failed", cause instanceof Error ? cause.name : "UnknownError");
    return error("Catalog is temporarily unavailable", 503);
  }
}
