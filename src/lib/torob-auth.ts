import "server-only";
import { createPublicKey, verify, type KeyObject } from "node:crypto";
import { z } from "zod";

// Published in https://github.com/torob/Torob-Sync/blob/main/torob_api_token_guide.md.
const torobKey = createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAt6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=
-----END PUBLIC KEY-----`);

// RFC 9864 names the same Ed25519 signature algorithm explicitly as Ed25519.
const headerSchema = z.object({ alg: z.enum(["EdDSA", "Ed25519"]), v: z.unknown().optional() });
const claimsSchema = z.object({ aud: z.string(), exp: z.number().int(), nbf: z.number().int() });

/** Failures are safe to report: this function returns a fixed code, never token data. */
export function torobTokenStatus(headers: Headers, audience: string, key: KeyObject = torobKey) {
  const token = headers.get("X-Torob-Token");
  if (!token) return "missing_token";
  if (token.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return "malformed_token";

  // The Torob token guide uses X-; the seller panel PDF also shows C-.
  const version = headers.get("X-Torob-Token-Version");
  const pdfVersion = headers.get("C-Torob-Token-Version");
  if ((version !== null && version !== "1") || (pdfVersion !== null && pdfVersion !== "1")) return "unsupported_version";

  const [header, payload, signature] = token.split(".");
  try {
    const sig = Buffer.from(signature, "base64url");
    if (sig.length !== 64 || !verify(null, Buffer.from(`${header}.${payload}`), key, sig)) return "invalid_signature";
    const heading = headerSchema.safeParse(JSON.parse(Buffer.from(header, "base64url").toString("utf8")));
    if (!heading.success) return "invalid_token_algorithm";
    // The request's explicit version selects the API token format. The JWT's
    // custom v field is only a fallback when neither HTTP version header is sent.
    if (version === null && pdfVersion === null) {
      const signedVersion = heading.data.v;
      if (signedVersion === undefined) return "missing_version";
      if (signedVersion !== 1 && signedVersion !== "1") return "unsupported_token_version";
    }

    const claims = claimsSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    if (!claims.success) return "invalid_claims";
    if (claims.data.aud !== audience) return "audience_mismatch";
    const now = Math.floor(Date.now() / 1000);
    if (claims.data.exp <= now) return "token_expired";
    if (claims.data.nbf > now) return "token_not_yet_valid";
    return "ok";
  } catch {
    return "malformed_token";
  }
}
