"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, MessagesSquare } from "lucide-react";
import { staffSendChat } from "@/app/actions/admin/chat";
import { Composer } from "@/components/chat/parts";
import { Modal } from "@/components/ui/Modal";
import { faDigits } from "@/lib/format";

const replies = [
  "سلام، وقت بخیر. برای هماهنگی ارسال سفارش، لطفاً همین‌جا پیام بدهید.",
  "سلام، لطفاً کد پستی ۱۰ رقمی نشانی تحویل را بفرستید.",
  "سلام، لطفاً مدل، تیپ و سال ساخت خودرو را برای بررسی سازگاری قطعه بفرستید.",
];

type Props = { orderId: string; number: number; phone: string; name: string; compact?: boolean };

export function OrderChatButton({ orderId, number, phone, name, compact }: Props) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const busy = useRef(false);
  const label = `پیام به مشتری سفارش ${faDigits(number)}`;

  function close() {
    if (busy.current) return;
    setOpen(false);
    setSentTo(null);
    setError(null);
  }

  async function send(body: string, image: File | null) {
    if (busy.current) return false;
    busy.current = true;
    setSending(true);
    setError(null);
    const data = new FormData();
    data.set("orderId", orderId);
    data.set("body", body);
    if (image) data.set("image", image);
    try {
      const result = await staffSendChat(data);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      setSentTo(result.message.conversationId);
      return true;
    } catch {
      setError("ارسال تأیید نشد. پیش از تلاش دوباره، گفتگوی آنلاین را بررسی کنید.");
      return false;
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button" aria-label={label} title={label} aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={compact
          ? "relative z-10 -my-2 grid size-9 shrink-0 place-items-center rounded-lg text-info hover:bg-surface"
          : "flex items-center gap-1 rounded-lg bg-info-soft px-2.5 py-1 text-xs font-bold text-info"}
      >
        <MessagesSquare className="size-4" aria-hidden />
        {!compact && "پیام به مشتری"}
      </button>
      {open && createPortal(
        <Modal open onClose={close} title={label} description={`${name} · ${faDigits(phone)}`}>
          {sentTo ? (
            <div className="flex flex-col gap-5">
              <p role="status" className="flex items-center gap-2 text-sm font-bold text-success">
                <CheckCircle2 className="size-5 shrink-0" aria-hidden /> پیام و اعلان در حساب خریدار ثبت شد.
              </p>
              <div className="flex flex-wrap gap-2">
                <Link href={`/admin/chat?c=${sentTo}`} className="btn-primary">ادامه گفتگو</Link>
                <button type="button" className="btn-ghost" onClick={close}>بستن</button>
              </div>
            </div>
          ) : (
            <>
              <p className="mb-3 text-xs leading-6 text-muted">
                شماره سفارش خودکار به پیام اضافه می‌شود. خریدار پیام را در گفتگوی آنلاین و اعلان‌های سایت می‌بیند.
              </p>
              <Composer onSend={send} disabled={sending} quickReplies={replies}
                placeholder="پیام برای خریدار…" error={error}
                notice={sending && <p role="status" className="mb-2 text-xs text-muted">در حال ارسال…</p>} />
            </>
          )}
        </Modal>,
        document.body,
      )}
    </>
  );
}
