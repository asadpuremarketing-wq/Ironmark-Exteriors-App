import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

/**
 * TEMPORARY, ONE-TIME USE: replaces Ironmark Carpet Cleaning's pricing
 * rates with the real published rates from ironmarkcarpetcleaning.ca/pricing
 * (fetched and confirmed, not guessed). The multi-business schema is
 * already live in production, so this just upserts normal Prisma rows —
 * no raw SQL needed. Removes orphaned services from the old placeholder
 * catalog that are no longer in SERVICES_BY_BUSINESS. Idempotent — safe to
 * hit more than once; each run replaces tiers for the services below with
 * the same values. Delete this route once confirmed working.
 */

type CarpetRateSeed = {
  service: string;
  unitLabel: string;
  notes?: string;
  ratePerUnit?: number;
  flatFee?: number;
  minimumPrice?: number;
  tiers?: { label: string; flatFee: number; sortOrder: number }[];
};

const CARPET_PRICING_RATES: CarpetRateSeed[] = [
  {
    service: "Carpet Cleaning",
    unitLabel: "room",
    notes:
      "$129 minimum booking (combine services to reach it). Additional room after 6: $50 each. Basements/open areas over 300 sq ft: custom quote.",
    tiers: [
      { label: "1 Standard Room", flatFee: 69, sortOrder: 0 },
      { label: "2 Rooms", flatFee: 129, sortOrder: 1 },
      { label: "3 Rooms", flatFee: 179, sortOrder: 2 },
      { label: "4 Rooms", flatFee: 229, sortOrder: 3 },
      { label: "5 Rooms", flatFee: 279, sortOrder: 4 },
      { label: "6 Rooms", flatFee: 329, sortOrder: 5 },
      { label: "Oversized Room (151-300 sq ft)", flatFee: 99, sortOrder: 6 },
      { label: "Walk-in Closet (up to 50 sq ft)", flatFee: 25, sortOrder: 7 },
    ],
  },
  {
    service: "Upholstery Cleaning",
    unitLabel: "item",
    notes: "$129 minimum booking (combine services to reach it).",
    tiers: [
      { label: "Ottoman", flatFee: 39, sortOrder: 0 },
      { label: "Dining Chair (Seat Only)", flatFee: 19, sortOrder: 1 },
      { label: "Dining Chair (Seat and Back)", flatFee: 29, sortOrder: 2 },
      { label: "Fully Upholstered Dining Chair", flatFee: 39, sortOrder: 3 },
      { label: "Chaise Lounge", flatFee: 89, sortOrder: 4 },
    ],
  },
  {
    service: "Sofa, Couch & Sectional Cleaning",
    unitLabel: "item",
    notes: "$129 minimum booking (combine services to reach it). Delicate fabrics need a custom quote.",
    tiers: [
      { label: "Armchair", flatFee: 69, sortOrder: 0 },
      { label: "Recliner", flatFee: 79, sortOrder: 1 },
      { label: "Loveseat (2-Seater)", flatFee: 109, sortOrder: 2 },
      { label: "Sofa (3-Seater)", flatFee: 139, sortOrder: 3 },
      { label: "Sofa (4-Seater)", flatFee: 169, sortOrder: 4 },
      { label: "Sofa (5-Seater)", flatFee: 199, sortOrder: 5 },
      { label: "L-Shaped Sectional (up to 5 Seats)", flatFee: 229, sortOrder: 6 },
      { label: "Large L-Shaped Sectional (6-7 Seats)", flatFee: 279, sortOrder: 7 },
      { label: "U-Shaped Sectional (up to 8 Seats)", flatFee: 349, sortOrder: 8 },
    ],
  },
  {
    service: "Carpeted Stair Cleaning",
    unitLabel: "item",
    notes: "$129 minimum booking (combine services to reach it). Additional stair step beyond 14: $6 each.",
    tiers: [
      { label: "Hallway (up to 20 ft)", flatFee: 39, sortOrder: 0 },
      { label: "Staircase (up to 14 Steps)", flatFee: 79, sortOrder: 1 },
      { label: "Stair Landing", flatFee: 20, sortOrder: 2 },
    ],
  },
  {
    service: "Area Rug Cleaning",
    unitLabel: "rug",
    notes:
      "$129 minimum booking (combine services to reach it). Wool, silk, Persian and delicate rugs: individual assessment, custom quote.",
    tiers: [
      { label: "Runner (up to 2.5 x 8 ft)", flatFee: 39, sortOrder: 0 },
      { label: "Up to 4 x 6 ft", flatFee: 49, sortOrder: 1 },
      { label: "Up to 5 x 8 ft", flatFee: 69, sortOrder: 2 },
      { label: "Up to 6 x 9 ft", flatFee: 89, sortOrder: 3 },
      { label: "Up to 8 x 10 ft", flatFee: 109, sortOrder: 4 },
      { label: "Up to 9 x 12 ft", flatFee: 139, sortOrder: 5 },
      { label: "Up to 10 x 14 ft", flatFee: 179, sortOrder: 6 },
    ],
  },
  {
    service: "Mattress Cleaning",
    unitLabel: "mattress",
    notes: "$129 minimum booking (combine services to reach it).",
    tiers: [
      { label: "Twin - One Side", flatFee: 79, sortOrder: 0 },
      { label: "Twin - Both Sides", flatFee: 119, sortOrder: 1 },
      { label: "Double - One Side", flatFee: 99, sortOrder: 2 },
      { label: "Double - Both Sides", flatFee: 149, sortOrder: 3 },
      { label: "Queen - One Side", flatFee: 109, sortOrder: 4 },
      { label: "Queen - Both Sides", flatFee: 169, sortOrder: 5 },
      { label: "King - One Side", flatFee: 129, sortOrder: 6 },
      { label: "King - Both Sides", flatFee: 199, sortOrder: 7 },
    ],
  },
  {
    service: "Pet Stain & Odour Removal",
    unitLabel: "affected area",
    ratePerUnit: 39,
    minimumPrice: 129,
    notes:
      "Pet enzyme stain treatment: $39/affected area (used as the default rate here). Also offered: odour treatment $35/room or item, excessive pet hair removal $29/room or item, heavy stain treatment $29/affected area, carpet stain protection $35/room. $129 minimum booking.",
  },
  {
    service: "Commercial Carpet Cleaning",
    unitLabel: "job",
    notes: "Priced individually — custom quote.",
  },
];

