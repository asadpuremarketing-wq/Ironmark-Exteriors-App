import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { serializePricingRate } from "@/lib/pricing";
import EstimatorView from "@/components/estimator/EstimatorView";
import { getActiveBusiness } from "@/lib/businesses";

export default async function EstimatorPage() {
  const activeBusiness = await getActiveBusiness();

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-extrabold tracking-tight text-ink-900">Job Estimator</h1>
      <p className="mt-1 text-sm text-ink-900/60">
        Enter a service and its quantity (linear feet, squares, windows, downspouts — whatever that service is
        priced by) to get a suggested quote based on your rates in{" "}
        <Link href="/settings" className="font-semibold text-brand-electric hover:underline">
          Settings → Pricing Rates
        </Link>
        .
      </p>

      <div className="mt-6 rounded-2xl border border-ink-900/10 bg-white p-6 shadow-sm">
        {!activeBusiness ? (
          <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-6 text-center">
            <p className="text-sm font-bold text-amber-900">Pick a business to estimate for</p>
            <p className="mt-1 text-sm text-amber-900/70">
              Pricing rates are specific to each brand — select Ironmark Exteriors or Ironmark Carpet Cleaning
              from the tabs above.
            </p>
          </div>
        ) : (
          <EstimatorForBusiness businessId={activeBusiness.id} />
        )}
      </div>
    </div>
  );
}

async function EstimatorForBusiness({ businessId }: { businessId: string }) {
  const ratesRaw = await prisma.pricingRate.findMany({
    where: { businessId },
    orderBy: { service: "asc" },
    include: { tiers: { orderBy: { sortOrder: "asc" } } },
  });
  const rates = ratesRaw.map(serializePricingRate);
  return <EstimatorView rates={rates} />;
}
