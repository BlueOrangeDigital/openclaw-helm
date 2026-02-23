// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WritingChat } from "./writing-chat";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

global.fetch = vi.fn();

describe("WritingChat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders textarea and analyze button", () => {
    render(<WritingChat />);
    expect(screen.getByLabelText("Writing samples")).toBeInTheDocument();
    expect(screen.getByText("Analyze My Style")).toBeInTheDocument();
  });

  it("shows error when no samples provided", async () => {
    render(<WritingChat />);
    fireEvent.click(screen.getByText("Analyze My Style"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Please paste at least one writing sample");
    });
  });

  it("submits samples and shows summary", async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ writingStyleSummary: "Direct and concise" }),
    } as Response);

    render(<WritingChat />);
    fireEvent.change(screen.getByLabelText("Writing samples"), {
      target: { value: "Hello, I wanted to follow up." },
    });
    fireEvent.click(screen.getByText("Analyze My Style"));

    await waitFor(() => {
      expect(screen.getByText("Your Writing Style")).toBeInTheDocument();
      expect(screen.getByText("Direct and concise")).toBeInTheDocument();
    });
  });

  it("navigates to complete on 'Looks Good'", async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ writingStyleSummary: "Direct" }),
    } as Response);

    render(<WritingChat />);
    fireEvent.change(screen.getByLabelText("Writing samples"), {
      target: { value: "Sample text" },
    });
    fireEvent.click(screen.getByText("Analyze My Style"));

    await waitFor(() => {
      expect(screen.getByText("Looks Good!")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Looks Good!"));
    expect(mockPush).toHaveBeenCalledWith("/onboarding/complete");
  });

  it("skip navigates to complete", () => {
    render(<WritingChat />);
    fireEvent.click(screen.getByText("Skip for now"));
    expect(mockPush).toHaveBeenCalledWith("/onboarding/complete");
  });
});
