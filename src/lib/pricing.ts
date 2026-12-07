import { z } from "zod";

export type PricingTierDTO = {
  id: string;
  label: string;
  ratePerUnit: number;
  flatFee: number;
  minimumPrice: number;
  sortOrder: number;
};

export type PricingRateDTO = {
  id: string;
  service: string;
  unitLabel: string;
  ratePerUnit: number;
  flatFee: number;
  minimumPrice: number;
  notes: string | null;
  tiers: PricingTierDTO[];
};

export function serializePricingTier(tier: {
  id: string;
  label: string;
  ratePerUnit: unknown;
  flatFee: unknown;
  minimumPrice: unknown;
  sortOrder: number;
}): PricingTierDTO {
  return {
    id: tier.id,
    label: tier.label,
    sortOrder: tier.sortOrder,
    ratePerUnit: Number(tier.ratePerUnit),
    flatFee: Number(tier.flatFee),
    minimumPrice: Number(tier.minimumPrice),
  };
}

export function serializePricingRate(rate: {
  id: string;
  service: string;
  unitLabel: string;
  ratePerUnit: unknown;
  flatFee: unknown;
  minimumPrice: unknown;
  notes: string | null;
  tiers?: {
    id: string;
    label: string;
    ratePerUnit: unknown;
    flatFee: unknown;
    minimumPrice: unknown;
    sortOrder: number;
  }[];
}): PricingRateDTO {
  return {
    id: rate.id,
    service: rate.service,
    unitLabel: rate.unitLabel,
    notes: rate.notes,
    ratePerUnit: Number(rate.ratePerUnit),
    flatFee: Number(rate.flatFee),
    minimumPrice: Number(rate.minimumPrice),
    tiers: (rate.tiers ?? []).map(serializePricingTier),
  };
}

/**
 * The Estimator's formula: quantity (linear feet, squares, windows,
 * downspouts, sq ft — whatever `unitLabel` says) times the configured
 * rate, plus a flat fee, floored at a configured minimum job price. All
 * numbers come from Settings > Pricing Rates, set by the business owner —
 * nothing here is an assumed/guessed dollar figure. When a service has
 * tiers (house-size, material, etc.), the same formula runs against the
 * chosen tier's own rate/flatFee/minimum instead of the top-level ones —
 * e.g. a flat-by-house-size tier just sets minimumPrice and leaves rate at
 * 0, so quantity doesn't matter; a per-linear-foot material tier sets rate
 * and leaves minimum at 0, so quantity drives the price as usual.
 */
export function estimateJobValue(
  quantity: number,
  rate: Pick<PricingRateDTO, "ratePerUnit" | "flatFee" | "minimumPrice">
): { raw: number; estimate: number; hitMinimum: boolean } {
  const raw = quantity * rate.ratePerUnit + rate.flatFee;
  const estimate = Math.max(raw, rate.minimumPrice);
  return { raw, estimate, hitMinimum: estimate > raw };
}

const tierInputSchema = z.object({
  id: z.string().optional(), // omitted/blank for a newly-added tier
  label: z.string().trim().min(1, "Every tier needs a label."),
  ratePerUnit: z.number().min(0),
  flatFee: z.number().min(0),
  minimumPrice: z.number().min(0),
});

export const pricingRateInputSchema = z.object({
  id: z.string().min(1),
  ratePerUnit: z.number().min(0),
  flatFee: z.number().min(0),
  minimumPrice: z.number().min(0),
  unitLabel: z.string().trim().min(1).optional(),
  tiers: z.array(tierInputSchema).optional(),
});

export const pricingRatesPatchSchema = z.object({
  rates: z.array(pricingRateInputSchema),
});
