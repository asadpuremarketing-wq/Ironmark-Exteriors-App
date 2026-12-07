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

    const defaultRates: { service: string; unitLabel: string }[] = [
      { service: "Roofing", unitLabel: "square (100 sq ft)" },
      { service: "Siding", unitLabel: "square (100 sq ft)" },
      { service: "Gutter Cleaning", unitLabel: "linear foot" },
      { service: "Gutter Installation", unitLabel: "linear foot" },
      { service: "Gutter Repair", unitLabel: "linear foot" },
      { service: "Gutter Guards", unitLabel: "linear foot" },
      { service: "Downspout Installation", unitLabel: "downspout" },
      { service: "Downspout Repair", unitLabel: "downspout" },
      { service: "Soffit & Fascia Repair", unitLabel: "linear foot" },
      { service: "Windows", unitLabel: "window" },
      { service: "Painting", unitLabel: "sq ft" },
      { service: "Pressure Washing", unitLabel: "sq ft" },
    ];

    for (const rate of defaultRates) {
      await prisma.pricingRate.upsert({
        where: { service: rate.service },
        update: {},
        create: rate,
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
