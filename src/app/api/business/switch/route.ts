import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { ACTIVE_BUSINESS_COOKIE, isBusinessSlug } from "@/lib/businesses";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const slug = typeof body === "object" && body !== null ? (body as { slug?: unknown }).slug : undefined;

  const res = NextResponse.json({ ok: true });

  // slug === null/"all" clears the cookie — "All Businesses" view.
  if (slug === null || slug === "all") {
    res.cookies.delete(ACTIVE_BUSINESS_COOKIE);
    return res;
  }

  if (typeof slug !== "string" || !isBusinessSlug(slug)) {
    return NextResponse.json({ error: "Unknown business." }, { status: 400 });
  }

  res.cookies.set(ACTIVE_BUSINESS_COOKIE, slug, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}
