import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreatePersonaSchema } from "@/lib/validation";

export async function GET() {
  try {
    const session = await requireAuth();
    const user = session.user;

    const where =
      user.role === "ADMIN" ? {} : { ownerUserId: user.id };

    const personas = await prisma.persona.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(personas);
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

export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    const body = await request.json();
    const parsed = CreatePersonaSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Always set ownerUserId to the authenticated user, ignoring provided value
    const { personalityConfig, ...rest } = parsed.data;
    const persona = await prisma.persona.create({
      data: {
        ...rest,
        ownerUserId: session.user.id,
        personalityConfig: personalityConfig as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json(persona, { status: 201 });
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
