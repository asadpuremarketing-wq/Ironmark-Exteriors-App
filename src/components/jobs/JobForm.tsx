"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SERVICES, LEAD_SOURCES } from "@/lib/leads";
import { PROVINCES } from "@/lib/customers";
import { STATUS_LABELS } from "@/lib/jobs";
import CustomerPicker from "@/components/leads/CustomerPicker";
import type { Customer, JobStatus } from "@prisma/client";
import type { DayForecast } from "@/lib/weather";
import { estimateJobValue, type PricingRateDTO } from "@/lib/pricing";

type JobFormValues = {
  id?: string;
  customerId: string;
  customerLabel: string;
  leadId?: string;
  service: string;
  bookingSource: string;
  serviceAddress: string;
  city: string;
  province: string;
  postalCode: string;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  estimatedDuration: string;
  quotedPrice: string;
  finalPrice: string;
  status: JobStatus;
  notes: string;
};

type Props = {
  mode: "create" | "edit";
  initialValues?: Partial<JobFormValues>;
  lockCustomer?: boolean;
  services?: string[];
  pricingRates?: PricingRateDTO[];
};

const emptyValues: JobFormValues = {
  customerId: "",
  customerLabel: "",
  service: SERVICES[0],
  bookingSource: "",
  serviceAddress: "",
  city: "",
  province: "Ontario",
  postalCode: "",
  scheduledDate: "",
  startTime: "",
  endTime: "",
  estimatedDuration: "",
  quotedPrice: "",
  finalPrice: "",
  status: "BOOKED",
  notes: "",
};

const inputClasses =
  "rounded-lg border border-ink-900/15 px-3.5 py-2.5 text-sm outline-none transition-all duration-150 focus:border-brand-electric focus:ring-4 focus:ring-brand-electric/10";

function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card-surface rounded-2xl border border-ink-900/10 bg-white">
      <div className="border-b border-ink-900/8 px-5 py-3.5">
        <h3 className="text-sm font-bold text-ink-900">{title}</h3>
        {description && <p className="mt-0.5 text-xs text-ink-900/45">{description}</p>}
      </div>
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </section>
  );
}

