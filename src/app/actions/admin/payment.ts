"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { checkZarinpalConnection } from "@/lib/payment";
import { activateZarinpal, disableZarinpal, getPaymentSettings } from "@/lib/payment-settings";
import { rateLimit } from "@/lib/rate-limit";
import type { AdminFormState } from "./misc";

const PATH = "/admin/payments";
const MERCHANT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export async function activatePaymentGateway(_: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const admin = await requireStaff(["ADMIN"]);
  const entered = String(formData.get("merchantId") ?? "").trim().toLowerCase();
  const merchantId = entered || (await getPaymentSettings()).merchantId;
  if (!merchantId) return { ok: false, error: "کد پذیرنده زرین‌پال را وارد کنید." };
  if (!MERCHANT_ID.test(merchantId)) return { ok: false, error: "کد پذیرنده را کامل و همراه با خط تیره‌ها از پنل زرین‌پال کپی کنید." };

  const limit = await rateLimit(`payment:activate:${admin.id}`, 10, 600);
  if (!limit.ok) return { ok: false, error: "تعداد درخواست‌های بررسی زیاد است. چند دقیقه دیگر دوباره تلاش کنید." };

  const { authority, code } = await checkZarinpalConnection(merchantId);
  if (!authority) {
    if (code === undefined) return { ok: false, error: "پاسخ معتبری از زرین‌پال دریافت نشد. کمی بعد دوباره تلاش کنید." };
    return { ok: false, error: `زرین‌پال درخواست را نپذیرفت (کد ${code}). کد پذیرنده، وضعیت درگاه و دامنه ثبت‌شده در زرین‌پال را بررسی کنید.` };
  }

  await activateZarinpal(merchantId);
  await audit(admin.id, "payment.zarinpal.activate", "Setting");
  revalidatePath(PATH);
  revalidatePath("/checkout/payment");
  return { ok: true, message: "اتصال تأیید شد و پرداخت آنلاین برای مشتریان فعال است." };
}

export async function disablePaymentGateway(): Promise<void> {
  const admin = await requireStaff(["ADMIN"]);
  await disableZarinpal();
  await audit(admin.id, "payment.zarinpal.disable", "Setting");
  revalidatePath(PATH);
  revalidatePath("/checkout/payment");
}
