"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { numericCode } from "@/lib/crypto";
import { maskPhone } from "@/lib/format";
import { sendPattern } from "@/lib/iranpayamak";
import { rateLimit } from "@/lib/rate-limit";
import { configFingerprint, getSmsConfig, saveSmsSettings, setSmsFlag } from "@/lib/sms-settings";
import { idSchema, OTP_LENGTH, phoneSchema, toEnDigits } from "@/lib/validation";
import { dispatchOrderSms, getOrderSmsSettings, ORDER_SMS_KEY, orderSmsSchema } from "@/lib/order-sms";
import { db } from "@/lib/db";
import { after } from "next/server";

export type SmsFormState = { ok: boolean; message: string } | null;

const settingsSchema = z.object({
  // Empty = keep the saved key.
  apiKey: z.string().trim().max(300).refine((v) => v === "" || /^[\x21-\x7e]{10,300}$/.test(v), "کلید API معتبر نیست؛ آن را کامل و بدون فاصله کپی کنید."),
  pattern: z.string().trim().regex(/^[A-Za-z0-9_-]{3,40}$/, "کد پترن معتبر نیست (مثلاً SJ3FgPrE0C)."),
  variable: z.string().trim().regex(/^[A-Za-z_][A-Za-z0-9_]{0,30}$/, "نام متغیر پترن فقط حروف انگلیسی باشد (مثلاً code)."),
  line: z
    .string()
    .transform((v) => toEnDigits(v).replace(/[\s+-]/g, ""))
    .pipe(z.string().regex(/^\d{4,20}$/, "شماره خط ارسال معتبر نیست (فقط رقم، مثلاً 90008361).")),
});

