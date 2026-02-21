import { describe, it, expect, vi } from "vitest";

vi.mock("@prisma/client", () => {
  const PrismaClient = vi.fn();
  return { PrismaClient };
});

describe("prisma client", () => {
  it("exports a PrismaClient instance", async () => {
    const { prisma } = await import("./client");
    expect(prisma).toBeDefined();
  });
});