export default function JobForm({ mode, initialValues, lockCustomer, services, pricingRates }: Props) {
  const router = useRouter();
  const serviceOptions = services && services.length > 0 ? services : SERVICES;
  const [values, setValues] = useState<JobFormValues>({
    ...emptyValues,
    service: serviceOptions[0],
    ...initialValues,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [duplicateJobId, setDuplicateJobId] = useState<string | null>(null);
  const [weatherByDate, setWeatherByDate] = useState<Map<string, DayForecast>>(new Map());

  // Pricing auto-fill: once the user has typed their own Quoted Price, stop
  // overwriting it when they change the service/tier/quantity — "customize"
  // means the field stays fully editable, it just starts out pre-filled.
  const userEditedPriceRef = useRef(Boolean(initialValues?.quotedPrice));
  const matchedRate = pricingRates?.find((r) => r.service === values.service);
  const hasTiers = Boolean(matchedRate?.tiers.length);
  const [tierId, setTierId] = useState<string>(matchedRate?.tiers[0]?.id ?? "");
  const [quantity, setQuantity] = useState("1");

  useEffect(() => {
    setTierId(matchedRate?.tiers[0]?.id ?? "");
    setQuantity("1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.service]);

  const activeTier = hasTiers ? matchedRate!.tiers.find((t) => t.id === tierId) ?? matchedRate!.tiers[0] : undefined;
  const activeFormula = activeTier ?? matchedRate;
  const needsQuantity = Boolean(activeFormula && activeFormula.ratePerUnit > 0);
  const suggestedPrice = activeFormula
    ? estimateJobValue(needsQuantity ? Number(quantity) || 0 : 0, activeFormula).estimate
    : null;

  useEffect(() => {
    if (userEditedPriceRef.current) return;
    if (suggestedPrice === null || suggestedPrice <= 0) return;
    setValues((v) => ({ ...v, quotedPrice: String(suggestedPrice) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestedPrice]);

  useEffect(() => {
    fetch("/api/weather?days=16")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.forecast) return;
        setWeatherByDate(new Map((data.forecast as DayForecast[]).map((d) => [d.date, d])));
      })
      .catch(() => {});
  }, []);

  function update<K extends keyof JobFormValues>(key: K, value: JobFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function handleSelectCustomer(customer: Customer) {
    // Auto-populate the service address from the customer's record, but
    // only if the address fields are still empty — never overwrite
    // something the user already typed.
    setValues((v) => ({
      ...v,
      serviceAddress: v.serviceAddress || customer.streetAddress || "",
      city: v.city || customer.city || "",
      province: v.city ? v.province : customer.province || v.province,
      postalCode: v.postalCode || customer.postalCode || "",
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!values.customerId) {
      setError("Please select or create a customer.");
      return;
    }
    if (!values.scheduledDate) {
      setError("Please choose a scheduled date.");
      return;
    }

    setSubmitting(true);
    setError("");
    setDuplicateJobId(null);

    const payload = {
      customerId: values.customerId,
      leadId: values.leadId,
      service: values.service,
      bookingSource: values.bookingSource,
      serviceAddress: values.serviceAddress,
      city: values.city,
      province: values.province,
      postalCode: values.postalCode,
      scheduledDate: values.scheduledDate,
      startTime: values.startTime,
      endTime: values.endTime,
      estimatedDuration: values.estimatedDuration,
      quotedPrice: values.quotedPrice,
      finalPrice: values.finalPrice,
      status: values.status,
      notes: values.notes,
    };

    try {
      const url = mode === "create" ? "/api/jobs" : `/api/jobs/${initialValues?.id}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = await res.json().catch(() => ({}));

      if (res.status === 409 && body.existingJobId) {
        setDuplicateJobId(body.existingJobId);
        setSubmitting(false);
        return;
      }

      if (!res.ok) {
        throw new Error(body.error || "Something went wrong.");
      }

      router.push(`/jobs/${body.job.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {duplicateJobId && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-bold text-amber-900">
            This lead has already been converted into a job.
          </p>
          <Link
            href={`/jobs/${duplicateJobId}`}
            className="mt-2 inline-flex text-sm font-semibold text-amber-900 underline"
          >
            View the existing job
          </Link>
        </div>
      )}

      <FormSection title="Customer">
        {lockCustomer ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink-900">Customer</span>
            <div className="rounded-lg border border-ink-900/10 bg-ink-950/[0.02] px-3.5 py-2.5 text-sm text-ink-900/70">
              {values.customerLabel}
            </div>
          </div>
        ) : (
          <CustomerPicker
            value={values.customerId}
            valueLabel={values.customerLabel}
            onChange={(id, label) => {
              update("customerId", id);
              update("customerLabel", label);
            }}
            onSelectCustomer={handleSelectCustomer}
          />
        )}
      </FormSection>

      <FormSection title="Service & Status">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">Service</label>
            <select
              value={values.service}
              onChange={(e) => update("service", e.target.value)}
              className={inputClasses}
            >
              {serviceOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {hasTiers && (
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-semibold text-ink-900">Size / Type</label>
              <select
                value={tierId}
                onChange={(e) => setTierId(e.target.value)}
                className={inputClasses}
              >
                {matchedRate!.tiers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!hasTiers && needsQuantity && (
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-semibold text-ink-900">
                Quantity {matchedRate ? `(${matchedRate.unitLabel})` : ""}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className={inputClasses}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">Status</label>
            <select
              value={values.status}
              onChange={(e) => update("status", e.target.value as JobStatus)}
              className={inputClasses}
            >
              {Object.entries(STATUS_LABELS)
                .filter(([value]) => value !== "COMPLETED")
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-ink-900">
            Source <span className="font-normal text-ink-900/40">(optional — how this customer found you)</span>
          </label>
          <select
            value={values.bookingSource}
            onChange={(e) => update("bookingSource", e.target.value)}
            className={inputClasses}
          >
            <option value="">Not specified</option>
            {LEAD_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </FormSection>

      <FormSection title="Location" description="Where the crew needs to show up.">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-ink-900">
            Service Address <span className="font-normal text-ink-900/40">(optional)</span>
          </label>
          <input
            value={values.serviceAddress}
            onChange={(e) => update("serviceAddress", e.target.value)}
            className={inputClasses}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">City</label>
            <input
              value={values.city}
              onChange={(e) => update("city", e.target.value)}
              className={inputClasses}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">Province</label>
            <select
              value={values.province}
              onChange={(e) => update("province", e.target.value)}
              className={inputClasses}
            >
              {PROVINCES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">Postal Code</label>
            <input
              value={values.postalCode}
              onChange={(e) => update("postalCode", e.target.value)}
              className={inputClasses}
            />
          </div>
        </div>
      </FormSection>

      <FormSection title="Scheduling">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">Scheduled Date</label>
            <input
              type="date"
              required
              value={values.scheduledDate}
              onChange={(e) => update("scheduledDate", e.target.value)}
              className={inputClasses}
            />
            {(() => {
              const forecast = weatherByDate.get(values.scheduledDate);
              if (!forecast || forecast.verdict === "GOOD") return null;
              const isBad = forecast.verdict === "BAD";
              return (
                <p
                  className={`mt-1 text-xs font-semibold ${isBad ? "text-red-700" : "text-amber-700"}`}
                >
                  {isBad ? "⚠ Not safe to work outside: " : "⚠ Caution: "}
                  {forecast.reasons.join(", ") || forecast.conditionLabel}
                </p>
              );
            })()}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">
              Est. Duration <span className="font-normal text-ink-900/40">(optional)</span>
            </label>
            <input
              placeholder="e.g. 2 hours"
              value={values.estimatedDuration}
              onChange={(e) => update("estimatedDuration", e.target.value)}
              className={inputClasses}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">
              Start Time <span className="font-normal text-ink-900/40">(optional)</span>
            </label>
            <input
              type="time"
              value={values.startTime}
              onChange={(e) => update("startTime", e.target.value)}
              className={inputClasses}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">
              End Time <span className="font-normal text-ink-900/40">(optional)</span>
            </label>
            <input
              type="time"
              value={values.endTime}
              onChange={(e) => update("endTime", e.target.value)}
              className={inputClasses}
            />
          </div>
        </div>
      </FormSection>

      <FormSection title="Pricing">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-ink-900">
              Quoted Price <span className="font-normal text-ink-900/40">(optional)</span>
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-900/40">
                $
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={values.quotedPrice}
                onChange={(e) => {
                  userEditedPriceRef.current = true;
                  update("quotedPrice", e.target.value);
                }}
                className={`${inputClasses} w-full pl-7`}
              />
            </div>
            {matchedRate && (
              <p className="mt-1 text-xs text-ink-900/45">
                {suggestedPrice
                  ? `Suggested from Pricing Rates: $${suggestedPrice.toFixed(2)}. Edit the field above to use a custom price instead.`
                  : "No rate configured for this service — enter a custom price."}
              </p>
            )}
          </div>

          {mode === "edit" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-semibold text-ink-900">
                Final Price <span className="font-normal text-ink-900/40">(optional)</span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-900/40">
                  $
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={values.finalPrice}
                  onChange={(e) => update("finalPrice", e.target.value)}
                  className={`${inputClasses} w-full pl-7`}
                />
              </div>
            </div>
          )}
        </div>
      </FormSection>

      <FormSection title="Internal Notes">
        <textarea
          rows={4}
          value={values.notes}
          onChange={(e) => update("notes", e.target.value)}
          className={inputClasses}
        />
      </FormSection>

      {error && <p className="text-sm font-medium text-red-600">{error}</p>}

      <div className="sticky bottom-0 -mx-5 flex gap-3 border-t border-ink-900/10 bg-[var(--surface-app)]/95 px-5 py-4 backdrop-blur-sm sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <button
          type="submit"
          disabled={submitting}
          className="press-feedback flex min-h-[44px] items-center justify-center rounded-lg bg-brand-electric px-6 text-sm font-bold text-white shadow-electric transition hover:bg-brand-electric-light disabled:pointer-events-none disabled:opacity-60"
        >
          {submitting ? "Saving..." : mode === "create" ? "Save Job" : "Save Changes"}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="press-feedback flex min-h-[44px] items-center justify-center rounded-lg border border-ink-900/15 bg-white px-6 text-sm font-bold text-ink-900 transition hover:border-ink-900/30"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
