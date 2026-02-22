// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { IdentityForm } from "./identity-form";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

global.fetch = vi.fn();

describe("IdentityForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(global.fetch).mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
  });

  it("renders all form fields", () => {
    render(<IdentityForm />);
    expect(screen.getByLabelText("Title")).toBeInTheDocument();
    expect(screen.getByLabelText("Company")).toBeInTheDocument();
    expect(screen.getByLabelText("Company Description")).toBeInTheDocument();
    expect(screen.getByLabelText("Industry")).toBeInTheDocument();
  });

  it("submits form and navigates to next step", async () => {
    render(<IdentityForm />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "CEO" } });
    fireEvent.click(screen.getByText("Next"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith("/api/profile", expect.objectContaining({ method: "PUT" }));
      expect(mockPush).toHaveBeenCalledWith("/onboarding/style");
    });
  });

  it("skip navigates to next step without saving", () => {
    render(<IdentityForm />);
    fireEvent.click(screen.getByText("Skip for now"));
    expect(mockPush).toHaveBeenCalledWith("/onboarding/style");
  });

  it("shows error on failed submission", async () => {
    vi.mocked(global.fetch).mockResolvedValue({ ok: false, json: async () => ({ error: "Server error" }) } as Response);
    render(<IdentityForm />);
    fireEvent.click(screen.getByText("Next"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Server error");
    });
  });
});
