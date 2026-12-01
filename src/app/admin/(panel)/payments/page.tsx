import { CreditCard, Link2 } from "lucide-react";
import { activatePaymentGateway, disablePaymentGateway } from "@/app/actions/admin/payment";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { CopyButton } from "@/components/ui/CopyButton";
import { requireStaff } from "@/lib/auth/session";
import { paymentCallbackUrl } from "@/lib/payment";
import { getPaymentSettings } from "@/lib/payment-settings";

export const metadata = { title: "درگاه پرداخت" };

export default async function PaymentsSettingsPage() {
  await requireStaff(["ADMIN"]);
  const { current, merchantId, unreadable } = await getPaymentSettings();
  const live = current?.gateway === "zarinpal" && !current.sandbox;
  const status = live ? "فعال" : current ? "آزمایشی" : "غیرفعال";
  const callback = paymentCallbackUrl();

  return (
    <>
      <PageHeader title="درگاه پرداخت" />
      <div className="grid max-w-5xl items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="card flex flex-col gap-5 p-4 sm:p-6" aria-labelledby="zarinpal-heading">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><CreditCard className="size-6" aria-hidden /></span>
            <div className="flex-1">
              <h2 id="zarinpal-heading" className="text-base font-black">زرین‌پال</h2>
              <p className="mt-1 text-xs text-muted">پرداخت آنلاین سفارش‌های فروشگاه</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${live ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>{status}</span>
          </div>

          {unreadable && <p className="rounded-xl bg-warning-soft p-3 text-xs font-bold leading-6 text-warning">کد ذخیره‌شده قابل خواندن نیست. کد پذیرنده را دوباره وارد کنید.</p>}
          <ActionForm action={activatePaymentGateway} submitLabel="بررسی و فعال‌سازی" className="flex flex-col gap-4" resetOnSuccess>
            <div className="flex flex-col gap-2">
              <label htmlFor="merchantId" className="text-sm font-bold">کد پذیرنده زرین‌پال</label>
              <input id="merchantId" name="merchantId" type="password" dir="ltr" className="input w-full font-mono" maxLength={80}
                autoComplete="off" spellCheck={false} required={!merchantId} aria-describedby="merchant-hint"
                placeholder={merchantId ? `••••••••-••••-••••-••••-••••••••${merchantId.slice(-4)}` : "Merchant ID"} />
              <p id="merchant-hint" className="text-xs leading-6 text-muted">
                {merchantId ? "برای استفاده از کد ذخیره‌شده این کادر را خالی بگذارید. برای تغییر درگاه، کد جدید را وارد کنید." : "کد ۳۶ کاراکتری درگاه تأییدشده را از پنل زرین‌پال کپی کنید."}
              </p>
            </div>
          </ActionForm>
          {current && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-xs leading-6 text-muted">توقف درگاه فقط پرداخت‌های جدید را متوقف می‌کند.</p>
              <form action={disablePaymentGateway}>
                <button type="submit" className="btn-ghost px-4 py-2 text-xs">غیرفعال‌کردن درگاه</button>
              </form>
            </div>
          )}
        </section>

        <section className="card flex min-w-0 flex-col gap-4 p-4 sm:p-6" aria-labelledby="callback-heading">
          <div className="flex items-center gap-2">
            <Link2 className="size-5 text-brand" aria-hidden />
            <h2 id="callback-heading" className="text-sm font-black">آدرس بازگشت از پرداخت</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas p-2.5">
            <bdi dir="ltr" className="min-w-0 flex-1 wrap-anywhere text-left font-mono text-xs">{callback}</bdi>
            <CopyButton value={callback} label="کپی آدرس" />
          </div>
          <p className="text-xs leading-6 text-muted">دامنه ثبت‌شده در زرین‌پال باید با دامنه این آدرس یکسان باشد. بررسی اتصال فقط یک درخواست پرداخت بدون برداشت وجه به زرین‌پال می‌فرستد.</p>
        </section>
      </div>
    </>
  );
}
