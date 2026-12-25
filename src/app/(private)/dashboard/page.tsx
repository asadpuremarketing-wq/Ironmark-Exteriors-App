import Link from "next/link";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { followUpDueBoundary } from "@/lib/leads";
import { todayDateRangeUTC, formatTime } from "@/lib/jobs";
import { customerFullName } from "@/lib/customers";
import {
  resolveDateRange,
  getOperationsStats,
  getSalesStats,
  getRevenueStats,
  getExpenseStats,
  getProfitStats,
  getTransactionLedger,
  getCustomersDueForService,
  DATE_RANGE_PRESETS,
  type DateRangePreset,
} from "@/lib/reports";
import DateRangeSelector from "@/components/reports/DateRangeSelector";
import { getDailyForecast, type DayForecast } from "@/lib/weather";
import { getActiveBusiness } from "@/lib/businesses";

const icons: Record<string, string> = {
  briefcase: "M4 8h16v11H4V8zm4-4h8v4H8V4zm-4 8h16",
  dollar: "M12 3v18M17 7.5c0-1.9-2.2-3.5-5-3.5S7 5.6 7 7.5 9.2 11 12 11s5 1.6 5 3.5-2.2 3.5-5 3.5-5-1.6-5-3.5",
  file: "M6 3h9l5 5v13H6V3zm9 0v5h5",
  receipt: "M5 3h14v18l-2-1.5L15 21l-2-1.5L11 21l-2-1.5L7 21l-2-1.5L5 21V3zm3 5h8m-8 4h8m-8 4h5",
  users: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7-3a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5zM2 20c0-3.3 3.1-6 7-6s7 2.7 7 6H2zm14-4c2.8.3 5 2.1 5 4h-4",
  target: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  bell: "M12 3a5 5 0 0 0-5 5v3.6c0 .6-.2 1.1-.6 1.5L5 15h14l-1.4-1.9c-.4-.4-.6-.9-.6-1.5V8a5 5 0 0 0-5-5zM9.5 18a2.5 2.5 0 0 0 5 0",
  check: "M5 10.5l3.5 3.5 6.5-8",
  chart: "M4 20V10m6 10V4m6 16v-7",
  plus: "M10 4v12M4 10h12",
};

