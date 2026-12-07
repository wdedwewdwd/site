"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { createSession, requireStaff } from "@/lib/auth/session";
import { hashPassword } from "@/lib/password";
import { checkStaffCode } from "@/lib/staff-code";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { STAFF_CODE_LENGTH, staffCodeSchema, toEnDigits } from "@/lib/validation";

export type ChangePasswordState = { ok: boolean; message: string } | null;

const digits = z.string().transform((v) => toEnDigits(v).trim());
const changeSchema = (role: "ADMIN" | "SUPPORT") => z
  .object({ current: digits, next: digits.pipe(staffCodeSchema(role)), confirm: digits })
  .refine((d) => d.next === d.confirm, { message: "تکرار کد جدید مطابقت ندارد", path: ["confirm"] });

/** Changes the signed-in staff member's fixed login code. */
export async function changeOwnPassword(_: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const staff = await requireStaff(["ADMIN", "SUPPORT"]);
  if (staff.role === "CUSTOMER") return { ok: false, message: "دسترسی به این بخش مجاز نیست." };
  const parsed = changeSchema(staff.role).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const rl = await rateLimit(`admin-pw-change:${staff.id}`, 5, 900);
  if (!rl.ok) return { ok: false, message: "تعداد تلاش‌ها زیاد است. بعداً تلاش کنید." };

  const user = await db.user.findUniqueOrThrow({ where: { id: staff.id } });
  if (!user.passwordHash || !(await checkStaffCode(user.id, parsed.data.current, user.passwordHash))) {
    return { ok: false, message: "کد فعلی اشتباه است." };
  }

  const passwordHash = await hashPassword(parsed.data.next, env.OTP_PEPPER);
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { passwordHash, weakStaffCode: parsed.data.next.length < STAFF_CODE_LENGTH } }),
    // Sign out every other device.
    db.session.deleteMany({ where: { userId: user.id } }),
  ]);
  await createSession(user.id);
  await db.auditLog.create({ data: { actorId: user.id, action: "admin.password.change", ip: await clientIp() } });
  return { ok: true, message: "کد ورود تغییر کرد و سایر دستگاه‌ها از حساب خارج شدند." };
}
