import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

const integrations = [
  { name: "Slack", status: "not_configured", lastChecked: null },
  { name: "Apollo", status: "not_configured", lastChecked: null },
  { name: "HubSpot", status: "not_configured", lastChecked: null },
  { name: "Google Workspace", status: "not_configured", lastChecked: null },
  { name: "Google Analytics", status: "not_configured", lastChecked: null },
  { name: "Asana", status: "not_configured", lastChecked: null },
  { name: "Claude Code", status: "not_configured", lastChecked: null },
  { name: "Web Research", status: "not_configured", lastChecked: null },
];

export async function GET() {
  try {
    await requireAuth();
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
