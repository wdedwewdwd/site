import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { splitProductSpecs } from "./product-specs";
import { shopProductWhere } from "./settings";

const PAGE_SIZE = 100;
const API_VERSION = "torob_api_v3";
const productSort = z.enum(["date_added_desc", "date_updated_desc"]);
const httpUrl = z.string().max(1500).pipe(z.url({ protocol: /^https?$/ }));
const productKey = z.string().min(1).max(200).refine((value) => !value.includes("\0"));

export const torobRequestSchema = z.union([
  z.strictObject({ page_urls: z.array(httpUrl).min(1) }),
  z.strictObject({ page_uniques: z.array(productKey).min(1) }),
  z.strictObject({ page: z.number().int().min(1), sort: productSort }),
  z.strictObject({ sort: z.literal("product_id_desc"), cursor: productKey.optional() }),
]);

const select = {
  id: true,
  slug: true,
  name: true,
  description: true,
  specs: true,
  warranty: true,
  price: true,
  compareAtPrice: true,
  stock: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { name: true } },
  images: { select: { url: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
} satisfies Prisma.ProductSelect;

type Product = Prisma.ProductGetPayload<{ select: typeof select }>;

function productDetails(p: Product, site: URL) {
  const { englishTitle, specs } = splitProductSpecs(p.specs);
  const attributes = Object.fromEntries(specs.map(({ label, value }) => [label, value]));
  const available = p.stock > 0 && p.price > 0;
  const images = p.images.flatMap(({ url }) => {
    try {
      const link = new URL(url, site);
      const isProductImage = link.origin === site.origin && !link.username && !link.password && /^\/(?:media|images)\/products\//.test(link.pathname);
      return isProductImage && link.href.length <= 1000 ? [link.href] : [];
    } catch {
      return [];
    }
  });
  return {
    page_unique: p.id,
    page_url: new URL(`/product/${p.slug}`, site).href,
    title: p.name.slice(0, 500),
    subtitle: englishTitle.slice(0, 500) || undefined,
    // Torob expects toman even though our shop displays rial.
    current_price: available ? p.price : 0,
    old_price: available && p.compareAtPrice !== null && p.compareAtPrice > p.price ? p.compareAtPrice : null,
    availability: available,
    category_name: p.category.name.slice(0, 200),
    image_links: [...new Set(images)],
    short_desc: p.description?.trim().slice(0, 500) || null,
    spec: attributes,
    guarantee: p.warranty?.trim().slice(0, 200) || null,
    date_added: p.createdAt.toISOString(),
    date_updated: p.updatedAt.toISOString(),
  };
}

function slugFromUrl(value: string, site: URL) {
  const url = new URL(value);
  if (url.host !== site.host || url.username || url.password) return null;
  return /^\/product\/([a-z0-9-]{1,120})\/?$/.exec(url.pathname)?.[1] ?? null;
}

export async function listTorobProducts(query: z.infer<typeof torobRequestSchema>, site: URL) {
  const where = await shopProductWhere();
  const serialize = (rows: Product[]) => rows.map((row) => productDetails(row, site));

  if ("page" in query) {
    const { page, sort } = query;
    const orderBy: Prisma.ProductOrderByWithRelationInput[] = [
      sort === "date_updated_desc" ? { updatedAt: "desc" } : { createdAt: "desc" },
      { id: "desc" },
    ];
    return db.$transaction(async (tx) => {
      const total = await tx.product.count({ where });
      const max_pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const rows = page <= max_pages ? await tx.product.findMany({ where, orderBy, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, select }) : [];
      return { api_version: API_VERSION, current_page: page, total, max_pages, next_cursor: null, products: serialize(rows) };
    }, { isolationLevel: "RepeatableRead" });
  }

  if ("sort" in query) {
    const rows = await db.product.findMany({
      where: { ...where, ...(query.cursor ? { id: { lt: query.cursor } } : {}) },
      orderBy: { id: "desc" }, take: PAGE_SIZE + 1, select,
    });
    const page = rows.slice(0, PAGE_SIZE);
    return { api_version: API_VERSION, total: null, max_pages: null, next_cursor: rows.length > PAGE_SIZE ? page[PAGE_SIZE - 1].id : null, products: serialize(page) };
  }

  const byUrl = "page_urls" in query;
  const keys = [...new Set(byUrl ? query.page_urls.flatMap((url) => slugFromUrl(url, site) ?? []) : query.page_uniques)];
  const rows = keys.length ? await db.product.findMany({ where: { ...where, [byUrl ? "slug" : "id"]: { in: keys } }, select }) : [];
  const byKey = new Map(rows.map((p) => [byUrl ? p.slug : p.id, p]));
  const products = keys.flatMap((key) => {
    const match = byKey.get(key);
    return match ? [productDetails(match, site)] : [];
  });
  return { api_version: API_VERSION, current_page: 1, total: products.length, max_pages: 1, products };
}
