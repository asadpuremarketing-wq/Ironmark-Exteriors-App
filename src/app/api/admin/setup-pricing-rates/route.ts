import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

/**
 * TEMPORARY, ONE-TIME USE: creates the pricing_rates table in production
 * (this project has no migrations folder — schema changes are applied via
 * `prisma db push`, which can't be run against a Vercel "sensitive" env var
 * from outside the deployed app) and seeds its default rows. Idempotent —
 * safe to hit more than once. Delete this route once confirmed working.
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

    const defaultRates: {
      service: string;
      unitLabel: string;
      ratePerUnit?: number;
      flatFee?: number;
      minimumPrice?: number;
      notes?: string;
    }[] = [
      { service: "Roofing", unitLabel: "square (100 sq ft)", notes: "Custom quote — priced per job." },
      { service: "Siding", unitLabel: "square (100 sq ft)" },
      {
        service: "Gutter Cleaning",
        unitLabel: "linear foot",
        minimumPrice: 150,
        notes:
          "Tiered flat pricing: $150 bungalow/small house, $250 two-storey under 2,500 sq ft, $350 larger homes. The $150 floor is used by default — adjust manually by house size.",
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
        ratePerUnit: 7,
        notes: "Material tiers: Aluminum $7/lf, Stainless Steel $9/lf, Leaf Filter/Micro Mesh $12/lf. Aluminum (cheapest) used as default — change per job material.",
      },
      {
        service: "Downspout Installation",
        unitLabel: "downspout",
        minimumPrice: 250,
        notes: "Minimum $250 for 1-storey, $450 for 2-storey. The $250 floor is used by default — adjust manually by house size.",
      },
      { service: "Downspout Repair", unitLabel: "downspout", minimumPrice: 200, notes: "Minimum charge $200." },
      { service: "Soffit & Fascia Repair", unitLabel: "linear foot", notes: "Custom quote — priced per job." },
      { service: "Windows", unitLabel: "window", minimumPrice: 150, notes: "Starts at $150, up to $500 depending on scope." },
      { service: "Painting", unitLabel: "sq ft", notes: "Custom quote based on rooms/scope." },
      { service: "Pressure Washing", unitLabel: "sq ft", minimumPrice: 150, notes: "Starts at $150, up to $500 depending on scope." },
    ];

    for (const rate of defaultRates) {
      const { service, unitLabel, ...overrides } = rate;
      await prisma.pricingRate.upsert({
        where: { service },
        // Always re-apply the known values on this one-time run — safe
        // because this route is deleted right after use.
        update: { unitLabel, ...overrides },
        create: { service, unitLabel, ...overrides },
      });
    }

    const count = await prisma.pricingRate.count();
    return NextResponse.json({ ok: true, message: `pricing_rates table ready, ${count} rows present.` });
  } catch (err) {
    console.error("[Admin Setup] Failed to set up pricing_rates:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to set up pricing_rates." },
      { status: 500 }
    );
  }
}
