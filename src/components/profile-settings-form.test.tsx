// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ProfileSettingsForm } from "./profile-settings-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

global.fetch = vi.fn();

const mockProfile = {
  title: "CEO",
  company: "Blue Orange Digital",
  companyDescription: "AI consulting",
  industry: "Technology",
  tone: "professional",
  formalityLevel: "semi-formal",
  preferredSignOff: "Best, Josh",
  writingStyleSummary: "Direct and concise",
};

describe("ProfileSettingsForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders with existing profile data pre-filled", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ profile: mockProfile }),
    } as Response);

    render(<ProfileSettingsForm />);

    await waitFor(() => {
      expect(screen.getByLabelText("Title")).toHaveValue("CEO");
      expect(screen.getByLabelText("Company")).toHaveValue("Blue Orange Digital");
    });
  });

  it("submits updates to PUT /api/profile", async () => {
    vi.mocked(global.fetch)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ profile: mockProfile }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response);

    render(<ProfileSettingsForm />);

    await waitFor(() => {
      expect(screen.getByLabelText("Title")).toHaveValue("CEO");
    });

    fireEvent.click(screen.getByText("Save Profile"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith("/api/profile", expect.objectContaining({ method: "PUT" }));
      expect(screen.getByRole("status")).toHaveTextContent("Profile saved successfully");
    });
  });

  it("shows re-capture writing style button", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ profile: mockProfile }),
    } as Response);

    render(<ProfileSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText("Re-capture writing style")).toBeInTheDocument();
    });
  });

  it("shows empty field hints when fields are blank", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ profile: {} }),
    } as Response);

    render(<ProfileSettingsForm />);

    await waitFor(() => {
      const hints = screen.getAllByText("Fill this in to improve your experience");
      expect(hints.length).toBeGreaterThan(0);
    });
  });
});
