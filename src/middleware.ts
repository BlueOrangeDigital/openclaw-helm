import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

export default auth((req) => {
  const { pathname } = req.nextUrl;

  // Allow auth endpoints
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  // Allow webhook endpoints (Slack, etc.)
  if (pathname.startsWith("/api/webhooks")) {
    return NextResponse.next();
  }

  // Protect /dashboard/* routes — require authentication
  if (pathname.startsWith("/dashboard")) {
    if (!req.auth) {
      const signInUrl = new URL("/api/auth/signin", req.url);
      signInUrl.searchParams.set("callbackUrl", pathname);
      return NextResponse.redirect(signInUrl);
    }
  }

  // Protect /api/integrations/* routes — require authentication
  if (pathname.startsWith("/api/integrations")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Protect /api/skills/* routes — require authentication
  if (pathname.startsWith("/api/skills")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Protect /api/workflows/* routes — require authentication
  if (pathname.startsWith("/api/workflows")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Protect /api/tools/* routes — require authentication
  if (pathname.startsWith("/api/tools")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Protect /api/costs/* routes — require authentication
  if (pathname.startsWith("/api/costs")) {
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
