import Link from "next/link";
import { ArrowLeft, Boxes, LayoutGrid } from "lucide-react";
import { faDigits } from "@/lib/format";
import type { PopularSubcategory } from "@/lib/home-sections";
import { CategoryCover } from "@/components/ui/CategoryCover";

const tile = "group flex h-full flex-col items-center gap-2 rounded-2xl border border-transparent px-1.5 py-2 text-center transition-colors hover:border-line hover:bg-canvas focus-visible:-outline-offset-2 md:px-2 md:py-3";
const cover = "size-[72px] shrink-0 rounded-full md:size-[88px] lg:size-24";

/** Shortcuts to the subcategories with the most parts, plus «all categories». */
export function PopularParts({ items }: { items: PopularSubcategory[] }) {
  if (items.length === 0) return null;
  return (
    <section className="min-w-0 overflow-hidden rounded-xl2 border border-line bg-white shadow-sm" aria-labelledby="parts-title">
      <div className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b-2 border-brand bg-night px-3.5 py-2.5 text-white sm:px-5 md:px-6 md:py-3.5">
        <h2 id="parts-title" className="flex items-center gap-3 text-sm font-black sm:text-base md:text-lg">
          <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-brand-soft sm:grid" aria-hidden>
            <Boxes className="size-5" />
          </span>
          <span>خرید بر اساس نوع قطعه</span>
        </h2>
        <Link href="/categories" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs font-bold transition-colors hover:border-white/50 hover:bg-white/20 focus-visible:outline-white sm:gap-2 sm:px-3.5 sm:text-[13px]">
          همه انواع قطعه <ArrowLeft className="size-3.5" aria-hidden />
        </Link>
      </div>
      {/* Keep the horizontal list inside the panel on phones and show all shortcuts in a grid on wider screens. */}
      <ul className="no-scrollbar flex snap-x snap-proximity gap-1.5 overflow-x-auto overscroll-x-contain scroll-ps-3 p-3 md:grid md:snap-none md:grid-cols-5 md:gap-2 md:overflow-visible md:p-4 lg:grid-cols-7 lg:p-5">
        {items.map((c) => (
          <li key={c.slug} className="w-24 shrink-0 snap-start md:w-auto">
            <Link href={`/category/${c.slug}`} className={tile}>
              <span className={`${cover} relative overflow-hidden border border-line bg-surface shadow-sm transition-colors group-hover:border-brand`}>
                <CategoryCover image={c.image} icon={c.icon} sizes="(min-width: 1024px) 96px, (min-width: 768px) 88px, 72px" className="scale-110 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-125" />
              </span>
              <span className="flex flex-col items-center gap-0.5">
                <span className="line-clamp-2 text-xs font-extrabold leading-5 group-hover:text-brand md:text-[13px]">{c.name}</span>
                <span className="text-[11px] leading-4 text-muted">{faDigits(c.count)} قطعه</span>
              </span>
            </Link>
          </li>
        ))}
        <li className="w-24 shrink-0 snap-start md:w-auto">
          <Link href="/categories" className={tile}>
            <span className={`${cover} grid place-items-center border border-dashed border-brand bg-brand-soft text-brand transition-colors group-hover:bg-brand group-hover:text-white`}>
              <LayoutGrid className="size-7" aria-hidden />
            </span>
            <span className="text-xs font-extrabold leading-5 text-brand md:text-[13px]">همه دسته‌ها</span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