const CURRENT_SERVICES = new Set(CARPET_PRICING_RATES.map((r) => r.service));

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (session.user.role !== "OWNER") {
    return NextResponse.json({ error: "Owner only." }, { status: 403 });
  }

  try {
    const carpetCleaning = await prisma.business.findUnique({ where: { slug: "carpet-cleaning" } });
    if (!carpetCleaning) {
      return NextResponse.json(
        { error: "Ironmark Carpet Cleaning business not found — run the multi-business migration first." },
        { status: 400 }
      );
    }

    // Remove orphaned rows from the old placeholder catalog (service names
    // that no longer appear in SERVICES_BY_BUSINESS for this brand).
    const existing = await prisma.pricingRate.findMany({ where: { businessId: carpetCleaning.id } });
    const orphanIds = existing.filter((r) => !CURRENT_SERVICES.has(r.service)).map((r) => r.id);
    if (orphanIds.length > 0) {
      await prisma.pricingTier.deleteMany({ where: { pricingRateId: { in: orphanIds } } });
      await prisma.pricingRate.deleteMany({ where: { id: { in: orphanIds } } });
    }

    for (const rate of CARPET_PRICING_RATES) {
      const row = await prisma.pricingRate.upsert({
        where: { businessId_service: { businessId: carpetCleaning.id, service: rate.service } },
        update: {
          unitLabel: rate.unitLabel,
          notes: rate.notes ?? null,
          ratePerUnit: rate.ratePerUnit ?? 0,
          flatFee: rate.flatFee ?? 0,
          minimumPrice: rate.minimumPrice ?? 0,
        },
        create: {
          service: rate.service,
          unitLabel: rate.unitLabel,
          notes: rate.notes ?? null,
          ratePerUnit: rate.ratePerUnit ?? 0,
          flatFee: rate.flatFee ?? 0,
          minimumPrice: rate.minimumPrice ?? 0,
          businessId: carpetCleaning.id,
        },
      });

      // Replace tiers wholesale — simplest way to stay idempotent.
      await prisma.pricingTier.deleteMany({ where: { pricingRateId: row.id } });
      if (rate.tiers && rate.tiers.length > 0) {
        await prisma.pricingTier.createMany({
          data: rate.tiers.map((t) => ({
            pricingRateId: row.id,
            label: t.label,
            flatFee: t.flatFee,
            ratePerUnit: 0,
            minimumPrice: 0,
            sortOrder: t.sortOrder,
          })),
        });
      }
    }

    return NextResponse.json({
      ok: true,
      message: `Carpet Cleaning pricing ready: ${CARPET_PRICING_RATES.length} services updated, ${orphanIds.length} orphaned rate(s) removed.`,
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
