import "server-only";
import { toRial } from "./format";
import { env, isProd } from "./env";
import { randomToken } from "./crypto";
import { environmentZarinpalConfig, getPaymentSettings, readSavedZarinpalConfig, type ZarinpalConfig } from "./payment-settings";

type StartResult = { ok: true; authority: string; redirectUrl: string; gateway: "mock" | "zarinpal"; configKey: string | null } | { ok: false; error: string };
type VerifyResult = { ok: true; refId: string; cardPan?: string } | { ok: false; retryable: boolean };

const zarinpalBase = (sandbox: boolean) => sandbox ? "https://sandbox.zarinpal.com" : "https://payment.zarinpal.com";
export const paymentCallbackUrl = () => new URL("/payment/callback", env.APP_URL).toString();

async function zarinpalCall(config: ZarinpalConfig, method: "request" | "verify", body: Record<string, unknown>) {
  const res = await fetch(`${zarinpalBase(config.sandbox)}/pg/v4/payment/${method}.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ merchant_id: config.merchantId, ...body }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
    redirect: "error",
  });
  if (res.status >= 500) throw new Error("Zarinpal service unavailable");
  return await res.json() as {
    data?: { code?: number; authority?: string; ref_id?: number; card_pan?: string };
    errors?: { code?: number };
  } | null;
}

type PaymentRequest = {
  amountToman: number;
  description: string;
  mobile?: string;
};

async function requestZarinpalPayment(config: ZarinpalConfig, opts: PaymentRequest) {
  const json = await zarinpalCall(config, "request", {
    amount: toRial(opts.amountToman),
    currency: "IRR",
    callback_url: paymentCallbackUrl(),
    description: opts.description,
    metadata: opts.mobile ? { mobile: opts.mobile } : undefined,
  }).catch(() => null);
  const authority = json?.data?.authority;
  if (json?.data?.code === 100 && typeof authority === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(authority)) {
    return { authority };
  }
  const code = json?.errors?.code ?? json?.data?.code;
  return { code: Number.isInteger(code) ? code : undefined };
}

/** Checks the live merchant and callback domain without opening a bank page or charging anyone. */
export async function checkZarinpalConnection(merchantId: string) {
  return requestZarinpalPayment({ gateway: "zarinpal", merchantId, sandbox: false, configKey: null }, {
    amountToman: 10_000,
    description: "بررسی اتصال درگاه آریزون یدک",
  });
}

export async function startPayment(opts: PaymentRequest): Promise<StartResult> {
  const { current } = await getPaymentSettings();
  if (!current) return { ok: false, error: "پرداخت آنلاین در حال حاضر فعال نیست." };
  if (current.gateway === "mock") {
    const authority = `MOCK${randomToken(18)}`;
    const url = new URL("/payment/mock", env.APP_URL);
    url.searchParams.set("authority", authority);
    return { ok: true, authority, redirectUrl: url.toString(), gateway: "mock", configKey: null };
  }

  const { authority } = await requestZarinpalPayment(current, opts);
  if (!authority) return { ok: false, error: "اتصال به درگاه پرداخت ناموفق بود." };
  return {
    ok: true, authority, redirectUrl: `${zarinpalBase(current.sandbox)}/pg/StartPay/${authority}`,
    gateway: current.gateway, configKey: current.configKey,
  };
}

/** Server-to-server verification. The amount comes from our database, never from the callback. */
export async function verifyPayment(payment: { gateway: string; gatewayConfigKey: string | null; authority: string; amount: number }): Promise<VerifyResult> {
  if (payment.gateway === "mock" && !isProd) {
    return { ok: true, refId: `MOCK-${Date.now()}`, cardPan: "6037****1234" };
  }
  if (payment.gateway !== "zarinpal") return { ok: false, retryable: false };

  const config = payment.gatewayConfigKey ? await readSavedZarinpalConfig(payment.gatewayConfigKey) : environmentZarinpalConfig();
  if (!config) return { ok: false, retryable: true };
  const json = await zarinpalCall(config, "verify", { amount: toRial(payment.amount), authority: payment.authority }).catch(() => null);
  const data = json?.data;
  // 100 = verified now, 101 = already verified earlier (idempotent retry).
  if (data?.code === 100 || data?.code === 101) {
    return data.ref_id
      ? { ok: true, refId: String(data.ref_id), cardPan: data.card_pan }
      : { ok: false, retryable: true };
  }
  return { ok: false, retryable: !Number.isInteger(json?.errors?.code ?? data?.code) };
}

export const onlinePaymentEnabled = async () => !!(await getPaymentSettings()).current;