/** Saves the Faraz SMS connection. Any change switches SMS login off until a new test succeeds. */
export async function saveSmsSettingsAction(_: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const admin = await requireStaff(["ADMIN"]);
  const parsed = settingsSchema.safeParse({
    apiKey: String(formData.get("apiKey") ?? ""),
    pattern: String(formData.get("pattern") ?? ""),
    variable: String(formData.get("variable") ?? "") || "code",
    line: String(formData.get("line") ?? ""),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const orderSms = await getOrderSmsSettings();
  if ([orderSms.admin.pattern, orderSms.customer.pattern].includes(d.pattern)) {
    return { ok: false, message: "پترن ورود باید با پترن‌های سفارش متفاوت باشد." };
  }

  const before = await getSmsConfig();
  if (!d.apiKey && !before.apiKey) return { ok: false, message: "کلید API را وارد کنید." };
  const after = { apiKey: d.apiKey || before.apiKey, pattern: d.pattern, variable: d.variable, line: d.line };
  const changed = configFingerprint(after) !== configFingerprint(before);

  await saveSmsSettings({ apiKey: d.apiKey || undefined, pattern: d.pattern, variable: d.variable, line: d.line });
  if (changed) {
    await setSmsFlag("sms_active", null);
    await setSmsFlag("sms_tested", null);
  }
  await audit(admin.id, "settings.sms", "Setting", undefined, { pattern: d.pattern, variable: d.variable, line: d.line, keyChanged: !!d.apiKey });
  revalidatePath("/admin/sms");
  return { ok: true, message: changed ? "ذخیره شد. حالا یک پیامک آزمایشی بفرستید." : "ذخیره شد (تغییری نداشت)." };
}

/** Sends a real login-style message with the saved settings; success marks them as tested. */
export async function testSmsAction(_: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const admin = await requireStaff(["ADMIN"]);
  const phone = phoneSchema.safeParse(String(formData.get("phone") ?? ""));
  if (!phone.success) return { ok: false, message: "شماره موبایل معتبر نیست." };
  const rl = await rateLimit(`sms:test:${admin.id}`, 10, 3600);
  if (!rl.ok) return { ok: false, message: "تعداد پیامک‌های آزمایشی زیاد است؛ کمی بعد دوباره امتحان کنید." };

  const config = await getSmsConfig();
  if (!config.apiKey || !config.pattern || !config.line) return { ok: false, message: "اول تنظیمات اتصال را کامل و ذخیره کنید." };
  const code = numericCode(OTP_LENGTH);
  const res = await sendPattern(config.apiKey, { pattern: config.pattern, variable: config.variable, value: code, line: config.line, phone: phone.data });
  await audit(admin.id, "sms.test", "Setting", undefined, { phone: maskPhone(phone.data), ok: res.ok, error: res.ok ? undefined : res.error });
  if (!res.ok) return { ok: false, message: res.error };

  await setSmsFlag("sms_tested", configFingerprint(config));
  revalidatePath("/admin/sms");
  return { ok: true, message: `پیامک با کد ${code} به ${maskPhone(phone.data)} فرستاده شد. اگر رسید، «ورود با پیامک» را روشن کنید.` };
}

/** Switches login codes between Faraz SMS and the previous provider (server log). */
export async function setSmsActiveAction(active: boolean): Promise<SmsFormState> {
  const admin = await requireStaff(["ADMIN"]);
  const config = await getSmsConfig();
  if (active && !config.tested) return { ok: false, message: "اول با همین تنظیمات یک پیامک آزمایشی موفق بفرستید." };
  await setSmsFlag("sms_active", active ? "1" : null);
  await audit(admin.id, active ? "sms.activate" : "sms.deactivate", "Setting");
  revalidatePath("/admin/sms");
  return { ok: true, message: active ? "ورود با پیامک فعال شد؛ کدهای ورود مشتریان از این به بعد پیامک می‌شوند." : "ورود با پیامک خاموش شد." };
}

export async function saveOrderSmsAction(_: SmsFormState, data: FormData): Promise<SmsFormState> {
  const admin = await requireStaff(["ADMIN"]);
  const channel = (name: string) => ({
    enabled: data.has(name),
    pattern: data.get(name + "Pattern"),
    variable: data.get(name + "Variable") || "order",
  });
  const parsed = orderSmsSchema.safeParse({
    admin: channel("admin"), customer: channel("customer"), phones: data.getAll("phone"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const settings = parsed.data;
  const connection = await getSmsConfig();
  if ((settings.admin.enabled || settings.customer.enabled) && (!connection.apiKey || !connection.line)) {
    return { ok: false, message: "ابتدا کلید و خط ارسال را در بخش اتصال به فراز اس‌ام‌اس ذخیره کنید." };
  }
  if (connection.pattern && [settings.admin.pattern, settings.customer.pattern].includes(connection.pattern)) {
    return { ok: false, message: "پترن ورود را برای سفارش استفاده نکنید. یک پترن مخصوص سفارش وارد کنید." };
  }
  const key = ORDER_SMS_KEY;
  const value = JSON.stringify(settings);
  await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  await audit(admin.id, "settings.order_sms", "Setting", undefined, {
    admin: settings.admin.enabled, customer: settings.customer.enabled, recipients: settings.phones.length,
  });
  revalidatePath("/admin/sms");
  return { ok: true, message: "تنظیمات پیامک سفارش ذخیره شد." };
}

export async function testOrderSmsAction(_: SmsFormState, data: FormData): Promise<SmsFormState> {
  const admin = await requireStaff(["ADMIN"]);
  const audience = data.get("audience");
  const phone = phoneSchema.safeParse(data.get("recipient"));
  const settings = await getOrderSmsSettings();
  if (!phone.success || !settings.phones.includes(phone.data) || (audience !== "admin" && audience !== "customer")) {
    return { ok: false, message: "یکی از شماره‌های ذخیره‌شده را انتخاب کنید." };
  }
  const sms = await getSmsConfig();
  const template = settings[audience];
  if (!sms.apiKey || !sms.line || !template.pattern || sms.pattern === template.pattern) {
    return { ok: false, message: "ابتدا اتصال و پترن مخصوص این پیامک را ذخیره کنید." };
  }
  const limit = await rateLimit(`sms:order-test:${admin.id}`, 10, 3600);
  if (!limit.ok) return { ok: false, message: "سقف پیامک‌های آزمایشی این ساعت پر شده است." };
  const result = await sendPattern(sms.apiKey, {
    phone: phone.data, pattern: template.pattern, variable: template.variable, value: "0000", line: sms.line, requireConfirmation: true,
  });
  await audit(admin.id, "sms.order_test", "Setting", undefined, { audience, phone: maskPhone(phone.data), ok: result.ok });
  return result.ok
    ? { ok: true, message: "سامانه پیامک آزمایشی با شماره سفارش ۰۰۰۰ را پذیرفت." }
    : { ok: false, message: result.error };
}

export async function retryOrderSmsAction(data: FormData) {
  const admin = await requireStaff(["ADMIN"]);
  const id = idSchema.parse(data.get("id"));
  const job = await db.orderSms.findUnique({ where: { id }, select: { orderId: true } });
  if (!job) return;
  const retry = await db.orderSms.updateMany({ where: { id, status: "failed" }, data: { status: "queued" } });
  if (retry.count) {
    after(() => dispatchOrderSms(job.orderId));
    await audit(admin.id, "sms.order_retry", "Order", job.orderId);
  }
  revalidatePath("/admin/sms");
}
