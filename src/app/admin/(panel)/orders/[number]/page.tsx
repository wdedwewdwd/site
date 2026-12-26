import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Download, Phone, Printer, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth/session";
import { faDateTime, faDigits, rial } from "@/lib/format";
import { ORDER_STATUS } from "@/lib/shop";
import { getShippingConfig } from "@/lib/settings";
import { shippingBadge } from "@/lib/shipping-shared";
import { DEFAULT_CARRIER } from "@/lib/order-flow";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { SummaryRow } from "@/components/cart/SummaryRow";
import { PageHeader } from "@/components/admin/PageHeader";
import { HelpBox } from "@/components/admin/HelpBox";
import { OrderActions } from "@/components/admin/orders/OrderActions";
import { OrderChatButton } from "@/components/admin/orders/OrderChatButton";
import { AdminNoteForm, ShippingEditButton } from "@/components/admin/orders/OrderSideForms";
import { CopyButton } from "@/components/ui/CopyButton";

export const metadata = { title: "جزئیات سفارش" };

const GATEWAY: Record<string, string> = { zarinpal: "زرین‌پال", mock: "درگاه آزمایشی", manual: "تأیید دستی", cod: "پرداخت در محل" };

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[number]">) {
  await requireStaff(["ADMIN", "SUPPORT"]);
  const number = Number((await params).number);
  if (!Number.isSafeInteger(number) || number < 1) notFound();
  const order = await db.order.findUnique({
    where: { number },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, phone: true, nationalCode: true, createdAt: true } },
      items: { include: { product: { select: { slug: true, stock: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } } } },
      events: { orderBy: { createdAt: "desc" }, include: { actor: { select: { firstName: true, lastName: true, phone: true } } } },
      payments: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!order) notFound();

  const shipping = await getShippingConfig();
  const pickup = order.shippingMethod === "PICKUP";
  const customerStats = await db.order.aggregate({
    where: { userId: order.user.id, status: { in: ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"] } },
    _count: true,
    _sum: { total: true },
  });
  const paid = order.payments.find((p) => p.status === "SUCCEEDED");
  const customerName = [order.user.firstName, order.user.lastName].filter(Boolean).join(" ") || "بدون نام";
  const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
  // Ready to paste into a courier's booking form.
  const addressText = [
    `گیرنده: ${order.receiverName}`,
    `موبایل: ${order.receiverPhone}`,
    `نشانی: ${order.province}، ${order.city}، ${order.fullAddress}`,
    order.postalCode ? `کد پستی: ${order.postalCode}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <>
      <PageHeader title={`سفارش #${faDigits(order.number)}`} backHref="/admin/orders">
        <StatusBadge status={order.status} />
        <Link href={`/admin/invoice/${order.number}`} target="_blank" className="btn-ghost py-2 text-xs">
          <Printer className="size-4" /> چاپ فاکتور و برچسب
        </Link>
        <a href={`/api/admin/orders/${order.number}/invoice`} download className="btn-ghost py-2 text-xs">
          <Download className="size-4" /> فاکتور مشتری (PDF)
        </a>
      </PageHeader>
      <HelpBox
        items={[
          "دکمه‌های «اقدام بعدی» فقط کارهای مجاز برای وضعیت فعلی را نشان می‌دهند؛ مسیر معمول: شروع آماده‌سازی ← ثبت ارسال (با روش ارسال و کد رهگیری) ← تحویل شد.",
          "با هر تغییر وضعیت، اگر تیک «اطلاع‌رسانی به مشتری» زده باشد، یک اعلان در حساب مشتری ثبت می‌شود. در «تاریخچه» نوشته می‌شود هر تغییر را چه کسی انجام داده است.",
          "لغو یا مرجوعی، موجودی کالاها را به انبار برمی‌گرداند و بازگشایی سفارش، دوباره از موجودی کم می‌کند.",
          "دکمه «کپی نام، تلفن و نشانی» اطلاعات گیرنده را برای ثبت مرسوله در سایت پست یا تیپاکس کپی می‌کند.",
          "یادداشت داخلی فقط برای مدیران قابل مشاهده است.",
          "«فاکتور مشتری (PDF)» همان فاکتوری است که مشتری در حساب کاربری خود می‌بیند و دانلود می‌کند (بدون برچسب پستی). سفارش پرداخت‌نشده «پیش‌فاکتور» دارد.",
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          {/* Summary strip */}
          <section className="card grid grid-cols-2 gap-4 p-5 text-[13px] md:grid-cols-4">
            <div className="flex flex-col gap-1"><span className="text-xs text-muted">زمان ثبت (تهران)</span><b>{faDateTime(order.createdAt)}</b></div>
            <div className="flex flex-col gap-1"><span className="text-xs text-muted">مبلغ کل</span><b>{rial(order.total)} ریال</b></div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted">پرداخت</span>
              <b className={paid ? "text-success" : "text-warning"}>
                {order.paymentMethod === "ONLINE" ? "آنلاین" : "در محل"} — {paid ? "پرداخت‌شده" : "پرداخت‌نشده"}
              </b>
            </div>
            <div className="flex flex-col gap-1"><span className="text-xs text-muted">ارسال</span><b>{order.carrier ?? shipping.methods[order.shippingMethod].title}{order.shippingCollect && <span className="text-xs font-bold text-muted"> (پس‌کرایه)</span>}</b></div>
          </section>

          {/* Items */}
          <section className="card overflow-hidden" aria-labelledby="items">
            <h2 id="items" className="p-5 pb-3 text-base font-black">اقلام سفارش ({faDigits(itemCount)} عدد)</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-[13px]">
                <thead className="bg-canvas text-muted">
                  <tr>
                    <th className="px-5 py-3 text-right font-bold">کالا</th>
                    <th className="px-3 py-3 text-right font-bold">تعداد</th>
                    <th className="px-3 py-3 text-right font-bold">قیمت واحد</th>
                    <th className="px-5 py-3 text-right font-bold">جمع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {order.items.map((i) => (
                    <tr key={i.id}>
                      <td className="px-5 py-3">
                        <span className="flex items-center gap-3">
                          <span className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-surface">
                            {i.product?.images[0] && <Image src={i.product.images[0].url} alt="" fill sizes="44px" className="object-cover" />}
                          </span>
                          <span className="flex flex-col gap-0.5">
                            <b>{i.name}</b>
                            <span className="text-[11px] text-muted" dir="ltr">{i.sku}</span>
                            {i.product && (
                              <span className={`text-[11px] font-bold ${i.product.stock > 0 ? "text-success" : "text-brand"}`}>{i.product.stock > 0 ? "الان موجود است" : "الان ناموجود است"}</span>
                            )}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-3 font-bold">{faDigits(i.quantity)}</td>
                      <td className="px-3 py-3">{rial(i.unitPrice)}</td>
                      <td className="px-5 py-3 font-bold">{rial(i.unitPrice * i.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="flex flex-col gap-3 border-t border-line p-5">
              <SummaryRow label="جمع کالاها" value={order.subtotal} />
              {order.discount > 0 && <SummaryRow label={order.discountCode ? `تخفیف (${order.discountCode})` : "تخفیف"} value={order.discount} tone="red" />}
              <SummaryRow label={`ارسال — ${shipping.methods[order.shippingMethod].title}`} value={order.shippingCost} text={shippingBadge(order.shippingCost, order.shippingCollect)} />
              <SummaryRow label="مبلغ کل" value={order.total} strong />
            </dl>
          </section>

          {/* Customer + shipping */}
          <div className="grid gap-6 md:grid-cols-2">
            <section className="card flex flex-col gap-3 p-5 text-[13px]" aria-labelledby="customer">
              <h2 id="customer" className="flex items-center gap-2 text-base font-black"><UserRound className="size-5 text-muted" /> مشتری</h2>
              <p className="text-sm font-bold">{customerName}</p>
              <div className="flex flex-wrap items-center gap-3">
                <span dir="ltr">{faDigits(order.user.phone)}</span>
                <a href={`tel:${order.user.phone}`} className="flex items-center gap-1 rounded-lg bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
                  <Phone className="size-3.5" /> تماس
                </a>
                <OrderChatButton orderId={order.id} number={order.number} phone={order.user.phone} name={customerName} />
              </div>
              {order.user.nationalCode && <p>کد ملی: {faDigits(order.user.nationalCode)}</p>}
              <p className="text-muted">
                {faDigits(customerStats._count)} سفارش موفق · مجموع خرید {rial(customerStats._sum.total ?? 0)} ریال
              </p>
              <Link href={`/admin/orders?q=${order.user.phone}`} className="text-xs font-bold text-info hover:underline">همه سفارش‌های این مشتری</Link>
            </section>

            <section className="card flex flex-col gap-3 p-5 text-[13px]" aria-labelledby="ship">
              <div className="flex items-center justify-between">
                <h2 id="ship" className="text-base font-black">ارسال به</h2>
                <ShippingEditButton
                  orderId={order.id}
                  shipping={{ receiverName: order.receiverName, receiverPhone: order.receiverPhone, province: order.province, city: order.city, postalCode: order.postalCode, fullAddress: order.fullAddress }}
                />
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <b>{order.receiverName}</b>
                <span dir="ltr">{faDigits(order.receiverPhone)}</span>
                {order.receiverPhone !== order.user.phone && (
                  <a href={`tel:${order.receiverPhone}`} className="flex items-center gap-1 rounded-lg bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
                    <Phone className="size-3.5" /> تماس با گیرنده
                  </a>
                )}
              </p>
              <p className="leading-7">{order.province}، {order.city}، {order.fullAddress}</p>
              {pickup ? (
                <p className="rounded-lg bg-info-soft px-3 py-2 text-xs font-bold text-info">مشتری «تحویل حضوری از فروشگاه» را انتخاب کرده؛ وقتی سفارش آماده شد با او تماس بگیرید.</p>
              ) : order.postalCode ? (
                <p>کد پستی: {faDigits(order.postalCode)}</p>
              ) : (
                <p className="flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs font-bold text-warning">
                  <AlertTriangle className="size-4 shrink-0" /> کد پستی وارد نشده؛ با گیرنده تماس بگیرید و با «ویرایش» ثبت کنید.
                </p>
              )}
              {(order.carrier || order.trackingCode) && (
                <p className="flex flex-wrap items-center gap-1 rounded-lg bg-canvas px-3 py-2">
                  {order.carrier}
                  {order.trackingCode && <> — کد رهگیری: <b dir="ltr">{order.trackingCode}</b> <CopyButton value={order.trackingCode} /></>}
                </p>
              )}
              <div className="-mr-2">
                <CopyButton value={addressText} label="کپی نام، تلفن و نشانی (برای ثبت در پست / تیپاکس)" />
              </div>
            </section>
          </div>

          {/* Payments */}
          <section className="card flex flex-col gap-3 p-5" aria-labelledby="payments">
            <h2 id="payments" className="text-base font-black">تراکنش‌ها</h2>
            {order.payments.length === 0 ? (
              <p className="text-sm text-muted">{order.paymentMethod === "COD" ? "پرداخت در محل؛ هنوز دریافت وجه ثبت نشده است." : "تراکنشی ثبت نشده است."}</p>
            ) : (
              <ul className="flex flex-col gap-2 text-[13px]">
                {order.payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2.5">
                    <span>{GATEWAY[p.gateway] ?? p.gateway} — {rial(p.amount)} ریال</span>
                    <span className={p.status === "SUCCEEDED" ? "font-bold text-success" : p.status === "FAILED" ? "text-brand" : "text-muted"}>
                      {p.status === "SUCCEEDED" ? `موفق${p.refId ? ` · مرجع ${p.refId}` : ""}` : p.status === "FAILED" ? "ناموفق" : "در انتظار"}
                    </span>
                    <span className="text-muted">{faDateTime(p.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-6">
          <section className="card flex flex-col gap-3 p-5" aria-labelledby="next">
            <h2 id="next" className="text-base font-black">اقدام بعدی</h2>
            <OrderActions
              orderId={order.id}
              number={faDigits(order.number)}
              status={order.status}
              paymentMethod={order.paymentMethod}
              hasPayment={!!paid}
              total={rial(order.total)}
              carrier={order.carrier ?? DEFAULT_CARRIER[order.shippingMethod]}
              pickup={pickup}
              trackingCode={order.trackingCode}
            />
          </section>

          <section className="card flex flex-col gap-3 p-5" aria-labelledby="note">
            <h2 id="note" className="text-base font-black">یادداشت داخلی</h2>
            <AdminNoteForm orderId={order.id} note={order.adminNote} />
          </section>

          <section className="card flex flex-col gap-3 p-5" aria-labelledby="history">
            <h2 id="history" className="text-base font-black">تاریخچه</h2>
            <ol className="flex flex-col gap-4 border-r-2 border-line pr-4">
              {order.events.map((e) => (
                <li key={e.id} className="relative text-[13px]">
                  <span className="absolute -right-[23px] top-1 size-3 rounded-full border-2 border-white bg-subtle" aria-hidden />
                  <p className="font-bold">{ORDER_STATUS[e.status].label}</p>
                  {e.note && <p className="leading-6 text-muted">{e.note}</p>}
                  <p className="text-[11px] text-muted">
                    {faDateTime(e.createdAt)}
                    {e.actor && <> · توسط {[e.actor.firstName, e.actor.lastName].filter(Boolean).join(" ") || faDigits(e.actor.phone)}</>}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}
