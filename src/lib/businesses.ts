import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const BUSINESS_SLUGS = ["exteriors", "carpet-cleaning"] as const;
export type BusinessSlug = (typeof BUSINESS_SLUGS)[number];

export const BUSINESS_NAMES: Record<BusinessSlug, string> = {
  exteriors: "Ironmark Exteriors",
  "carpet-cleaning": "Ironmark Carpet Cleaning",
};

// Each brand's own service catalog — Carpet Cleaning jobs/leads pick from
// this list instead of Roofing/Siding/Gutters. Keep these in sync with
// src/lib/leads.ts's per-business export.
export const SERVICES_BY_BUSINESS: Record<BusinessSlug, string[]> = {
  exteriors: [
    "Roofing",
    "Siding",
    "Gutter Cleaning",
    "Gutter Installation",
    "Gutter Repair",
    "Gutter Guards",
    "Downspout Installation",
    "Downspout Repair",
    "Soffit & Fascia Repair",
    "Windows",
    "Painting",
    "Pressure Washing",
    "Other",
  ],
  "carpet-cleaning": [
    "Carpet Cleaning",
    "Upholstery Cleaning",
    "Sofa, Couch & Sectional Cleaning",
    "Carpeted Stair Cleaning",
    "Area Rug Cleaning",
    "Mattress Cleaning",
    "Pet Stain & Odour Removal",
    "Commercial Carpet Cleaning",
    "Other",
  ],
};

export function isBusinessSlug(value: string): value is BusinessSlug {
  return (BUSINESS_SLUGS as readonly string[]).includes(value);
}

export type BusinessOption = { id: string; slug: BusinessSlug; name: string };

/** Every Business row, in a stable display order (matches BUSINESS_SLUGS). */
export async function listBusinesses(): Promise<BusinessOption[]> {
  const rows = await prisma.business.findMany();
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  return BUSINESS_SLUGS.filter((slug) => bySlug.has(slug)).map((slug) => {
    const row = bySlug.get(slug)!;
    return { id: row.id, slug: slug as BusinessSlug, name: row.name };
  });
}

const ACTIVE_BUSINESS_COOKIE = "active_business";

/**
 * The currently selected brand tab ("All Businesses" when null/absent).
 * Stored in a plain cookie (not the session) so switching brands doesn't
 * require a server round-trip beyond setting it, and every server
 * component/page can read it the same way.
 */
export async function getActiveBusinessSlug(): Promise<BusinessSlug | null> {
  const store = await cookies();
  const value = store.get(ACTIVE_BUSINESS_COOKIE)?.value;
  return value && isBusinessSlug(value) ? value : null;
}

/** Resolves the active business slug to its actual Business row, or null for "All Businesses". */
export async function getActiveBusiness(): Promise<BusinessOption | null> {
  const slug = await getActiveBusinessSlug();
  if (!slug) return null;
  const row = await prisma.business.findUnique({ where: { slug } });
  return row ? { id: row.id, slug, name: row.name } : null;
}

export { ACTIVE_BUSINESS_COOKIE };
