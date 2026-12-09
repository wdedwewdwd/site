import { env } from "@/lib/env";
import { torobTokenStatus } from "@/lib/torob-auth";
import { listTorobProducts, torobRequestSchema } from "@/lib/torob-products";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 64 * 1024;
const responseHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const error = (message: string, status = 400) => Response.json({ error: message }, { status, headers: responseHeaders });
const lastAuthLog = new Map<string, number>();

// Let a browser confirm the address without exposing the catalog or implying Torob has synced it.
export function GET() {
  return new Response(`<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>نشانی API ترب | آریزون یدک</title>
  </head>
  <body style="margin:0;padding:24px;background:#f8f9fa;color:#1a1d20;font:16px/1.9 Tahoma,Arial,sans-serif">
    <main style="box-sizing:border-box;max-width:560px;margin:12vh auto 0;padding:24px;background:white;border:1px solid #e9ecef;border-top:4px solid #d52222;border-radius:16px">
      <h1 style="margin:0;font-size:1.3rem">نشانی API ترب آریزون یدک</h1>
      <p>این نشانی برای ثبت در پنل فروشندگان ترب آماده است.</p>
      <p style="margin-bottom:0">اطلاعات محصولات در پاسخ به درخواست امضاشده ترب ارسال می‌شود. نتیجه اولین همگام‌سازی را در پنل ترب بررسی کنید.</p>
    </main>
  </body>
</html>`, { headers: { ...responseHeaders, "Content-Type": "text/html; charset=utf-8" } });
}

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
  const auth = torobTokenStatus(request.headers, site.host);
  if (auth !== "ok") {
    // Keep a useful signal in production logs without logging headers or flooding the journal.
    const now = Date.now();
    if (now - (lastAuthLog.get(auth) ?? 0) >= 60_000) {
      console.info(`[torob-api] auth=${auth}`);
      lastAuthLog.set(auth, now);
    }
    return Response.json({ error: `Torob authentication failed: ${auth}` }, { status: 401, headers: responseHeaders });
  }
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
