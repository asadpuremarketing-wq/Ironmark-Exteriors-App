import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { customerFullName, customerLabel } from "@/lib/customers";
import JobForm from "@/components/jobs/JobForm";
import RequireActiveBusiness from "@/components/RequireActiveBusiness";
import { getActiveBusiness, listBusinesses, SERVICES_BY_BUSINESS } from "@/lib/businesses";
import { serializePricingRate, type PricingRateDTO } from "@/lib/pricing";

async function pricingRatesFor(businessId: string | undefined): Promise<PricingRateDTO[] | undefined> {
  if (!businessId) return undefined;
  const rates = await prisma.pricingRate.findMany({
    where: { businessId },
    include: { tiers: { orderBy: { sortOrder: "asc" } } },
  });
  return rates.map(serializePricingRate);
}

type SearchParams = Promise<{ customerId?: string; leadId?: string; date?: string; service?: string; quotedPrice?: string }>;

export default async function NewJobPage({ searchParams }: { searchParams: SearchParams }) {
  const { customerId, leadId, date, service, quotedPrice } = await searchParams;

  // Converting a lead into a job — lock the customer and pre-fill
  // everything we already know from the lead.
  if (leadId) {
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { customer: true } });
    if (!lead) notFound();

    const existingJob = await prisma.job.findUnique({ where: { leadId: lead.id } });
    const businesses = await listBusinesses();
    const leadBusiness = businesses.find((b) => b.id === lead.customer.businessId);
    const leadServices = leadBusiness ? SERVICES_BY_BUSINESS[leadBusiness.slug] : undefined;
    const leadPricingRates = await pricingRatesFor(leadBusiness?.id);

    return (
      <div className="mx-auto max-w-3xl">
        <Link href={`/leads/${lead.id}`} className="text-sm font-medium text-ink-900/50 hover:text-ink-900">
          ← Back to Lead
        </Link>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-900">Book Job</h1>
        <p className="mt-1 text-sm text-ink-900/60">
          Booking from {lead.serviceRequested} lead for {customerFullName(lead.customer)}.
        </p>

        <div className="mt-6 rounded-2xl border border-ink-900/10 bg-white p-6 shadow-sm">
          {existingJob ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
              <p className="text-sm font-bold text-amber-900">
                This lead has already been converted into a job.
              </p>
              <Link
                href={`/jobs/${existingJob.id}`}
                className="mt-2 inline-flex text-sm font-semibold text-amber-900 underline"
              >
                View the existing job
              </Link>
            </div>
          ) : (
            <JobForm
              mode="create"
              lockCustomer
              services={leadServices}
              pricingRates={leadPricingRates}
              initialValues={{
                customerId: lead.customer.id,
                customerLabel: customerLabel(lead.customer),
                leadId: lead.id,
                service: lead.serviceRequested,
                bookingSource: lead.leadSource,
                serviceAddress: lead.customer.streetAddress ?? "",
                city: lead.customer.city ?? "",
                province: lead.customer.province,
                postalCode: lead.customer.postalCode ?? "",
                quotedPrice: lead.estimatedValue ? String(lead.estimatedValue) : "",
                ...(date ? { scheduledDate: date } : {}),
              }}
            />
          )}
        </div>
      </div>
    );
  }

  const preselected = customerId
    ? await prisma.customer.findUnique({ where: { id: customerId } })
    : null;
  const activeBusiness = preselected ? null : await getActiveBusiness();

  let formServices: string[] | undefined;
  let formBusinessId: string | undefined;
  if (preselected) {
    const businesses = await listBusinesses();
    const preselectedBusiness = businesses.find((b) => b.id === preselected.businessId);
    formServices = preselectedBusiness ? SERVICES_BY_BUSINESS[preselectedBusiness.slug] : undefined;
    formBusinessId = preselectedBusiness?.id;
  } else if (activeBusiness) {
    formServices = SERVICES_BY_BUSINESS[activeBusiness.slug];
    formBusinessId = activeBusiness.id;
  }
  const formPricingRates = await pricingRatesFor(formBusinessId);

  return (
    <div className="mx-auto max-w-3xl">
      {preselected ? (
        <Link
          href={`/customers/${preselected.id}`}
          className="text-sm font-medium text-ink-900/50 hover:text-ink-900"
        >
          ← Back to {customerFullName(preselected)}
        </Link>
      ) : (
        <Link href="/jobs" className="text-sm font-medium text-ink-900/50 hover:text-ink-900">
          ← Back to Jobs
        </Link>
      )}
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-900">Add Job</h1>
      <p className="mt-1 text-sm text-ink-900/60">
        New jobs default to <span className="font-semibold">Booked</span> status.
      </p>

      {!preselected && <div className="mt-6"><RequireActiveBusiness activeBusiness={activeBusiness} /></div>}
      {(preselected || activeBusiness) && (
      <div className="mt-6 rounded-2xl border border-ink-900/10 bg-white p-6 shadow-sm">
        <JobForm
          mode="create"
          services={formServices}
          pricingRates={formPricingRates}
          initialValues={
            preselected
              ? {
                  customerId: preselected.id,
                  customerLabel: customerLabel(preselected),
                  serviceAddress: preselected.streetAddress ?? "",
                  city: preselected.city ?? "",
                  province: preselected.province,
                  postalCode: preselected.postalCode ?? "",
                  ...(date ? { scheduledDate: date } : {}),
                }
              : date || service || quotedPrice
                ? {
                    ...(date ? { scheduledDate: date } : {}),
                    ...(service ? { service } : {}),
                    ...(quotedPrice ? { quotedPrice } : {}),
                  }
                : undefined
          }
        />
      </div>
      )}
    </div>
  );
}
