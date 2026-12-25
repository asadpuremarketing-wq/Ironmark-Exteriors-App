import Link from "next/link";
import CustomerForm from "@/components/customers/CustomerForm";
import RequireActiveBusiness from "@/components/RequireActiveBusiness";
import { getActiveBusiness } from "@/lib/businesses";

export default async function NewCustomerPage() {
  const activeBusiness = await getActiveBusiness();

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/customers" className="text-sm font-medium text-ink-900/50 hover:text-ink-900">
        ← Back to Customers
      </Link>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-900">Add Customer</h1>
      <p className="mt-1 text-sm text-ink-900/60">
        New customers default to <span className="font-semibold">Lead</span> status.
      </p>

      <div className="mt-6">
        <RequireActiveBusiness activeBusiness={activeBusiness} />
        {activeBusiness && (
          <div className="rounded-2xl border border-ink-900/10 bg-white p-6 shadow-sm">
            <CustomerForm mode="create" />
          </div>
        )}
      </div>
    </div>
  );
}
