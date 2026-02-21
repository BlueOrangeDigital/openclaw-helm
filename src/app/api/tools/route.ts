import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

export async function GET(_request: NextRequest) {
  try {
    await requireRole("ADMIN");
    const registry = createDefaultRegistry();
    const adapterNames = registry.listAvailable();

    const tools = adapterNames.flatMap((adapterName) => {
      const adapter = registry.getAdapter(adapterName);
      return adapter.getAvailableTools().map((tool) => ({
        ref: `${adapterName}.${tool.name}`,
        description: tool.description,
        adapter: adapterName,
      }));
    });

    return NextResponse.json({ tools });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
