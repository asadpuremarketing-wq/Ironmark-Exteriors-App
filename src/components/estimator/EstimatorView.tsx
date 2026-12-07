"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { PricingRateDTO } from "@/lib/pricing";
import { estimateJobValue } from "@/lib/pricing";

function formatMoney(value: number) {
  return value.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

function isConfigured(r: PricingRateDTO) {
  return r.ratePerUnit > 0 || r.flatFee > 0 || r.minimumPrice > 0 || r.tiers.length > 0;
}

export default function EstimatorView({ rates }: { rates: PricingRateDTO[] }) {
  const configuredRates = rates.filter(isConfigured);
  const [serviceId, setServiceId] = useState(configuredRates[0]?.id ?? "");
  const [tierId, setTierId] = useState<string | null>(configuredRates[0]?.tiers[0]?.id ?? null);
  const [quantity, setQuantity] = useState("");

  const rate = rates.find((r) => r.id === serviceId);
  const hasTiers = Boolean(rate && rate.tiers.length > 0);
  const selectedTier = rate?.tiers.find((t) => t.id === tierId) ?? null;

  // The active rate/flatFee/minimum: the selected tier's own numbers when
  // this service has tiers, otherwise the service's top-level numbers.
  const activeFormula = hasTiers ? selectedTier : rate;
  // A flat-by-tier price (e.g. "Bungalow $150") has ratePerUnit 0, so
  // quantity is irrelevant and we can estimate immediately; a per-unit
  // tier (e.g. "Aluminum $7/linear foot") still needs a quantity.
  const needsQuantity = !activeFormula || activeFormula.ratePerUnit > 0;

  const quantityNum = Number(quantity);
  const hasValidQuantity = quantity.trim() !== "" && Number.isFinite(quantityNum) && quantityNum >= 0;

  function handleSelectService(id: string) {
    setServiceId(id);
    const next = rates.find((r) => r.id === id);
    setTierId(next?.tiers[0]?.id ?? null);
    setQuantity("");
  }

  const result = useMemo(() => {
    if (!activeFormula) return null;
    if (needsQuantity && !hasValidQuantity) return null;
    return estimateJobValue(needsQuantity ? quantityNum : 0, activeFormula);
  }, [activeFormula, needsQuantity, hasValidQuantity, quantityNum]);

  if (configuredRates.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-ink-900/15 bg-ink-950/[0.02] p-6 text-center">
        <p className="text-sm font-semibold text-ink-900">No pricing rates set up yet</p>
        <p className="mt-1 text-sm text-ink-900/50">
          Go to{" "}
          <Link href="/settings" className="font-semibold text-brand-electric hover:underline">
            Settings
          </Link>{" "}
          and enter your rate per unit (or add tiers) for at least one service before the Estimator can suggest a
          quote.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-semibold text-ink-900">Service</label>
        <select
          value={serviceId}
          onChange={(e) => handleSelectService(e.target.value)}
          className="rounded-lg border border-ink-900/15 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-electric"
        >
          {configuredRates.map((r) => (
            <option key={r.id} value={r.id}>
              {r.service}
            </option>
          ))}
        </select>
      </div>

      {hasTiers && rate && (
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-ink-900">Option</label>
          <div className="flex flex-col gap-2">
            {rate.tiers.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTierId(t.id)}
                className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition ${
                  tierId === t.id
                    ? "border-brand-electric bg-brand-electric/5"
                    : "border-ink-900/15 hover:border-brand-electric/40"
                }`}
              >
                <span className="text-sm font-semibold text-ink-900">{t.label}</span>
                <span className="text-sm font-bold text-brand-electric">
                  {t.ratePerUnit > 0
                    ? `${formatMoney(t.ratePerUnit)} / ${rate.unitLabel}`
                    : formatMoney(t.minimumPrice)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {rate && needsQuantity && (
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-ink-900">
            Quantity <span className="font-normal text-ink-900/40">({rate.unitLabel})</span>
          </label>
          <input
            type="number"
            min={0}
            step="0.1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder={`e.g. 120 ${rate.unitLabel}s`}
            className="rounded-lg border border-ink-900/15 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-electric"
          />
        </div>
      )}

      {result && rate && activeFormula && (
        <div className="rounded-xl border border-brand-electric/25 bg-brand-electric/5 p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-electric">Suggested Quote</p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums text-ink-900">{formatMoney(result.estimate)}</p>
          <div className="mt-3 flex flex-col gap-1 text-xs text-ink-900/60">
            {needsQuantity ? (
              <span>
                {quantityNum} {rate.unitLabel}
                {quantityNum === 1 ? "" : "s"} × {formatMoney(activeFormula.ratePerUnit)}
                {activeFormula.flatFee > 0 ? ` + ${formatMoney(activeFormula.flatFee)} flat fee` : ""} ={" "}
                {formatMoney(result.raw)}
              </span>
            ) : (
              <span>{selectedTier?.label ?? "Flat rate"}</span>
            )}
            {result.hitMinimum && (
              <span className="font-semibold text-amber-700">
                {needsQuantity ? `Raised to your ${formatMoney(activeFormula.minimumPrice)} minimum job price.` : null}
              </span>
            )}
          </div>
          <Link
            href={`/jobs/new?service=${encodeURIComponent(rate.service)}&quotedPrice=${result.estimate.toFixed(2)}`}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-electric px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-electric-light"
          >
            Create Job With This Quote
          </Link>
        </div>
      )}

      {rate?.notes && <p className="text-xs text-ink-900/40">Note: {rate.notes}</p>}

      <p className="text-xs text-ink-900/40">
        This is a starting point based on your own rates — adjust for site conditions, access, material cost
        changes, or anything else before sending the final quote.
      </p>
    </div>
  );
}
