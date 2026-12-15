import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { sendPattern } from "./iranpayamak";
import { getSmsConfig } from "./sms-settings";
import { phoneSchema } from "./validation";

export const ORDER_SMS_KEY = "order_sms";

const channel = z.object({
  enabled: z.boolean(),
  pattern: z.string().trim().refine((value) => !value || /^[A-Za-z0-9_-]{3,40}$/.test(value), "کد پترن معتبر نیست."),
  variable: z.string().trim().regex(/^[A-Za-z_][A-Za-z0-9_]{0,30}$/, "نام متغیر شماره سفارش را با حروف انگلیسی وارد کنید."),
});

export const orderSmsSchema = z.object({
  admin: channel,
  customer: channel,
  phones: z.array(phoneSchema).max(20, "حداکثر ۲۰ شماره مدیر می‌توانید ثبت کنید."),
}).superRefine(({ admin, customer, phones }, ctx) => {
  const error = (message: string) => ctx.addIssue({ code: "custom", message });
  if (new Set(phones).size !== phones.length) error("شماره تکراری است. هر شماره را فقط یک بار وارد کنید.");
  if (admin.enabled && !phones.length) error("برای فعال کردن اعلان مدیر، حداقل یک شماره اضافه کنید.");
  if (admin.enabled && !admin.pattern) error("کد پترن سفارش مدیر را وارد کنید.");
  if (customer.enabled && !customer.pattern) error("کد پترن تأیید خرید مشتری را وارد کنید.");
  if (admin.pattern && admin.pattern === customer.pattern) error("برای مدیر و مشتری دو پترن جداگانه وارد کنید.");
});

export type OrderSmsSettings = z.infer<typeof orderSmsSchema>;
const disabled = { enabled: false, pattern: "", variable: "order" };
const defaults: OrderSmsSettings = { admin: disabled, customer: disabled, phones: [] };

export async function getOrderSmsSettings(client: Pick<Prisma.TransactionClient, "setting"> = db) {
  const row = await client.setting.findUnique({ where: { key: ORDER_SMS_KEY } });
  if (!row) return defaults;
  try {
    return orderSmsSchema.parse(JSON.parse(row.value));
  } catch {
    console.error("[order-sms] Invalid configuration");
    return defaults;
  }
}

// Called only on the first paid transition, inside the order transaction. The
// recipient snapshot prevents new subscribers from receiving historical alerts.
export async function queueOrderSms(tx: Prisma.TransactionClient, orderId: string) {
  const config = await getOrderSmsSettings(tx);
  const jobs = config.admin.enabled ? config.phones.map((phone) => ({ orderId, audience: "admin", phone })) : [];
  if (config.customer.enabled) {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { user: { select: { phone: true } } } });
    jobs.push({ orderId, audience: "customer", phone: order.user.phone });
  }
  if (!jobs.length) return false;
  const createdAt = new Date();
  const inserted = await tx.orderSms.createMany({ data: jobs.map(job => ({ ...job, createdAt })), skipDuplicates: true });
  return inserted.count > 0;
}

async function deliver(id: string) {
  const claimed = await db.orderSms.updateMany({ where: { id, status: "queued" }, data: { status: "sending" } });
  if (!claimed.count) return;
  const [job, sms, config] = await Promise.all([
    db.orderSms.findUniqueOrThrow({
      where: { id },
      include: { order: { select: { status: true, number: true, user: { select: { phone: true } } } } },
    }),
    getSmsConfig(),
    getOrderSmsSettings(),
  ]);
  const admin = job.audience === "admin";
  const target = admin ? config.admin : config.customer;
  const allowed = admin ? config.phones.includes(job.phone) : job.phone === job.order.user.phone;
  const finish = (status: string) => db.orderSms.updateMany({ where: { id, status: "sending" }, data: { status } });
  if (!target.enabled || !allowed || ["CANCELLED", "REFUNDED", "PENDING_PAYMENT"].includes(job.order.status)) {
    return finish("skipped");
  }
  if (!sms.apiKey || !sms.line || sms.pattern === target.pattern) return finish("failed");
  const result = await sendPattern(sms.apiKey, {
    phone: job.phone, line: sms.line, pattern: target.pattern, variable: target.variable, value: String(job.order.number),
    requireConfirmation: true,
  });
  // The provider may already have accepted a timed-out request.
  return finish(result.ok ? "accepted" : result.uncertain ? "unknown" : "failed");
}

export async function dispatchOrderSms(orderId?: string) {
  try {
    if (!orderId) {
      await db.orderSms.updateMany({
        where: { status: "sending", updatedAt: { lt: new Date(Date.now() - 120_000) } },
        data: { status: "unknown" },
      });
    }
    const jobs = await db.orderSms.findMany({
      where: { orderId, status: "queued" }, orderBy: { createdAt: "asc" }, select: { id: true }, take: 25,
    });
    for (let i = 0; i < jobs.length; i += 5) {
      const results = await Promise.allSettled(jobs.slice(i, i + 5).map((job) => deliver(job.id)));
      if (results.some((r) => r.status === "rejected")) console.error("[order-sms] Delivery interrupted");
    }
  } catch {
    console.error("[order-sms] Queue unavailable");
  }
}
