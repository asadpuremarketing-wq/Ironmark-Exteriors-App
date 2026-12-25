import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { PROVINCES } from "@/lib/customers";

export const businessSettingsInputSchema = z.object({
  businessName: z.string().trim().min(1, "Business name is required.").default("Ironmark Exteriors"),
  logoUrl: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  phone: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  email: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  website: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  address: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  city: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  province: z.string().trim().min(1).default("Ontario"),
  postalCode: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  taxNumber: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  defaultTaxLabel: z.string().trim().min(1, "Default tax label is required.").default("13% HST"),
  defaultTaxRate: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      if (v === undefined || v === "") return 13;
      const n = typeof v === "string" ? Number(v) : v;
      return Number.isFinite(n) ? n : 13;
    }),
  invoiceFooterMessage: z.string().trim().optional().transform((v) => (v ? v : undefined)),
});

export type BusinessSettingsInput = z.infer<typeof businessSettingsInputSchema>;

export { PROVINCES };

/**
 * Fetches a business's settings row, lazily creating it with defaults on
 * first read — one row per Business (previously a single global
 * singleton; each brand now gets its own invoice display info).
 */
export async function getBusinessSettings(businessId: string) {
  return prisma.businessSettings.upsert({
    where: { businessId },
    update: {},
    create: { businessId },
  });
}

export function serializeBusinessSettings<T extends { defaultTaxRate: unknown }>(settings: T) {
  return {
    ...settings,
    defaultTaxRate: Number(settings.defaultTaxRate),
  };
}
