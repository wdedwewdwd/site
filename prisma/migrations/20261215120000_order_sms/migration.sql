CREATE TABLE "OrderSms" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "orderId" TEXT NOT NULL REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "audience" TEXT NOT NULL CHECK ("audience" IN ('admin', 'customer')),
  "phone" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'sending', 'accepted', 'failed', 'unknown', 'skipped')),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "OrderSms_orderId_audience_phone_key" ON "OrderSms"("orderId", "audience", "phone");
CREATE INDEX "OrderSms_status_createdAt_idx" ON "OrderSms"("status", "createdAt");
