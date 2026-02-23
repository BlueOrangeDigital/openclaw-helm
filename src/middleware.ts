import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

export default auth((req) => {
  const { pathname } = req.nextUrl;

  // Allow auth endpoints
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  // Allow webhook endpoints (Slack, etc.) — these verify signatures independently
  if (pathname.startsWith("/api/webhooks")) {
    return NextResponse.next();
  }

  // Protect /dashboard/* routes — redirect to sign in
  if (pathname.startsWith("/dashboard")) {
    if (!req.auth) {
      const signInUrl = new URL("/api/auth/signin", req.url);
      signInUrl.searchParams.set("callbackUrl", pathname);
      return NextResponse.redirect(signInUrl);
    }
    return NextResponse.next();
  }

  // Protect ALL /api/* routes — deny by default
  if (pathname.startsWith("/api/")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Protect /api/drive-sync/* routes — require authentication
  if (pathname.startsWith("/api/drive-sync")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  return NextResponse.next();
});

export const config = {
  // Match all routes except static files and Next.js internals
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
