"use client";

import { useActionState, useState } from "react";
import { BellRing, Plus, Send, Trash2, UserRound } from "lucide-react";
import { saveOrderSmsAction, testOrderSmsAction, type SmsFormState } from "@/app/actions/admin/sms";
import type { OrderSmsSettings } from "@/lib/order-sms";
import { keepValuesOnSubmit } from "@/components/ui/keepValuesOnSubmit";
import { faDigits } from "@/lib/format";

function Feedback({ state }: { state: SmsFormState }) {
  if (!state) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={`rounded-lg p-3 text-xs font-bold leading-6 ${state.ok ? "bg-success-soft text-success" : "bg-brand-soft text-brand"}`}>
      {state.message}
    </p>
  );
}

function Recipients({ initial, onEdit }: { initial: string[]; onEdit: () => void }) {
  const [phones, setPhones] = useState(initial);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold">شماره‌های دریافت‌کننده ({faDigits(phones.length)})</h4>
        <button type="button" className="btn-ghost py-2 text-xs" disabled={phones.length >= 20} onClick={() => { onEdit(); setPhones([...phones, ""]); }}>
          <Plus className="size-4" aria-hidden /> افزودن شماره
        </button>
      </div>
      {phones.length === 0 && <p className="text-xs text-muted">هنوز شماره‌ای اضافه نکرده‌اید.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {phones.map((phone, index) => (
          <div className="flex min-w-0 items-center gap-2" key={index}>
            <input
              className="input min-w-0 flex-1 text-left" name="phone" type="tel" dir="ltr" autoComplete="off"
              placeholder="09xxxxxxxxx" aria-label={`شماره مدیر ${faDigits(index + 1)}`} required maxLength={22}
              value={phone} onChange={(event) => setPhones(phones.map((p, i) => i === index ? event.target.value : p))}
            />
            <button type="button" aria-label={`حذف شماره ${faDigits(index + 1)}`} className="grid size-11 shrink-0 place-items-center rounded-xl text-brand hover:bg-brand-soft"
              onClick={() => { onEdit(); setPhones(phones.filter((_, i) => i !== index)); }}>
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OrderSmsForm({ initial }: { initial: OrderSmsSettings }) {
  const [state, save, saving] = useActionState(saveOrderSmsAction, null);
  const [test, send, sending] = useActionState(testOrderSmsAction, null);
  const [dirty, setDirty] = useState(false);
  const [showTestResult, setShowTestResult] = useState(false);
  const canTest = initial.phones.length > 0 && (initial.admin.pattern || initial.customer.pattern);
  return (
    <section className="card flex scroll-mt-24 flex-col gap-5 p-4 sm:p-6" id="order-sms">
      <div>
        <h2 className="text-lg font-black">پیامک سفارش‌ها</h2>
        <p className="mt-1 text-xs leading-6 text-muted">
          پس از اولین تأیید پرداخت آنلاین یا دستی ارسال می‌شود. بعد از تأیید پترن‌ها در فراز، گزینه‌های دلخواه را فعال و ذخیره کنید. هر گیرنده هزینهٔ پیامک جداگانه دارد.
        </p>
      </div>
      <form className="flex flex-col gap-5" onChange={() => setDirty(true)}
        onSubmit={keepValuesOnSubmit((data) => { setShowTestResult(false); setDirty(false); save(data); })}>
        <fieldset disabled={saving || sending} className="flex min-w-0 flex-col gap-4">
          {(["admin", "customer"] as const).map((name) => {
            const admin = name === "admin";
            const Icon = admin ? BellRing : UserRound;
            const config = initial[name];
            return (
              <div key={name} className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2 font-extrabold">
                    <Icon className="size-5 text-brand" aria-hidden />
                    {admin ? "سفارش جدید برای مدیر" : "تأیید سفارش برای مشتری"}
                  </h3>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                    <input type="checkbox" className="size-5 accent-brand" name={name} defaultChecked={config.enabled} />
                    فعال
                  </label>
                </div>
                <p className="text-xs leading-6 text-muted">
                  {admin ? "فقط شماره‌های فهرست زیر پیام مدیر را دریافت می‌کنند." : "به موبایل حساب خریدار ارسال می‌شود."}
                </p>
                {admin && <Recipients key={initial.phones.join(",")} initial={initial.phones} onEdit={() => setDirty(true)} />}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    <span className="label">کد پترن {admin ? "مدیر" : "مشتری"}</span>
                    <input name={name + "Pattern"} defaultValue={config.pattern} dir="ltr" autoComplete="off" maxLength={40} className="input text-left" />
                  </label>
                  <label>
                    <span className="label">نام متغیر شماره سفارش</span>
                    <input name={name + "Variable"} defaultValue={config.variable} dir="ltr" placeholder="order" maxLength={31} className="input text-left" />
                  </label>
                </div>
                <p className="rounded-xl bg-canvas p-3 text-xs leading-6">
                  <span className="ml-1 font-bold">نمونه متن پترن با متغیر <bdi dir="ltr">order</bdi></span>
                  <br />
                  آریزون یدک<br />
                  {admin ? <>سفارش جدید شماره <bdi dir="ltr">%order%</bdi> پرداخت شد.</>
                    : <>سفارش شما به شماره <bdi dir="ltr">%order%</bdi> با موفقیت ثبت شد.</>}
                </p>
              </div>
            );
          })}
        </fieldset>
        {!dirty && <Feedback state={state} />}
        <button className="btn-primary py-3 sm:self-start" disabled={saving || sending}>
          {saving ? "در حال ذخیره…" : "ذخیره تنظیمات سفارش"}
        </button>
      </form>
      {canTest && (
        <form className="flex flex-col gap-3 border-t border-line pt-4"
          onChange={() => setShowTestResult(false)}
          onSubmit={keepValuesOnSubmit((data) => { setShowTestResult(true); send(data); })}>
          <h3 className="font-bold">آزمایش با سفارش فرضی ۰۰۰۰</h3>
          <p className="text-xs text-muted">{dirty ? "ابتدا تغییرات را ذخیره کنید." : "یک پیامک واقعی به شماره انتخاب‌شده ارسال می‌شود."}</p>
          <fieldset className="flex min-w-0 flex-wrap items-end gap-3" disabled={saving || sending || dirty || state?.ok === false}>
            <select name="audience" aria-label="پترن آزمایش" className="input flex-1 basis-36">
              {initial.admin.pattern && <option value="admin">پیام مدیر</option>}
              {initial.customer.pattern && <option value="customer">پیام مشتری</option>}
            </select>
            <select name="recipient" aria-label="شماره آزمایش" dir="ltr" className="input flex-1 basis-40">
              {initial.phones.map((phone) => <option key={phone}>{phone}</option>)}
            </select>
            <button className="btn-ghost w-full py-3 disabled:opacity-50 sm:w-auto">
              <Send className="size-4" aria-hidden /> {sending ? "در حال ارسال…" : "ارسال آزمایشی"}
            </button>
          </fieldset>
          {showTestResult && !dirty && !sending && <Feedback state={test} />}
        </form>
      )}
    </section>
  );
}
