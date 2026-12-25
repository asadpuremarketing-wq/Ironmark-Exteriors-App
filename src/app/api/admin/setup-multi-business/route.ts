import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

/**
 * TEMPORARY, ONE-TIME USE: applies the multi-business schema change to
 * production (businesses table + business_id on customers, expenses,
 * marketing_spend, pricing_rates, service_reminder_intervals,
 * business_settings), backfills every existing row to "Ironmark
 * Exteriors" (the only brand that existed before), and seeds "Ironmark
 * Carpet Cleaning"'s own settings/intervals/pricing rows. Same reasoning
 * as the earlier pricing-rates setup endpoint: this project applies
 * schema changes via `prisma db push`, which can't run against
 * production's "sensitive" DATABASE_URL from outside the deployed app.
 * Idempotent — safe to hit more than once. Delete this route once
 * confirmed working.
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
    // 1. Businesses table.
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "businesses" (
        "id" TEXT NOT NULL,
        "slug" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "businesses_pkey" PRIMARY KEY ("id")
      );
    `);
    await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "businesses_slug_key" ON "businesses"("slug");`);

    // 2. Seed the two businesses (fixed ids so the backfill below can
    // reference "exteriors" directly without a round trip).
    await prisma.$executeRawUnsafe(`
      INSERT INTO "businesses" ("id", "slug", "name")
      VALUES ('biz_exteriors', 'exteriors', 'Ironmark Exteriors')
      ON CONFLICT ("slug") DO NOTHING;
    `);
    await prisma.$executeRawUnsafe(`
      INSERT INTO "businesses" ("id", "slug", "name")
      VALUES ('biz_carpet_cleaning', 'carpet-cleaning', 'Ironmark Carpet Cleaning')
      ON CONFLICT ("slug") DO NOTHING;
    `);

    const exteriors = await prisma.business.findUniqueOrThrow({ where: { slug: "exteriors" } });
    const carpetCleaning = await prisma.business.findUniqueOrThrow({ where: { slug: "carpet-cleaning" } });

    // 3. Add business_id to every table that needs it, nullable first so
    // existing rows don't block the ALTER, backfill to Exteriors, then
    // tighten to NOT NULL + add the FK. Each step is safe to re-run.
    const tables: { table: string; fk: string }[] = [
      { table: "customers", fk: "customers_business_id_fkey" },
      { table: "expenses", fk: "expenses_business_id_fkey" },
      { table: "marketing_spend", fk: "marketing_spend_business_id_fkey" },
      { table: "pricing_rates", fk: "pricing_rates_business_id_fkey" },
      { table: "service_reminder_intervals", fk: "service_reminder_intervals_business_id_fkey" },
    ];

    for (const { table, fk } of tables) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "business_id" TEXT;`);
      await prisma.$executeRawUnsafe(
        `UPDATE "${table}" SET "business_id" = '${exteriors.id}' WHERE "business_id" IS NULL;`
      );
      await prisma.$executeRawUnsafe(`ALTER TABLE "${table}" ALTER COLUMN "business_id" SET NOT NULL;`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${fk}";`);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "${table}" ADD CONSTRAINT "${fk}"
        FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;
      `);
    }
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "customers_business_id_idx" ON "customers"("business_id");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "expenses_business_id_idx" ON "expenses"("business_id");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "marketing_spend_business_id_idx" ON "marketing_spend"("business_id");`);

    // 4. business_settings: used to be a single fixed-id singleton row —
    // now one row per business, unique on business_id.
    await prisma.$executeRawUnsafe(`ALTER TABLE "business_settings" ADD COLUMN IF NOT EXISTS "business_id" TEXT;`);
    await prisma.$executeRawUnsafe(`
      UPDATE "business_settings" SET "business_id" = '${exteriors.id}'
      WHERE "business_id" IS NULL AND "id" = 'singleton';
    `);
    // Any other old singleton-style row (shouldn't exist, but just in
    // case) also defaults to Exteriors rather than being left orphaned.
    await prisma.$executeRawUnsafe(`
      UPDATE "business_settings" SET "business_id" = '${exteriors.id}' WHERE "business_id" IS NULL;
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "business_settings" ALTER COLUMN "business_id" SET NOT NULL;`);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "business_settings" DROP CONSTRAINT IF EXISTS "business_settings_business_id_fkey";
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "business_settings" ADD CONSTRAINT "business_settings_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "business_settings_business_id_key" ON "business_settings"("business_id");
    `);

    // 5. Re-key the old single-column unique constraints on pricing_rates
    // and service_reminder_intervals to (business_id, service), since
    // "service" alone is no longer unique across two brands.
    await prisma.$executeRawUnsafe(`ALTER TABLE "pricing_rates" DROP CONSTRAINT IF EXISTS "pricing_rates_service_key";`);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "pricing_rates_business_id_service_key" ON "pricing_rates"("business_id", "service");
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "service_reminder_intervals" DROP CONSTRAINT IF EXISTS "service_reminder_intervals_service_key";
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "service_reminder_intervals_business_id_service_key" ON "service_reminder_intervals"("business_id", "service");
    `);

    // 6. Seed Carpet Cleaning's own settings/intervals/pricing rows —
    // same "$0 / unit structure only, never a guessed price" approach as
    // the original Exteriors seed.
    await prisma.businessSettings.upsert({
      where: { businessId: carpetCleaning.id },
      update: {},
      create: { businessId: carpetCleaning.id, businessName: "Ironmark Carpet Cleaning" },
    });

    const carpetIntervals = [
      { service: "Carpet Cleaning", months: 12 },
      { service: "Upholstery Cleaning", months: 12 },
      { service: "Area Rug Cleaning", months: 18 },
      { service: "Tile & Grout Cleaning", months: 18 },
    ];
    for (const interval of carpetIntervals) {
      await prisma.serviceReminderInterval.upsert({
        where: { businessId_service: { businessId: carpetCleaning.id, service: interval.service } },
        update: {},
        create: { ...interval, businessId: carpetCleaning.id },
      });
    }

    const carpetPricingRates = [
      { service: "Carpet Cleaning", unitLabel: "sq ft" },
      { service: "Upholstery Cleaning", unitLabel: "seat" },
      { service: "Area Rug Cleaning", unitLabel: "sq ft" },
      { service: "Stain & Odor Treatment", unitLabel: "area" },
      { service: "Carpet Repair & Restretching", unitLabel: "sq ft" },
      { service: "Tile & Grout Cleaning", unitLabel: "sq ft" },
    ];
    for (const rate of carpetPricingRates) {
      await prisma.pricingRate.upsert({
        where: { businessId_service: { businessId: carpetCleaning.id, service: rate.service } },
        update: {},
        create: { ...rate, businessId: carpetCleaning.id },
      });
    }

    const [customerCount, expenseCount, pricingCount, intervalCount] = await Promise.all([
      prisma.customer.count({ where: { businessId: exteriors.id } }),
      prisma.expense.count({ where: { businessId: exteriors.id } }),
      prisma.pricingRate.count(),
      prisma.serviceReminderInterval.count(),
    ]);

    return NextResponse.json({
      ok: true,
      message: `Businesses ready. Exteriors: ${customerCount} customers, ${expenseCount} expenses backfilled. ${pricingCount} pricing rates, ${intervalCount} intervals total across both brands.`,
    });
  } catch (err) {
    console.error("[Admin Setup] Failed to set up multi-business schema:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to set up multi-business schema." },
      { status: 500 }
    );
  }
}
