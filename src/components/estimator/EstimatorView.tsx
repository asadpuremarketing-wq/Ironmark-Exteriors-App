"use client";

import { useState } from "react";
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
  const [serviceId, setServiceId] = useState(rates[0]?.id ?? "");
  const [tierId, setTierId] = useState<string | null>(rates[0]?.tiers[0]?.id ?? null);
  const [quantity, setQuantity] = useState("");
  const [useCustomPrice, setUseCustomPrice] = useState(!isConfigured(rates[0]));
  const [customPrice, setCustomPrice] = useState("");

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

  const customPriceNum = Number(customPrice);
  const hasValidCustomPrice = customPrice.trim() !== "" && Number.isFinite(customPriceNum) && customPriceNum >= 0;

  function handleSelectService(id: string) {
    setServiceId(id);
    const next = rates.find((r) => r.id === id);
    setTierId(next?.tiers[0]?.id ?? null);
    setQuantity("");
    setCustomPrice("");
    // Services with no rate/tiers configured (e.g. Roofing — custom quote
    // only) go straight to custom-price mode since there's nothing to
    // compute from.
    setUseCustomPrice(!isConfigured(next ?? rates[0]));
  }

  // Custom price always wins when it's on — it replaces the computed
  // result rather than combining with it, per how this is meant to work:
  // typing a custom number cancels the automatic calculation entirely.
  const computed =
    !useCustomPrice && activeFormula && (!needsQuantity || hasValidQuantity)
      ? estimateJobValue(needsQuantity ? quantityNum : 0, activeFormula)
      : null;
  const result = useCustomPrice
    ? hasValidCustomPrice
      ? { estimate: customPriceNum, raw: customPriceNum, hitMinimum: false }
      : null
    : computed;

  if (rates.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-ink-900/15 bg-ink-950/[0.02] p-6 text-center">
        <p className="text-sm font-semibold text-ink-900">No services set up yet</p>
        <p className="mt-1 text-sm text-ink-900/50">
          Go to{" "}
          <Link href="/settings" className="font-semibold text-brand-electric hover:underline">
            Settings
          </Link>{" "}
          first.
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
          {rates.map((r) => (
            <option key={r.id} value={r.id}>
              {r.service}
              {!isConfigured(r) ? " (no rate set — custom price only)" : ""}
            </option>
          ))}
        </select>
      </div>

      {!useCustomPrice && hasTiers && rate && (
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

      {!useCustomPrice && rate && needsQuantity && (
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

      <div className="rounded-lg border border-ink-900/10 p-4">
        <label className="flex items-center gap-2.5 text-sm font-semibold text-ink-900">
          <input
            type="checkbox"
            checked={useCustomPrice}
            onChange={(e) => setUseCustomPrice(e.target.checked)}
            className="h-4 w-4 rounded border-ink-900/25 text-brand-electric focus:ring-brand-electric"
          />
          Use a custom price instead
        </label>
        <p className="ml-6 mt-0.5 text-xs text-ink-900/45">
          Overrides the calculated quote above completely — useful for a one-off job that doesn&apos;t fit the
          usual rate.
        </p>
        {useCustomPrice && (
          <div className="relative ml-6 mt-2.5 max-w-[12rem]">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-900/40">$</span>
            <input
              type="number"
              min={0}
              step="0.01"
              autoFocus
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-ink-900/15 py-2 pl-6 pr-3 text-sm text-ink-900 outline-none focus:border-brand-electric"
            />
          </div>
        )}
      </div>

      {result && rate && (
        <div className="rounded-xl border border-brand-electric/25 bg-brand-electric/5 p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-electric">
            {useCustomPrice ? "Custom Quote" : "Suggested Quote"}
          </p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums text-ink-900">{formatMoney(result.estimate)}</p>
          <div className="mt-3 flex flex-col gap-1 text-xs text-ink-900/60">
            {useCustomPrice ? (
              <span>Entered manually — the automatic rate calculation is not used.</span>
            ) : activeFormula && needsQuantity ? (
              <span>
                {quantityNum} {rate.unitLabel}
                {quantityNum === 1 ? "" : "s"} × {formatMoney(activeFormula.ratePerUnit)}
                {activeFormula.flatFee > 0 ? ` + ${formatMoney(activeFormula.flatFee)} flat fee` : ""} ={" "}
                {formatMoney(result.raw)}
              </span>
            ) : (
              <span>{selectedTier?.label ?? "Flat rate"}</span>
            )}
            {!useCustomPrice && result.hitMinimum && activeFormula && (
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
