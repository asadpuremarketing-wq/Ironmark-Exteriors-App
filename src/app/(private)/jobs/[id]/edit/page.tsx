import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { customerLabel } from "@/lib/customers";
import JobForm from "@/components/jobs/JobForm";
import { listBusinesses, SERVICES_BY_BUSINESS } from "@/lib/businesses";
import { serializePricingRate } from "@/lib/pricing";

type Params = Promise<{ id: string }>;

export default async function EditJobPage({ params }: { params: Params }) {
  const { id } = await params;
  const job = await prisma.job.findUnique({ where: { id }, include: { customer: true } });
  if (!job) notFound();

  const businesses = await listBusinesses();
  const jobBusiness = businesses.find((b) => b.id === job.customer.businessId);
  const jobServices = jobBusiness ? SERVICES_BY_BUSINESS[jobBusiness.slug] : undefined;
  const jobPricingRates = jobBusiness
    ? (
        await prisma.pricingRate.findMany({
          where: { businessId: jobBusiness.id },
          include: { tiers: { orderBy: { sortOrder: "asc" } } },
        })
      ).map(serializePricingRate)
    : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/jobs/${job.id}`} className="text-sm font-medium text-ink-900/50 hover:text-ink-900">
        ← Back to Job {job.jobNumber}
      </Link>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-900">Edit Job</h1>
      <p className="mt-1 text-sm text-ink-900/60">
        Changing the scheduled date or time will mark this job as{" "}
        <span className="font-semibold">Rescheduled</span> unless you pick a different status below.
      </p>

      <div className="mt-6 rounded-2xl border border-ink-900/10 bg-white p-6 shadow-sm">
        <JobForm
          mode="edit"
          lockCustomer
          services={jobServices}
          pricingRates={jobPricingRates}
          initialValues={{
            id: job.id,
            customerId: job.customerId,
            customerLabel: customerLabel(job.customer),
            leadId: job.leadId ?? undefined,
            service: job.service,
            bookingSource: job.bookingSource ?? "",
            serviceAddress: job.serviceAddress ?? "",
            city: job.city ?? "",
            province: job.province,
            postalCode: job.postalCode ?? "",
            scheduledDate: new Date(job.scheduledDate).toISOString().slice(0, 10),
            startTime: job.startTime ?? "",
            endTime: job.endTime ?? "",
            estimatedDuration: job.estimatedDuration ?? "",
            quotedPrice: job.quotedPrice ? String(job.quotedPrice) : "",
            finalPrice: job.finalPrice ? String(job.finalPrice) : "",
            status: job.status,
            notes: job.notes ?? "",
          }}
        />
      </div>
    </div>
  );
}
