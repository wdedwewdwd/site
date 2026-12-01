"use client";

import { useTransition } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { addToCart } from "@/app/actions/cart";
import { toast, toastCartAdded } from "@/components/ui/Toaster";

type Props = {
  productId: string;
  disabled?: boolean;
  variant?: "icon" | "pill" | "full";
  className?: string;
};

export function AddToCartButton({ productId, disabled, variant = "icon", className = "" }: Props) {
  const [pending, start] = useTransition();

  const onClick = () =>
    start(async () => {
      const res = await addToCart({ productId });
      if (!res.ok) return toast(res.error, "error");
      toastCartAdded(res.message);
    });

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || pending}
        aria-label="افزودن به سبد خرید"
        className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand text-white transition-colors hover:bg-brand-dark disabled:bg-subtle"
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
      </button>
    );
  }
  if (variant === "pill") {
    const soldOut = disabled && !pending;
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || pending}
        className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold ${soldOut ? "bg-surface text-muted" : "bg-brand-soft text-brand active:bg-brand active:text-white"}`}
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : !soldOut && <Plus className="size-4" />}
        {soldOut ? "ناموجود" : "افزودن"}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || pending}
      className={`btn-primary min-w-40 ${className}`}
    >
      {pending && <LoaderCircle className="size-4 animate-spin" />}
      افزودن به سبد خرید
    </button>
  );
}
