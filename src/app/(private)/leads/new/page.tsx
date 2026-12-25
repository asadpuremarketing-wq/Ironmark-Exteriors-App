import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { customerFullName } from "@/lib/customers";
import LeadForm from "@/components/leads/LeadForm";
import RequireActiveBusiness from "@/components/RequireActiveBusiness";
import { getActiveBusiness, listBusinesses, SERVICES_BY_BUSINESS } from "@/lib/businesses";

type SearchParams = Promise<{ customerId?: string }>;

export default async function NewLeadPage({ searchParams }: { searchParams: SearchParams }) {
  const { customerId } = await searchParams;

  const preselected = customerId
    ? await prisma.customer.findUnique({ where: { id: customerId } })
    : null;
  const activeBusiness = preselected ? null : await getActiveBusiness();

  let formServices: string[] | undefined;
  if (preselected) {
    const businesses = await listBusinesses();
    const preselectedBusiness = businesses.find((b) => b.id === preselected.businessId);
    formServices = preselectedBusiness ? SERVICES_BY_BUSINESS[preselectedBusiness.slug] : undefined;
  } else if (activeBusiness) {
    formServices = SERVICES_BY_BUSINESS[activeBusiness.slug];
  }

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
        <Link href="/leads" className="text-sm font-medium text-ink-900/50 hover:text-ink-900">
          ← Back to Leads
        </Link>
      )}
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-900">Add Lead</h1>
      <p className="mt-1 text-sm text-ink-900/60">
        New leads default to <span className="font-semibold">New</span> status.
      </p>

      {!preselected && <div className="mt-6"><RequireActiveBusiness activeBusiness={activeBusiness} /></div>}
      {(preselected || activeBusiness) && (
        <div className="mt-6 rounded-2xl border border-ink-900/10 bg-white p-6 shadow-sm">
          <LeadForm
            mode="create"
            services={formServices}
            initialValues={
              preselected
                ? {
                    customerId: preselected.id,
                    customerLabel: `${customerFullName(preselected)} — ${preselected.phone}`,
                  }
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
