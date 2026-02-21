import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { INTEGRATION_NAMES, GOOGLE_INTEGRATIONS } from "@/lib/validation";

export async function GET() {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    const credentials = await prisma.integrationCredential.findMany({
      where: { userId },
      select: { integration: true, status: true, lastCheckedAt: true },
    });
    const credMap = new Map(credentials.map((c) => [c.integration, c]));

    const googleAccount = await prisma.account.findFirst({
      where: { userId, provider: "google" },
      select: { access_token: true },
    });
    const hasGoogleToken = !!googleAccount?.access_token;

    const integrations = INTEGRATION_NAMES.map((name) => {
      if ((GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
        return {
          name,
          status: hasGoogleToken ? "CONNECTED" : "NOT_CONFIGURED",
          hasCredentials: hasGoogleToken,
          lastCheckedAt: null,
        };
      }
      const cred = credMap.get(name);
      return {
        name,
        status: cred?.status ?? "NOT_CONFIGURED",
        hasCredentials: !!cred,
        lastCheckedAt: cred?.lastCheckedAt ?? null,
      };
    });

    return NextResponse.json({ integrations });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
