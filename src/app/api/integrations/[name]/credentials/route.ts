import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import {
  IntegrationNameSchema,
  GOOGLE_INTEGRATIONS,
  getCredentialSchema,
} from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";

export async function PUT(
  request: NextRequest,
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

    if ((GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
      return NextResponse.json(
        { error: "Google integrations are configured via OAuth sign-in" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const schema = getCredentialSchema(name);
    if (!schema) {
      return NextResponse.json(
        { error: "No credential schema for integration" },
        { status: 400 },
      );
    }

    const parsed = schema.safeParse(body.credentials ?? body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const store = new CredentialStore(prisma);
    await store.store(session.user.id, name, parsed.data as Record<string, string>);

    return NextResponse.json({ name, status: "NOT_CONFIGURED" });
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
