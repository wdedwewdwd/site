export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  // Recover queued messages if a restart interrupted the post-response task.
  const { dispatchOrderSms } = await import("./lib/order-sms");
  setInterval(() => void dispatchOrderSms(), 60_000).unref();
}
