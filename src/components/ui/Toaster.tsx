"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, X } from "lucide-react";

type Message = { message: string; tone: "success" | "error" };
type Toast = Message & { id: number };
type CartToast = { id: number; message: string };
type ToastEvent = ({ kind: "message" } & Message) | { kind: "cart"; message: string };
const CART_TOAST_DURATION_MS = 5000;

function showToast(detail: ToastEvent) {
  window.dispatchEvent(new CustomEvent("app:toast", { detail }));
}

export function toast(message: string, tone: Message["tone"] = "success") {
  showToast({ kind: "message", message, tone });
}

export function toastCartAdded(message: string) {
  showToast({ kind: "cart", message });
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  const [cart, setCart] = useState<CartToast | null>(null);
  useEffect(() => {
    let id = 0;
    const onToast = (e: Event) => {
      const event = (e as CustomEvent<ToastEvent>).detail;
      if (event.kind === "cart") {
        setCart({ id: ++id, message: event.message });
        return;
      }
      const { message, tone } = event;
      const t = { id: ++id, message, tone };
      setItems((prev) => [...prev.slice(-2), t]);
      setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== t.id)), 3500);
    };
    window.addEventListener("app:toast", onToast);
    return () => window.removeEventListener("app:toast", onToast);
  }, []);

  useEffect(() => {
    if (!cart) return;
    const timer = window.setTimeout(() => setCart((current) => current?.id === cart.id ? null : current), CART_TOAST_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [cart]);

  return (
    <>
      <div role="status" className="sr-only">{cart && <span key={cart.id}>{cart.message}</span>}</div>
      {cart && <CartNotification key={cart.id} message={cart.message} close={() => setCart(null)} />}
      <div aria-live="polite" className="toaster-stack pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-8">
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold shadow-lg ${
              t.tone === "success" ? "bg-ink text-white" : "bg-brand text-white"
            }`}
          >
            {t.tone === "success" ? <CircleCheck className="size-4" /> : <CircleAlert className="size-4" />}
            {t.message}
          </div>
        ))}
      </div>
    </>
  );
}

function CartNotification({ message, close }: { message: string; close: () => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-[65] flex justify-center px-3 sm:top-[calc(1.25rem+env(safe-area-inset-top))] sm:px-5">
      <div className="pointer-events-auto w-full max-w-sm overflow-hidden rounded-2xl border border-line bg-white shadow-[0_12px_36px_-10px_rgba(26,29,32,0.3)] motion-safe:animate-fade-in">
        <div className="flex items-center gap-1 py-2 pe-2 ps-2.5 sm:gap-2 sm:ps-3">
          <Link href="/cart" onNavigate={close} aria-label="مشاهده سبد خرید"
            className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1 ps-1 focus-visible:outline-offset-0 sm:gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-success-soft text-success" aria-hidden><CircleCheck className="size-5" /></span>
            <span className="min-w-0">
              <span className="block text-sm leading-6 font-extrabold text-ink">{message}</span>
              <span className="inline-flex items-center gap-1 text-xs leading-5 font-bold text-brand group-hover:underline">
                مشاهده سبد خرید <ArrowLeft className="size-3.5" aria-hidden />
              </span>
            </span>
          </Link>
          <button type="button" onClick={close} aria-label="بستن اعلان سبد خرید"
            className="grid size-11 shrink-0 place-items-center rounded-xl text-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline-offset-0">
            <X className="size-4.5" aria-hidden />
          </button>
        </div>
        <div className="h-1 bg-success-soft" aria-hidden>
          <div className="h-full origin-right bg-success motion-safe:animate-[cart-toast-countdown_linear_forwards]" style={{ animationDuration: `${CART_TOAST_DURATION_MS}ms` }} />
        </div>
      </div>
    </div>
  );
}
