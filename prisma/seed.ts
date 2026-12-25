import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const BUSINESSES: { slug: string; name: string }[] = [
  { slug: "exteriors", name: "Ironmark Exteriors" },
  { slug: "carpet-cleaning", name: "Ironmark Carpet Cleaning" },
];

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_INITIAL_PASSWORD;

  if (!email || !password) {
    throw new Error(
      "ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD must be set in your environment (.env) before seeding."
    );
  }

  if (password.length < 8) {
    throw new Error("ADMIN_INITIAL_PASSWORD must be at least 8 characters.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const normalizedEmail = email.toLowerCase();

  const user = await prisma.user.upsert({
    where: { email: normalizedEmail },
    update: {
      passwordHash,
      role: "OWNER",
    },
    create: {
      name: "Owner",
      email: normalizedEmail,
      passwordHash,
      role: "OWNER",
    },
  });

  console.log(`Owner account ready: ${user.email} (role: ${user.role})`);

  // One login manages every brand run through this app. Upsert-only, so
  // re-running seed never touches a business that already exists.
  for (const b of BUSINESSES) {
    await prisma.business.upsert({ where: { slug: b.slug }, update: {}, create: b });
  }
  const exteriors = await prisma.business.findUniqueOrThrow({ where: { slug: "exteriors" } });
  const carpetCleaning = await prisma.business.findUniqueOrThrow({ where: { slug: "carpet-cleaning" } });
  console.log(`Businesses ready: ${BUSINESSES.map((b) => b.name).join(", ")}`);

  // One invoice-display settings row per business — same defaults as
  // before for Exteriors; Carpet Cleaning starts blank for the owner to
  // fill in under Settings (while that business tab is active).
  await prisma.businessSettings.upsert({
    where: { businessId: exteriors.id },
    update: {},
    create: { businessId: exteriors.id, businessName: "Ironmark Exteriors" },
  });
  await prisma.businessSettings.upsert({
    where: { businessId: carpetCleaning.id },
    update: {},
    create: { businessId: carpetCleaning.id, businessName: "Ironmark Carpet Cleaning" },
  });

  // Sensible default service reminder intervals for a roofing/siding/gutters
  // contractor. Upsert-only, so re-running seed never overwrites intervals
  // the owner has already customized in Settings.
  const defaultIntervals: { service: string; months: number }[] = [
    { service: "Gutter Cleaning", months: 6 },
    { service: "Roof Inspection", months: 12 },
    { service: "Siding Wash", months: 12 },
    { service: "Eavestrough Cleaning", months: 6 },
    { service: "Roof Cleaning", months: 12 },
    { service: "Window Cleaning", months: 6 },
    { service: "Pressure Washing", months: 12 },
  ];

  for (const interval of defaultIntervals) {
    await prisma.serviceReminderInterval.upsert({
      where: { businessId_service: { businessId: exteriors.id, service: interval.service } },
      update: {},
      create: { ...interval, businessId: exteriors.id },
    });
  }

  // Carpet Cleaning's own reminder cadence — same "upsert, don't guess
  // prices" approach, just reasonable recall intervals for the service
  // type (not dollar figures, so this isn't fabricating pricing).
  const carpetIntervals: { service: string; months: number }[] = [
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

  console.log(
    `Service reminder intervals ready (${defaultIntervals.length} Exteriors, ${carpetIntervals.length} Carpet Cleaning).`
  );

  // Job Estimator pricing rates. Every ratePerUnit/flatFee/minimumPrice
  // starts at 0 — these are NOT guessed dollar amounts, just the unit
  // structure (what you measure in) for each service. Fill in your real
  // rates in Settings > Pricing Rates before relying on the Estimator.
  // Upsert-only, so re-running seed never overwrites rates already entered.
  const defaultPricingRates: { service: string; unitLabel: string }[] = [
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

  for (const rate of defaultPricingRates) {
    await prisma.pricingRate.upsert({
      where: { businessId_service: { businessId: exteriors.id, service: rate.service } },
      update: {},
      create: { ...rate, businessId: exteriors.id },
    });
  }

  // Carpet Cleaning's own pricing rate rows — unit structure only, $0
  // until the owner sets real rates under Settings for that brand.
  const carpetPricingRates: { service: string; unitLabel: string }[] = [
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

  console.log(
    `Pricing rates ready (${defaultPricingRates.length} Exteriors, ${carpetPricingRates.length} Carpet Cleaning — all $0 until set).`
  );

  // Note: backfilling pre-existing Customer/Expense/MarketingSpend rows to
  // Ironmark Exteriors (the only brand that existed before multi-business
  // support) is done via raw SQL in the one-time production setup endpoint,
  // not here — businessId is a required column by the time this schema
  // applies, so there's nothing left un-tagged in a fresh database.
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
