// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { StyleForm } from "./style-form";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

global.fetch = vi.fn();

describe("StyleForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(global.fetch).mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
  });

  it("renders tone, formality, and sign-off fields", () => {
    render(<StyleForm />);
    expect(screen.getByLabelText("Tone")).toBeInTheDocument();
    expect(screen.getByText("Formality Level")).toBeInTheDocument();
    expect(screen.getByLabelText("Preferred Sign-Off")).toBeInTheDocument();
  });

  it("submits form and navigates to writing step", async () => {
    render(<StyleForm />);
    fireEvent.change(screen.getByLabelText("Tone"), { target: { value: "professional" } });
    fireEvent.click(screen.getByText("Next"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith("/api/profile", expect.objectContaining({ method: "PUT" }));
      expect(mockPush).toHaveBeenCalledWith("/onboarding/writing");
    });
  });

  it("skip navigates to writing step", () => {
    render(<StyleForm />);
    fireEvent.click(screen.getByText("Skip for now"));
    expect(mockPush).toHaveBeenCalledWith("/onboarding/writing");
  });
});
