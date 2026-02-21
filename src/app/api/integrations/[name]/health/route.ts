import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { IntegrationNameSchema, GOOGLE_INTEGRATIONS } from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ name: string }> },
) {
  try {
    const session = await requireAuth();
    const { name } = await params;

    const nameResult = IntegrationNameSchema.safeParse(name);
    if (!nameResult.success) {
      return NextResponse.json(
        { error: "Invalid integration name" },
        { status: 400 },
      );
    }

    const store = new CredentialStore(prisma);
    let credentials: Record<string, string>;

    if ((GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
      const account = await prisma.account.findFirst({
        where: { userId: session.user.id, provider: "google" },
        select: { access_token: true },
      });
      if (!account?.access_token) {
        return NextResponse.json(
          { error: "No Google account linked. Sign in with Google first." },
          { status: 404 },
        );
      }
      credentials = { accessToken: account.access_token };
    } else {
      try {
        credentials = await store.retrieve(session.user.id, name);
      } catch {
        // claude-code can fall back to ANTHROPIC_API_KEY from env
        if (name === "claude-code" && process.env.ANTHROPIC_API_KEY) {
          credentials = { serviceApiKey: process.env.ANTHROPIC_API_KEY };
        } else {
          return NextResponse.json(
            { error: "No credentials configured for this integration" },
            { status: 404 },
          );
        }
      }
    }

    const registry = createDefaultRegistry();
    const adapter = registry.getAdapter(name);
    const healthy = await adapter.healthCheck(credentials);
    const status = healthy ? "CONNECTED" : "FAILED";

    if (!(GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
      await store.updateStatus(session.user.id, name, status);
    }

    return NextResponse.json({ name, status, lastCheckedAt: new Date() });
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
