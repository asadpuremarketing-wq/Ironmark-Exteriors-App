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

  // Carpet Cleaning's own pricing rate rows — real published rates from
  // ironmarkcarpetcleaning.ca/pricing (fetched and confirmed, not guessed).
  // Flat-by-size/type options use PricingTier rows (ratePerUnit 0, just a
  // flat price per tier); the one true per-unit add-on (Pet Stain & Odour
  // Removal) uses the top-level ratePerUnit instead. Upsert-only — create
  // only, so this never overwrites rates the owner has since edited.
  type CarpetRateSeed = {
    service: string;
    unitLabel: string;
    notes?: string;
    ratePerUnit?: number;
    flatFee?: number;
    minimumPrice?: number;
    tiers?: { label: string; flatFee: number; sortOrder: number }[];
  };

  const carpetPricingRates: CarpetRateSeed[] = [
    {
      service: "Carpet Cleaning",
      unitLabel: "room",
      notes: "$129 minimum booking (combine services to reach it). Additional room after 6: $50 each. Basements/open areas over 300 sq ft: custom quote.",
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
      notes: "$129 minimum booking (combine services to reach it). Wool, silk, Persian and delicate rugs: individual assessment, custom quote.",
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
      notes: "Pet enzyme stain treatment: $39/affected area (used as the default rate here). Also offered: odour treatment $35/room or item, excessive pet hair removal $29/room or item, heavy stain treatment $29/affected area, carpet stain protection $35/room. $129 minimum booking.",
    },
    {
      service: "Commercial Carpet Cleaning",
      unitLabel: "job",
      notes: "Priced individually — custom quote.",
    },
  ];

  for (const rate of carpetPricingRates) {
    await prisma.pricingRate.upsert({
      where: { businessId_service: { businessId: carpetCleaning.id, service: rate.service } },
      update: {},
      create: {
        service: rate.service,
        unitLabel: rate.unitLabel,
        notes: rate.notes,
        ratePerUnit: rate.ratePerUnit ?? 0,
        flatFee: rate.flatFee ?? 0,
        minimumPrice: rate.minimumPrice ?? 0,
        businessId: carpetCleaning.id,
        tiers: rate.tiers
          ? { create: rate.tiers.map((t) => ({ label: t.label, flatFee: t.flatFee, sortOrder: t.sortOrder })) }
          : undefined,
      },
    });
  }

  console.log(
    `Pricing rates ready (${defaultPricingRates.length} Exteriors, ${carpetPricingRates.length} Carpet Cleaning).`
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
