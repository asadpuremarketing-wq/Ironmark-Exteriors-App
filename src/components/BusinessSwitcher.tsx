"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BusinessOption, BusinessSlug } from "@/lib/businesses";

export default function BusinessSwitcher({
  businesses,
  activeSlug,
}: {
  businesses: BusinessOption[];
  activeSlug: BusinessSlug | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [switching, setSwitching] = useState<string | null>(null);

  async function select(slug: BusinessSlug | "all") {
    setSwitching(slug);
    try {
      await fetch("/api/business/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: slug === "all" ? null : slug }),
      });
      startTransition(() => router.refresh());
    } finally {
      setSwitching(null);
    }
  }

  const tabClass = (isActive: boolean) =>
    `rounded-full px-4 py-2 text-sm font-bold transition ${
      isActive ? "bg-ink-900 text-white" : "bg-ink-900/5 text-ink-900/60 hover:bg-ink-900/10"
    }`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => select("all")}
        disabled={pending || switching !== null}
        className={tabClass(activeSlug === null)}
      >
        All Businesses
      </button>
      {businesses.map((b) => (
        <button
          key={b.slug}
          type="button"
          onClick={() => select(b.slug)}
          disabled={pending || switching !== null}
          className={tabClass(activeSlug === b.slug)}
        >
          {b.name}
        </button>
      ))}
    </div>
  );
}
