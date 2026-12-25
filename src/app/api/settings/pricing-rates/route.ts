import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { pricingRatesPatchSchema, serializePricingRate } from "@/lib/pricing";
import { getActiveBusiness } from "@/lib/businesses";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const activeBusiness = await getActiveBusiness();
  const rates = await prisma.pricingRate.findMany({
    where: activeBusiness ? { businessId: activeBusiness.id } : undefined,
    orderBy: { service: "asc" },
    include: { tiers: { orderBy: { sortOrder: "asc" } } },
  });
  return NextResponse.json({ rates: rates.map(serializePricingRate) });
}

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (session.user.role !== "OWNER" && session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "You do not have permission to edit pricing rates." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = pricingRatesPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input." }, { status: 400 });
  }

  await prisma.$transaction(async (tx) => {
    for (const r of parsed.data.rates) {
      await tx.pricingRate.update({
        where: { id: r.id },
        data: {
          ratePerUnit: r.ratePerUnit,
          flatFee: r.flatFee,
          minimumPrice: r.minimumPrice,
          ...(r.unitLabel ? { unitLabel: r.unitLabel } : {}),
        },
      });

      // Tiers are fully replaced rather than diffed — simplest way to
      // handle add/remove/reorder in one request without tracking which
      // tier IDs still exist client-side vs server-side.
      if (r.tiers) {
        await tx.pricingTier.deleteMany({ where: { pricingRateId: r.id } });
        if (r.tiers.length > 0) {
          await tx.pricingTier.createMany({
            data: r.tiers.map((t, i) => ({
              pricingRateId: r.id,
              label: t.label,
              ratePerUnit: t.ratePerUnit,
              flatFee: t.flatFee,
              minimumPrice: t.minimumPrice,
              sortOrder: i,
            })),
          });
        }
      }
    }
  });

  const activeBusiness = await getActiveBusiness();
  const rates = await prisma.pricingRate.findMany({
    where: activeBusiness ? { businessId: activeBusiness.id } : undefined,
    orderBy: { service: "asc" },
    include: { tiers: { orderBy: { sortOrder: "asc" } } },
  });
  return NextResponse.json({ rates: rates.map(serializePricingRate) });
}
