import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { env, isProd } from "./env";
import { seal, unseal } from "./secret-box";

const ENABLED_KEY = "zarinpal_enabled";
const MERCHANT_KEY = "zarinpal_merchant_key";

export type ZarinpalConfig = { gateway: "zarinpal"; merchantId: string; sandbox: boolean; configKey: string | null };
export type PaymentConfig = ZarinpalConfig | { gateway: "mock" };

export function environmentZarinpalConfig(): ZarinpalConfig | null {
  const merchantId = env.ZARINPAL_MERCHANT_ID?.trim();
  return env.PAYMENT_PROVIDER === "zarinpal" && merchantId
    ? { gateway: "zarinpal", merchantId, sandbox: env.ZARINPAL_SANDBOX === "true", configKey: null }
    : null;
}

export async function readSavedZarinpalConfig(configKey: string): Promise<ZarinpalConfig | null> {
  const row = await db.setting.findUnique({ where: { key: configKey }, select: { value: true } });
  const merchantId = unseal(row?.value);
  return merchantId ? { gateway: "zarinpal", merchantId, sandbox: false, configKey } : null;
}

export async function getPaymentSettings() {
  const rows = await db.setting.findMany({ where: { key: { in: [ENABLED_KEY, MERCHANT_KEY] } } });
  const enabled = rows.find(({ key }) => key === ENABLED_KEY)?.value;
  const configKey = rows.find(({ key }) => key === MERCHANT_KEY)?.value;
  const saved = configKey ? await readSavedZarinpalConfig(configKey) : null;
  const legacy = environmentZarinpalConfig();
  const fallback: PaymentConfig | null = env.PAYMENT_PROVIDER === "mock" && !isProd ? { gateway: "mock" } : legacy;

  return {
    current: enabled === undefined ? fallback : enabled === "1" ? saved : null,
    merchantId: configKey ? saved?.merchantId ?? null : legacy?.sandbox === false ? legacy.merchantId : null,
    unreadable: !!configKey && !saved,
  };
}

export async function activateZarinpal(merchantId: string) {
  // Each payment keeps its original credential key; replacing the active merchant does not affect a pending payment.
  const configKey = `zarinpal_merchant:${createHash("sha256").update(merchantId).digest("hex")}`;
  const writes = [[configKey, seal(merchantId)], [MERCHANT_KEY, configKey], [ENABLED_KEY, "1"]];
  await db.$transaction(writes.map(([key, value]) => db.setting.upsert({ where: { key }, create: { key, value }, update: { value } })));
}

export async function disableZarinpal() {
  await db.setting.upsert({ where: { key: ENABLED_KEY }, create: { key: ENABLED_KEY, value: "0" }, update: { value: "0" } });
}
