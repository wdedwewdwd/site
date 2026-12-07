/**
 * Creates or updates a staff account with a fixed login code (4–6 digits for admins, 6 digits for support).
 * The staff member types this code on the normal login form instead of an SMS code.
 * Useful for setting up the first admin from the server shell.
 *
 *   npm run admin:set -- 09121234567            (asks for the code)
 *
 * Optional: --role=SUPPORT (default ADMIN).
 */
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";
import { normalizePhone, STAFF_CODE_LENGTH, staffCodeSchema, toEnDigits } from "../src/lib/validation";

async function readPassword(role: "ADMIN" | "SUPPORT") {
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const c of process.stdin) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8").trim();
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const pw = await rl.question(role === "ADMIN" ? "Login code (4-6 digits): " : "Login code (6 digits): ");
  rl.close();
  return pw.trim();
}

async function main() {
  const args = process.argv.slice(2);
  const phone = normalizePhone(args.find((a) => !a.startsWith("--")) ?? "");
  const role = args.includes("--role=SUPPORT") ? "SUPPORT" : "ADMIN";
  if (!phone) throw new Error("Usage: npm run admin:set -- 09xxxxxxxxx [--role=SUPPORT]");
  const pepper = process.env.OTP_PEPPER;
  if (!pepper || pepper.length < 32) throw new Error("OTP_PEPPER must be set (same value as the running site).");

  const password = toEnDigits(await readPassword(role));
  const parsed = staffCodeSchema(role).safeParse(password);
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  const weakStaffCode = password.length < STAFF_CODE_LENGTH;
  if (weakStaffCode) console.warn("WARNING: a 6-digit code is much harder to guess than a shorter one.");

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const passwordHash = await hashPassword(password, pepper);
    const user = await db.user.upsert({
      where: { phone },
      create: { phone, role, passwordHash, weakStaffCode },
      update: { role, passwordHash, weakStaffCode, isActive: true },
    });
    // A password change signs the account out everywhere.
    await db.session.deleteMany({ where: { userId: user.id } });
    await db.auditLog.create({ data: { actorId: user.id, action: "admin.password.set", meta: { via: "cli", role } } });
    console.log(`OK: ${phone} is ${role}. Sign in on the normal login page with this code.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
