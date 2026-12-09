import "server-only";
import { createPublicKey, verify, type KeyObject } from "node:crypto";
import { z } from "zod";

// Published in https://github.com/torob/Torob-Sync/blob/main/torob_api_token_guide.md.
const torobKey = createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAt6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=
-----END PUBLIC KEY-----`);

const headerSchema = z.object({ alg: z.literal("EdDSA"), v: z.literal(1) });
const claimsSchema = z.object({ aud: z.string(), exp: z.number().int(), nbf: z.number().int() });

export function validTorobToken(headers: Headers, audience: string, key: KeyObject = torobKey) {
  if (headers.get("X-Torob-Token-Version") !== "1") return false;
  const token = headers.get("X-Torob-Token");
  if (!token || token.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;

  const [header, payload, signature] = token.split(".");
  try {
    const sig = Buffer.from(signature, "base64url");
    if (sig.length !== 64 || !verify(null, Buffer.from(`${header}.${payload}`), key, sig)) return false;
    if (!headerSchema.safeParse(JSON.parse(Buffer.from(header, "base64url").toString("utf8"))).success) return false;
    const claims = claimsSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    if (!claims.success) return false;
    const now = Math.floor(Date.now() / 1000);
    return claims.data.aud === audience && claims.data.nbf <= now && now < claims.data.exp;
  } catch {
    return false;
  }
}
