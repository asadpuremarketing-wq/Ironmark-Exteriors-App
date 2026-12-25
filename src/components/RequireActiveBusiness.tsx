import type { BusinessOption } from "@/lib/businesses";

/**
 * Creating a Customer (and therefore a Job/Lead/Invoice, which all hang
 * off a Customer) only makes sense once you've picked which brand it
 * belongs to — "All Businesses" is a combined view, not a business you can
 * create something inside. Shown instead of a create form when no
 * specific business tab is active.
 */
export default function RequireActiveBusiness({ activeBusiness }: { activeBusiness: BusinessOption | null }) {
  if (activeBusiness) return null;
  return (
    <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50 p-6 text-center">
      <p className="text-sm font-bold text-amber-900">Pick a business first</p>
      <p className="mt-1 text-sm text-amber-900/70">
        Select Ironmark Exteriors or Ironmark Carpet Cleaning from the tabs above — &quot;All Businesses&quot; is a
        combined view, so there&apos;s nowhere to save a new record while it&apos;s selected.
      </p>
    </div>
  );
}
