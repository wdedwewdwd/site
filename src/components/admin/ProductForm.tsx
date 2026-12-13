"use client";

import Image from "next/image";
import { useActionState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import { saveProduct, type ProductFormState } from "@/app/actions/admin/products";
import { Field } from "@/components/ui/Field";
import { splitProductSpecs } from "@/lib/product-specs";
import { BrandManager, type BrandRow } from "./BrandManager";
import { CarModelManager, type CarRow } from "./CarModelManager";
import { ProductPriceFields } from "./ProductPriceFields";

type Opt = { id: string; name: string };
type Product = {
  id: string; name: string; sku: string; oemCode: string | null; categoryId: string; brandId: string | null;
  price: number; compareAtPrice: number | null; stock: number; warranty: string | null; madeIn: string | null;
  weightGrams: number | null; description: string | null; specs: unknown; isActive: boolean; isFeatured: boolean;
  images: { id: string; url: string }[]; fitments: { carModelId: string }[];
};

export function ProductForm({ product, categories, brands, cars, back = "" }: { product?: Product; categories: Opt[]; brands: BrandRow[]; cars: CarRow[]; back?: string }) {
  const [state, action, pending] = useActionState<ProductFormState, FormData>(saveProduct, null);
  const [, start] = useTransition();
  // Submitting through onSubmit (not the form action) keeps everything typed when the server reports an error.
  const onSubmit = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const formData = new FormData(ev.currentTarget);
    start(() => action(formData));
  };
  const e = state?.errors ?? {};
  const { englishTitle, specs: technicalSpecs } = splitProductSpecs(product?.specs);
  const specs = technicalSpecs.map((s) => `${s.label}: ${s.value}`).join("\n");
  const fits = new Set(product?.fitments.map((f) => f.carModelId));

  return (
    <form onSubmit={onSubmit} className="grid gap-6 xl:grid-cols-[1fr_340px]" noValidate>
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <input type="hidden" name="back" value={back} />
      <div className="flex flex-col gap-6">
        <section className="card grid gap-5 p-5 md:grid-cols-2">
          <div className="md:col-span-2">
            <h2 className="text-base font-black">۱. اطلاعات پایه</h2>
            <p className="mt-1 text-xs text-muted">فیلدهای ستاره‌دار (*) الزامی هستند؛ بقیه اختیاری‌اند.</p>
          </div>
          <Field
            label="نام محصول *"
            name="name"
            defaultValue={product?.name}
            error={e.name}
            className="md:col-span-2"
            placeholder="لنت ترمز دیسکی چرخ جلو مناسب پژو ۲۰۶ تیپ ۵"
            hint="نوع قطعه، مدل خودرو و مشخصات متمایزکننده را بنویسید."
            required
          />
          <Field
            label="عنوان انگلیسی"
            name="englishTitle"
            dir="ltr"
            defaultValue={englishTitle}
            maxLength={200}
            error={e.englishTitle}
            className="md:col-span-2"
            placeholder="Front Disc Brake Pads for Peugeot 206 Type 5"
            hint="این عنوان زیر نام فارسی محصول نمایش داده می‌شود و به ترب ارسال می‌شود."
          />
          <Field
            label="کد کالا (SKU)"
            name="sku"
            dir="ltr"
            defaultValue={product?.sku}
            error={e.sku}
            hint="کد داخلی انبار شما. اگر خالی بگذارید خودکار ساخته می‌شود."
          />
          <Field
            label="کد فنی قطعه (OEM)"
            name="oemCode"
            dir="ltr"
            defaultValue={product?.oemCode ?? ""}
            error={e.oemCode}
            hint="شماره فنی کارخانه که روی قطعه یا جعبه آن نوشته شده؛ مشتری می‌تواند با آن جستجو کند."
          />
          <div>
            <label htmlFor="f-cat" className="label">دسته‌بندی *</label>
            <select id="f-cat" name="categoryId" defaultValue={product?.categoryId} className="input" required>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-muted">دسته جدید را از منوی «دسته‌بندی‌ها» بسازید.</p>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label htmlFor="f-brand" className="label mb-0">برند</label>
              <BrandManager brands={brands} />
            </div>
            <select id="f-brand" name="brandId" defaultValue={product?.brandId ?? ""} className="input">
              <option value="">بدون برند</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.latin ? `${b.name} (${b.latin})` : b.name}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-muted">برند سازنده قطعه؛ در فیلتر برندها نمایش داده می‌شود.</p>
          </div>
          <Field label="کشور سازنده" name="madeIn" defaultValue={product?.madeIn ?? ""} error={e.madeIn} placeholder="مثلاً: آلمان" />
          <div className="md:col-span-2">
            <label htmlFor="f-desc" className="label">توضیحات محصول</label>
            <textarea id="f-desc" name="description" rows={5} maxLength={5000} defaultValue={product?.description ?? ""} className="input resize-y" placeholder="معرفی کوتاه قطعه، کیفیت، نکات نصب و ..." />
            <p className="mt-1.5 text-xs text-muted">در بخش «معرفی محصول» صفحه محصول نمایش داده می‌شود.</p>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="f-specs" className="label">مشخصات فنی</label>
            <textarea id="f-specs" name="specs" rows={4} maxLength={3000} defaultValue={specs} className="input resize-y" placeholder={"جنس: سرامیکی\nتعداد در بسته: ۴ عدد"} />
            <p className="mt-1.5 text-xs text-muted">هر ویژگی در یک خط، به شکل «عنوان: مقدار». در جدول مشخصات صفحه محصول نمایش داده می‌شود.</p>
          </div>
        </section>

        <section className="card flex flex-col gap-4 p-5">
          <div>
            <h2 className="text-base font-black">۲. تصاویر</h2>
            <p className="mt-1 text-xs text-muted">اولین تصویر، عکس اصلی محصول در فروشگاه است. عکس مربعی یا افقی با پس‌زمینه روشن بهترین نتیجه را دارد. برای حذف یک عکس، تیک «حذف» زیر آن را بزنید و ذخیره کنید.</p>
          </div>
          {product && product.images.length > 0 && (
            <ul className="flex flex-wrap gap-3">
              {product.images.map((img) => (
                <li key={img.id} className="flex flex-col items-center gap-1">
                  <span className="relative size-24 overflow-hidden rounded-lg bg-surface">
                    <Image src={img.url} alt="" fill sizes="96px" className="object-cover" />
                  </span>
                  <label className="flex items-center gap-1 text-xs text-brand">
                    <input type="checkbox" name="removeImage" value={img.id} className="accent-brand" /> حذف
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div>
            <label htmlFor="f-images" className="label">افزودن تصویر (JPG / PNG / WEBP، حداکثر ۴ مگابایت، انتخاب چند فایل با هم مجاز است)</label>
            <input id="f-images" name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple className="block w-full text-sm file:ml-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-4 file:py-2 file:font-bold file:text-brand" />
            {e.images && <p className="field-error">{e.images}</p>}
          </div>
        </section>

        <section className="card flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-black">۳. خودروهای سازگار</h2>
              <p className="mt-1 text-xs text-muted">خودروهایی را که این قطعه رویشان نصب می‌شود تیک بزنید. در صفحه محصول و فیلتر «سازگاری خودرو» استفاده می‌شود.</p>
            </div>
            <CarModelManager cars={cars} />
          </div>
          {cars.length === 0 ? (
            <p className="rounded-xl bg-canvas p-4 text-center text-xs text-muted">هنوز خودرویی تعریف نشده؛ با دکمه «مدیریت خودروها» اضافه کنید.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {cars.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="fitments" value={c.id} defaultChecked={fits.has(c.id)} className="size-4 accent-brand" />
                  {c.name}
                </label>
              ))}
            </div>
          )}
        </section>
      </div>

      <aside className="flex flex-col gap-6">
        <section className="card flex flex-col gap-4 p-5">
          <h2 className="text-base font-black">۴. قیمت و موجودی</h2>
          <ProductPriceFields price={product?.price} compareAtPrice={product?.compareAtPrice} errors={e} />
          <fieldset className="flex flex-col gap-2">
            <legend className="label">وضعیت موجودی *</legend>
            <div className="grid grid-cols-2 gap-2">
              {[
                { value: "1", label: "موجود", on: "peer-checked:border-success peer-checked:bg-success-soft peer-checked:text-success" },
                { value: "0", label: "ناموجود", on: "peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-brand" },
              ].map((o) => (
                <label key={o.value} className="cursor-pointer">
                  <input type="radio" name="available" value={o.value} defaultChecked={(product ? product.stock > 0 : true) === (o.value === "1")} className="peer sr-only" />
                  <span className={`flex items-center justify-center rounded-xl border border-line py-2.5 text-sm font-extrabold text-muted transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-brand ${o.on}`}>
                    {o.label}
                  </span>
                </label>
              ))}
            </div>
            {e.available ? (
              <p className="field-error">{e.available}</p>
            ) : (
              <p className="text-xs text-muted">«ناموجود» یعنی مشتری نمی‌تواند این کالا را بخرد.</p>
            )}
          </fieldset>
          <Field label="وزن بسته (گرم)" name="weightGrams" inputMode="numeric" dir="ltr" defaultValue={product?.weightGrams ?? ""} error={e.weightGrams} placeholder="1200" />
          <Field label="ضمانت" name="warranty" defaultValue={product?.warranty ?? ""} error={e.warranty} placeholder="مثلاً: ۱۲ ماهه آریزون یدک" />
        </section>
        <section className="card flex flex-col gap-3 p-5">
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" name="isActive" defaultChecked={product?.isActive ?? true} className="size-4 accent-brand" /> نمایش در فروشگاه
          </label>
          <p className="-mt-1 text-xs text-muted">بدون تیک، محصول برای مشتری‌ها پنهان می‌شود ولی حذف نمی‌شود.</p>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" name="isFeatured" defaultChecked={product?.isFeatured} className="size-4 accent-brand" /> محصول ویژه
          </label>
          <p className="-mt-1 text-xs text-muted">برای علامت‌گذاری محصولات منتخب.</p>
        </section>
        {(state?.error || Object.keys(e).length > 0) && (
          <p className="rounded-lg bg-brand-soft p-3 text-xs font-bold text-brand" role="alert">{state?.error ?? `لطفاً خطای فرم را برطرف کنید: ${Object.values(e)[0]}`}</p>
        )}
        <button type="submit" disabled={pending} className="btn-primary w-full">
          {pending && <LoaderCircle className="size-4 animate-spin" />}
          ذخیره محصول
        </button>
      </aside>
    </form>
  );
}
