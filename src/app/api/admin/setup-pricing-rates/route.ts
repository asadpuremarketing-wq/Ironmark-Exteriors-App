import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

type TierInput = { label: string; ratePerUnit?: number; flatFee?: number; minimumPrice?: number };
type RateInput = {
  service: string;
  unitLabel: string;
  ratePerUnit?: number;
  flatFee?: number;
  minimumPrice?: number;
  notes?: string;
  tiers?: TierInput[];
};

/**
 * TEMPORARY, ONE-TIME USE: creates the pricing_rates/pricing_tiers tables
 * in production (this project has no migrations folder — schema changes
 * are applied via `prisma db push`, which can't be run against a Vercel
 * "sensitive" env var from outside the deployed app) and applies the
 * owner's real rates, including tiered pricing for services that aren't a
 * single rate per unit. Idempotent — safe to hit more than once. Delete
 * this route once confirmed working.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (session.user.role !== "OWNER") {
    return NextResponse.json({ error: "Owner only." }, { status: 403 });
  }

  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "pricing_rates" (
        "id" TEXT NOT NULL,
        "service" TEXT NOT NULL,
        "unit_label" TEXT NOT NULL DEFAULT 'unit',
        "rate_per_unit" DECIMAL(10,2) NOT NULL DEFAULT 0,
        "flat_fee" DECIMAL(10,2) NOT NULL DEFAULT 0,
        "minimum_price" DECIMAL(10,2) NOT NULL DEFAULT 0,
        "notes" TEXT,
        "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "pricing_rates_pkey" PRIMARY KEY ("id")
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "pricing_rates_service_key" ON "pricing_rates"("service");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "pricing_tiers" (
        "id" TEXT NOT NULL,
        "pricing_rate_id" TEXT NOT NULL,
        "label" TEXT NOT NULL,
        "rate_per_unit" DECIMAL(10,2) NOT NULL DEFAULT 0,
        "flat_fee" DECIMAL(10,2) NOT NULL DEFAULT 0,
        "minimum_price" DECIMAL(10,2) NOT NULL DEFAULT 0,
        "sort_order" INTEGER NOT NULL DEFAULT 0,
        CONSTRAINT "pricing_tiers_pkey" PRIMARY KEY ("id")
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "pricing_tiers_pricing_rate_id_idx" ON "pricing_tiers"("pricing_rate_id");
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "pricing_tiers"
      DROP CONSTRAINT IF EXISTS "pricing_tiers_pricing_rate_id_fkey";
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "pricing_tiers"
      ADD CONSTRAINT "pricing_tiers_pricing_rate_id_fkey"
      FOREIGN KEY ("pricing_rate_id") REFERENCES "pricing_rates"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
    `);

    const defaultRates: RateInput[] = [
      { service: "Roofing", unitLabel: "square (100 sq ft)", notes: "Custom quote — priced per job." },
      { service: "Siding", unitLabel: "square (100 sq ft)" },
      {
        service: "Gutter Cleaning",
        unitLabel: "linear foot",
        notes: "Flat price by house size — see tiers below.",
        tiers: [
          { label: "Bungalow / Small House", minimumPrice: 150 },
          { label: "2-Storey (under 3,000 sq ft)", minimumPrice: 250 },
          { label: "2-Storey (3,000+ sq ft)", minimumPrice: 350 },
        ],
      },
      {
        service: "Gutter Installation",
        unitLabel: "linear foot",
        ratePerUnit: 15,
        notes: "Rate ranges $15–$18/linear foot depending on scope. $15 (low end) used as the default — adjust upward for harder jobs.",
      },
      { service: "Gutter Repair", unitLabel: "linear foot", minimumPrice: 200, notes: "Minimum charge $200, no fixed per-foot rate." },
      {
        service: "Gutter Guards",
        unitLabel: "linear foot",
        notes: "Price by material — see tiers below.",
        tiers: [
          { label: "Aluminum", ratePerUnit: 7 },
          { label: "Stainless Steel", ratePerUnit: 9 },
          { label: "Leaf Filter / Micro Mesh", ratePerUnit: 12 },
        ],
      },
      {
        service: "Downspout Installation",
        unitLabel: "downspout",
        notes: "Flat price by house size — see tiers below.",
        tiers: [
          { label: "1-Storey", minimumPrice: 250 },
          { label: "2-Storey", minimumPrice: 450 },
        ],
      },
      { service: "Downspout Repair", unitLabel: "downspout", minimumPrice: 200, notes: "Minimum charge $200." },
      { service: "Soffit & Fascia Repair", unitLabel: "linear foot", notes: "Custom quote — priced per job." },
      { service: "Windows", unitLabel: "window", minimumPrice: 150, notes: "Starts at $150, up to $500 depending on scope." },
      { service: "Painting", unitLabel: "sq ft", notes: "Custom quote based on rooms/scope." },
      { service: "Pressure Washing", unitLabel: "sq ft", minimumPrice: 150, notes: "Starts at $150, up to $500 depending on scope." },
    ];

    for (const rate of defaultRates) {
      const { service, unitLabel, tiers, ...overrides } = rate;
      const row = await prisma.pricingRate.upsert({
        where: { service },
        update: { unitLabel, ...overrides },
        create: { service, unitLabel, ...overrides },
      });

      if (tiers) {
        await prisma.pricingTier.deleteMany({ where: { pricingRateId: row.id } });
        await prisma.pricingTier.createMany({
          data: tiers.map((t, i) => ({
            pricingRateId: row.id,
            label: t.label,
            ratePerUnit: t.ratePerUnit ?? 0,
            flatFee: t.flatFee ?? 0,
            minimumPrice: t.minimumPrice ?? 0,
            sortOrder: i,
          })),
        });
      }
    }

    const rateCount = await prisma.pricingRate.count();
    const tierCount = await prisma.pricingTier.count();
    return NextResponse.json({ ok: true, message: `${rateCount} pricing rates, ${tierCount} tiers ready.` });
  } catch (err) {
    console.error("[Admin Setup] Failed to set up pricing_rates:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to set up pricing_rates." },
      { status: 500 }
    );
  }
}