function formatMoney(value: number) {
  return value.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

function formatDate(date: Date | string) {
  return new Date(date).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

/**
 * Formats a bare "YYYY-MM-DD" forecast date (as returned by the weather
 * API) without going through `new Date()` + the server's local timezone —
 * that round-trip can roll the date back a day whenever the server isn't
 * running in UTC (e.g. `new Date("2026-12-02")` is UTC midnight, which is
 * still Dec 1 evening in America/Toronto).
 */
function formatDateKey(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

const STAT_TONES = {
  electric: {
    bar: "from-brand-electric to-brand-electric-light",
    iconBg: "bg-brand-electric/10 text-brand-electric group-hover:bg-brand-electric group-hover:text-white",
  },
  green: {
    bar: "from-green-600 to-green-400",
    iconBg: "bg-green-600/10 text-green-700 group-hover:bg-green-600 group-hover:text-white",
  },
  amber: {
    bar: "from-amber-600 to-amber-400",
    iconBg: "bg-amber-500/10 text-amber-700 group-hover:bg-amber-500 group-hover:text-white",
  },
} as const;

function StatCard({
  label,
  value,
  icon,
  tone = "electric",
  hint,
}: {
  label: string;
  value: string;
  icon: string;
  tone?: keyof typeof STAT_TONES;
  hint?: string;
}) {
  const t = STAT_TONES[tone];
  return (
    <div className="card-surface card-surface-interactive group relative overflow-hidden rounded-2xl border border-ink-900/10 bg-white p-4 sm:p-5">
      <span className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${t.bar} opacity-0 transition group-hover:opacity-100`} />
      <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg transition-colors sm:mb-4 ${t.iconBg}`}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d={icons[icon]} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="text-[1.4rem] font-extrabold leading-none tabular-nums tracking-tight text-ink-900 sm:text-[1.7rem]">
        {value}
      </div>
      <div className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-ink-900/45">{label}</div>
      {hint && <div className="mt-1 text-[11px] text-ink-900/35">{hint}</div>}
    </div>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-ink-900/50">
      <span className="h-3.5 w-1 rounded-full bg-brand-electric/40" />
      {children}
    </h2>
  );
}

type SearchParams = Promise<{ range?: string; start?: string; end?: string }>;

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const presetParam = (sp.range as DateRangePreset) ?? "this_month";
  const preset: DateRangePreset = DATE_RANGE_PRESETS.includes(presetParam) ? presetParam : "this_month";
  const range = resolveDateRange(preset, { start: sp.start, end: sp.end });

  const session = await auth();
  const firstName = session?.user?.name?.split(" ")[0];
  const { start: todayStart, end: todayEnd } = todayDateRangeUTC();
  const activeBusiness = await getActiveBusiness();
  const bizId = activeBusiness?.id;
  const customerBizFilter = bizId ? { customer: { businessId: bizId } } : {};

  // Run in a small number of batches rather than one giant Promise.all —
  // the local ephemeral `prisma dev` connection proxy chokes on too many
  // simultaneous queries. Each batch itself still runs concurrently.
  const [totalCustomers, totalLeads, newLeads, followUpsDue] = await Promise.all([
    prisma.customer.count({ where: bizId ? { businessId: bizId } : undefined }),
    prisma.lead.count({ where: bizId ? customerBizFilter : undefined }),
    prisma.lead.count({ where: { status: "NEW", ...customerBizFilter } }),
    prisma.lead.count({
      where: { followUpDate: { not: null, lte: followUpDueBoundary() }, ...customerBizFilter },
    }),
  ]);

  const [todaysJobs, upcomingJobs, completedJobs, nextJob, completedJobsForRevenue, bookedJobsForRevenue] =
    await Promise.all([
      prisma.job.findMany({
        where: { scheduledDate: { gte: todayStart, lte: todayEnd }, ...customerBizFilter },
        include: { customer: true },
        orderBy: { startTime: "asc" },
      }),
      prisma.job.count({
        where: {
          scheduledDate: { gte: todayStart },
          status: { notIn: ["COMPLETED", "CANCELLED"] },
          ...customerBizFilter,
        },
      }),
      prisma.job.count({ where: { status: "COMPLETED", ...customerBizFilter } }),
      prisma.job.findFirst({
        where: {
          scheduledDate: { gte: todayStart },
          status: { notIn: ["COMPLETED", "CANCELLED"] },
          ...customerBizFilter,
        },
        include: { customer: true },
        orderBy: [{ scheduledDate: "asc" }, { startTime: "asc" }],
      }),
      // Generated Revenue: every completed job's final price (falling back to
      // the quoted price if a final price was never recorded).
      prisma.job.findMany({
        where: { status: "COMPLETED", ...customerBizFilter },
        select: { finalPrice: true, quotedPrice: true },
      }),
      // Expected Revenue: quoted price on every job still ahead of
      // completion — moves into Generated Revenue automatically the moment
      // a job's status flips to COMPLETED, since it then drops out of this
      // query and into the one above.
      prisma.job.findMany({
        where: { status: { notIn: ["COMPLETED", "CANCELLED"] }, ...customerBizFilter },
        select: { quotedPrice: true },
      }),
    ]);

  const generatedRevenue = completedJobsForRevenue.reduce(
    (sum, j) => sum + Number(j.finalPrice ?? j.quotedPrice ?? 0),
    0
  );
  const expectedRevenue = bookedJobsForRevenue.reduce((sum, j) => sum + Number(j.quotedPrice ?? 0), 0);

  const operations = await getOperationsStats(range, bizId);
  const sales = await getSalesStats(range, bizId);
  const revenue = await getRevenueStats(range, bizId);
  const expenses = await getExpenseStats(range, bizId);
  const ledger = await getTransactionLedger(range, 50, bizId);

  const [todaysPayments, todaysExpenses] = await Promise.all([
    prisma.payment.findMany({
      where: { paymentDate: { gte: todayStart, lte: todayEnd }, ...customerBizFilter },
      include: { customer: true },
      orderBy: { paymentDate: "desc" },
    }),
    prisma.expense.findMany({
      where: { date: { gte: todayStart, lte: todayEnd }, archivedAt: null, ...(bizId ? { businessId: bizId } : {}) },
      orderBy: { date: "desc" },
    }),
  ]);

  const dueForService = await getCustomersDueForService(bizId);

  const profit = getProfitStats(revenue, expenses);

  // Weather is a nice-to-have on the dashboard — never let a failed fetch
  // (API down, rate limited, etc.) break the whole page.
  let forecast: DayForecast[] = [];
  let weatherError = false;
  try {
    forecast = await getDailyForecast(16);
  } catch {
    weatherError = true;
  }

  const todayKey = todayStart.toISOString().slice(0, 10);
  const todayForecast = forecast.find((f) => f.date === todayKey);
  const upcomingForecast = forecast.filter((f) => f.date >= todayKey);
  const bestDaysToSchedule = upcomingForecast.filter((f) => f.verdict === "GOOD").slice(0, 6);
  const daysToAvoid = upcomingForecast.filter((f) => f.verdict === "BAD").slice(0, 6);

  const nextJobForecast = nextJob
    ? forecast.find((f) => f.date === new Date(nextJob.scheduledDate).toISOString().slice(0, 10))
    : undefined;

  const stats = [
    { label: "Total Customers", value: String(totalCustomers), icon: "users" },
    { label: "Total Leads", value: String(totalLeads), icon: "target" },
    { label: "New Leads", value: String(newLeads), icon: "target" },
    { label: "Follow-Ups Due", value: String(followUpsDue), icon: "bell" },
    { label: "Today's Jobs", value: String(todaysJobs.length), icon: "briefcase" },
    { label: "Upcoming Jobs", value: String(upcomingJobs), icon: "briefcase" },
    { label: "Completed Jobs", value: String(completedJobs), icon: "check" },
  ];

  return (
    <div>
      <h1 className="text-[1.7rem] font-extrabold tracking-tight text-ink-900 sm:text-3xl">
        {activeBusiness ? activeBusiness.name : "All Businesses"} Dashboard
      </h1>
      <p className="mt-1.5 text-sm text-ink-900/55">Welcome back{firstName ? `, ${firstName}` : ""}.</p>

      {nextJob && (
        <div className="mt-8">
          <SectionHeading>Next Job</SectionHeading>
          <div className="shadow-raised relative overflow-hidden rounded-2xl border border-brand-electric/30 bg-gradient-to-br from-brand-electric/[0.07] to-brand-electric/[0.02] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-brand-electric">
                    {formatDate(nextJob.scheduledDate)}
                    {nextJob.startTime ? ` at ${formatTime(nextJob.startTime)}` : ""}
                  </p>
                  {nextJobForecast && nextJobForecast.verdict !== "GOOD" && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                        nextJobForecast.verdict === "BAD"
                          ? "bg-red-50 text-red-700 ring-red-600/20"
                          : "bg-amber-50 text-amber-700 ring-amber-600/20"
                      }`}
                      title={nextJobForecast.reasons.join(", ")}
                    >
                      {nextJobForecast.verdict === "BAD" ? "⚠ Bad weather" : "⚠ Caution"}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-lg font-bold text-ink-900">
                  {customerFullName(nextJob.customer)} — {nextJob.service}
                </p>
                <p className="mt-0.5 text-sm text-ink-900/60">
                  {[nextJob.serviceAddress, nextJob.city].filter(Boolean).join(", ") || "No address on file"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(nextJob.serviceAddress || nextJob.city) && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                      [nextJob.serviceAddress, nextJob.city, nextJob.province, nextJob.postalCode]
                        .filter(Boolean)
                        .join(", ")
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand-electric px-4 text-sm font-bold text-white transition hover:bg-brand-electric-light"
                  >
                    Get Directions
                  </a>
                )}
                {nextJob.customer.phone && (
                  <a
                    href={`tel:${nextJob.customer.phone}`}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-ink-900/10 bg-white px-4 text-sm font-semibold text-ink-900 transition hover:border-brand-electric/40 hover:text-brand-electric"
                  >
                    Call
                  </a>
                )}
                <Link
                  href={`/jobs/${nextJob.id}`}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-ink-900/10 bg-white px-4 text-sm font-semibold text-ink-900 transition hover:border-brand-electric/40 hover:text-brand-electric"
                >
                  View Job
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-8">
        <SectionHeading>Weather &amp; Scheduling</SectionHeading>
        {weatherError ? (
          <div className="rounded-2xl border border-dashed border-ink-900/15 bg-white py-8 text-center text-sm text-ink-900/40">
            Could not load the weather forecast right now.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {todayForecast && (
              <div
                className={`rounded-2xl border p-5 ${
                  todayForecast.verdict === "GOOD"
                    ? "border-green-200 bg-green-50"
                    : todayForecast.verdict === "CAUTION"
                      ? "border-amber-200 bg-amber-50"
                      : "border-red-200 bg-red-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-900/50">Today</p>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
                      todayForecast.verdict === "GOOD"
                        ? "bg-green-600 text-white"
                        : todayForecast.verdict === "CAUTION"
                          ? "bg-amber-600 text-white"
                          : "bg-red-600 text-white"
                    }`}
                  >
                    {todayForecast.verdict === "GOOD" ? "Safe to work" : todayForecast.verdict === "CAUTION" ? "Caution" : "Not safe"}
                  </span>
                </div>
                <p className="mt-1 text-lg font-bold text-ink-900">
                  {Math.round(todayForecast.tempMinC)}°–{Math.round(todayForecast.tempMaxC)}°C · {todayForecast.conditionLabel}
                </p>
                <p className="mt-2 text-sm text-ink-900/70">{todayForecast.summary}</p>
              </div>
            )}

            <div className="rounded-2xl border border-ink-900/10 bg-white p-5 shadow-sm">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-900/50">Best Days to Schedule (Next 16 Days)</p>
              {bestDaysToSchedule.length === 0 ? (
                <p className="text-sm text-ink-900/40">No clearly good days in the forecast window yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {bestDaysToSchedule.map((f) => (
                    <span
                      key={f.date}
                      title={f.summary}
                      className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700 ring-1 ring-inset ring-green-600/20"
                    >
                      {formatDateKey(f.date)} · {Math.round(f.tempMaxC)}°C
                    </span>
                  ))}
                </div>
              )}
              {daysToAvoid.length > 0 && (
                <>
                  <p className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-ink-900/50">Avoid Scheduling</p>
                  <div className="flex flex-wrap gap-2">
                    {daysToAvoid.map((f) => (
                      <span
                        key={f.date}
                        title={f.summary}
                        className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 ring-1 ring-inset ring-red-600/20"
                      >
                        {formatDateKey(f.date)} · {f.conditionLabel}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="mt-8">
        <SectionHeading>Today&apos;s Jobs</SectionHeading>
        {todaysJobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink-900/15 bg-white py-10 text-center text-sm text-ink-900/40">
            Nothing scheduled for today.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border card-surface border-ink-900/10 bg-white">
            <div className="flex flex-col divide-y divide-ink-900/5">
              {todaysJobs.map((job) => (
                <Link
                  key={job.id}
                  href={`/jobs/${job.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm transition hover:bg-brand-electric/[0.03]"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-ink-900">{formatTime(job.startTime) ?? "—"}</span>
                    <span className="text-ink-900">{customerFullName(job.customer)}</span>
                    <span className="text-ink-900/50">{job.service}</span>
                    <span className="text-ink-900/40">{job.city ?? ""}</span>
                  </div>
                  <span className="font-semibold text-ink-900/70">
                    {formatMoney(Number(job.finalPrice ?? job.quotedPrice ?? 0))}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat, i) => (
          <StatCard key={`${stat.label}-${i}`} {...stat} />
        ))}
      </div>

      <div className="mt-8">
        <SectionHeading>Revenue</SectionHeading>
        <div className="grid grid-cols-2 gap-4">
          <StatCard
            label="Generated Revenue"
            value={formatMoney(generatedRevenue)}
            icon="check"
            tone="green"
            hint="From completed jobs"
          />
          <StatCard
            label="Expected Revenue"
            value={formatMoney(expectedRevenue)}
            icon="chart"
            tone="amber"
            hint="From jobs still booked"
          />
        </div>
      </div>

      {/* Financial section with date range */}
      <div className="mt-10 flex flex-col gap-3">
        <h2 className="text-lg font-extrabold text-ink-900">Financial Overview</h2>
        <DateRangeSelector preset={preset} start={sp.start} end={sp.end} />
      </div>

      <div className="mt-4">
        <SectionHeading>Operations &amp; Sales ({range.label})</SectionHeading>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Jobs Scheduled" value={String(operations.jobsScheduled)} icon="briefcase" />
          <StatCard label="Jobs Completed" value={String(operations.jobsCompleted)} icon="check" />
          <StatCard label="New Leads" value={String(sales.newLeads)} icon="target" />
          <StatCard label="Conversion Rate" value={`${sales.conversionRate.toFixed(1)}%`} icon="chart" />
        </div>
      </div>

      <div className="mt-6">
        <SectionHeading>Money ({range.label})</SectionHeading>
        <p className="mb-3 text-xs text-ink-900/40">
          Collected = cash actually received. Invoiced = total billed. Profit = collected − expenses.
        </p>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Collected Revenue" value={formatMoney(revenue.collectedRevenue)} icon="dollar" />
          <StatCard label="Invoiced Revenue" value={formatMoney(revenue.invoicedRevenue)} icon="file" />
          <StatCard label="Total Expenses" value={formatMoney(expenses.totalExpenses)} icon="receipt" />
          <StatCard label="Profit" value={formatMoney(profit.collectedProfit)} icon="dollar" />
        </div>
      </div>

      {/* Daily Financial View */}
      <div className="mt-10">
        <SectionHeading>Daily Financial View (Today)</SectionHeading>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border card-surface border-ink-900/10 bg-white">
            <div className="border-b border-ink-900/10 bg-ink-950/[0.02] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-ink-900/50">
              Today&apos;s Payments
            </div>
            {todaysPayments.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-ink-900/40">No payments today.</div>
            ) : (
              <div className="flex flex-col divide-y divide-ink-900/5">
                {todaysPayments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <span className="text-ink-900">{customerFullName(p.customer)}</span>
                    <span className="font-semibold text-green-700">+{formatMoney(Number(p.amount))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="overflow-hidden rounded-2xl border card-surface border-ink-900/10 bg-white">
            <div className="border-b border-ink-900/10 bg-ink-950/[0.02] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-ink-900/50">
              Today&apos;s Expenses
            </div>
            {todaysExpenses.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-ink-900/40">No expenses today.</div>
            ) : (
              <div className="flex flex-col divide-y divide-ink-900/5">
                {todaysExpenses.map((e) => (
                  <div key={e.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <span className="text-ink-900">{e.vendor ?? e.category}</span>
                    <span className="font-semibold text-red-700">-{formatMoney(Number(e.total))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Transaction Ledger */}
      <div className="mt-10">
        <SectionHeading>Transaction Ledger ({range.label}, last 50)</SectionHeading>
        {ledger.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink-900/15 bg-white py-10 text-center text-sm text-ink-900/40">
            No transactions in this range.
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-hidden rounded-2xl border card-surface border-ink-900/10 bg-white md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink-900/10 bg-ink-950/[0.02] text-left text-xs font-bold uppercase tracking-wide text-ink-900/50">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr key={`${entry.type}-${entry.id}`} className="border-b border-ink-900/5 last:border-b-0">
                      <td className="px-4 py-3 text-ink-900/60">{formatDate(entry.date)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                            entry.type === "payment"
                              ? "bg-green-50 text-green-700 ring-green-600/20"
                              : "bg-red-50 text-red-700 ring-red-600/20"
                          }`}
                        >
                          {entry.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-ink-900">{entry.description}</td>
                      <td
                        className={`px-4 py-3 text-right font-semibold tabular-nums ${entry.amount >= 0 ? "text-green-700" : "text-red-700"}`}
                      >
                        {entry.amount >= 0 ? "+" : ""}
                        {formatMoney(entry.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="flex flex-col gap-2 md:hidden">
              {ledger.map((entry) => (
                <div key={`${entry.type}-${entry.id}`} className="rounded-xl border border-ink-900/10 bg-white p-3 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-ink-900">{entry.description}</div>
                      <div className="text-xs text-ink-900/40">{formatDate(entry.date)}</div>
                    </div>
                    <span className={`shrink-0 font-bold ${entry.amount >= 0 ? "text-green-700" : "text-red-700"}`}>
                      {entry.amount >= 0 ? "+" : ""}
                      {formatMoney(entry.amount)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Customers Due for Service */}
      <div className="mt-10">
        <SectionHeading>Customers Due for Service</SectionHeading>
        {dueForService.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink-900/15 bg-white py-10 text-center text-sm text-ink-900/40">
            No customers due for service right now.
          </div>
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-2xl border card-surface border-ink-900/10 bg-white md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink-900/10 bg-ink-950/[0.02] text-left text-xs font-bold uppercase tracking-wide text-ink-900/50">
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Last Service</th>
                    <th className="px-4 py-3">Months Since</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dueForService.map((row) => (
                    <tr key={`${row.customerId}-${row.service}`} className="border-b border-ink-900/5 last:border-b-0">
                      <td className="px-4 py-3">
                        <Link href={`/customers/${row.customerId}`} className="font-semibold text-ink-900 hover:text-brand-electric">
                          {row.customerName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-ink-900/70">{row.service}</td>
                      <td className="px-4 py-3 text-ink-900/60">{formatDate(row.lastServiceDate)}</td>
                      <td className="px-4 py-3 text-ink-900/60">{row.monthsSince} mo</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide ring-1 ring-inset ${
                            row.status === "overdue"
                              ? "bg-red-50 text-red-700 ring-red-600/20"
                              : "bg-amber-50 text-amber-700 ring-amber-600/20"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-2 md:hidden">
              {dueForService.map((row) => (
                <Link
                  key={`${row.customerId}-${row.service}`}
                  href={`/customers/${row.customerId}`}
                  className="block rounded-xl border border-ink-900/10 bg-white p-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-ink-900">{row.customerName}</div>
                      <div className="text-xs text-ink-900/50">{row.service}</div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                        row.status === "overdue"
                          ? "bg-red-50 text-red-700 ring-red-600/20"
                          : "bg-amber-50 text-amber-700 ring-amber-600/20"
                      }`}
                    >
                      {row.status}
                    </span>
                  </div>
                  <div className="mt-2 text-xs text-ink-900/50">
                    Last service {formatDate(row.lastServiceDate)} · {row.monthsSince} mo ago
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
