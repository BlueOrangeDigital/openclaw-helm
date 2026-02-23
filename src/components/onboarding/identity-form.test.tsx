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
    render(<IdentityForm userName="Test User" />);
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Company")).toBeInTheDocument();
    expect(screen.getByLabelText("Title / Role")).toBeInTheDocument();
    expect(screen.getByText("Department")).toBeInTheDocument();
  });

  it("submits form and navigates to next step", async () => {
    render(<IdentityForm userName="Test User" />);
    fireEvent.change(screen.getByLabelText("Title / Role"), { target: { value: "CEO" } });
    fireEvent.click(screen.getByText("Next"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith("/api/profile", expect.objectContaining({ method: "PUT" }));
      expect(mockPush).toHaveBeenCalledWith("/onboarding/style");
    });
  });

  it("skip navigates to next step without saving", () => {
    render(<IdentityForm userName="Test User" />);
    fireEvent.click(screen.getByText("Skip for now"));
    expect(mockPush).toHaveBeenCalledWith("/onboarding/style");
  });

  it("shows error on failed submission", async () => {
    vi.mocked(global.fetch).mockResolvedValue({ ok: false, json: async () => ({ error: "Server error" }) } as Response);
    render(<IdentityForm userName="Test User" />);
    fireEvent.click(screen.getByText("Next"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Server error");
    });
  });

  it("displays disabled name field with userName", () => {
    render(<IdentityForm userName="Test User" />);
    const nameInput = screen.getByLabelText("Name") as HTMLInputElement;
    expect(nameInput.value).toBe("Test User");
    expect(nameInput).toBeDisabled();
  });

  it("displays disabled company field", () => {
    render(<IdentityForm userName="Test User" />);
    const companyInput = screen.getByLabelText("Company") as HTMLInputElement;
    expect(companyInput.value).toBe("Blue Orange Digital");
    expect(companyInput).toBeDisabled();
  });

  it("allows toggling department checkboxes", () => {
    render(<IdentityForm userName="Test User" />);
    const salesCheckbox = screen.getByLabelText("Sales") as HTMLInputElement;
    expect(salesCheckbox.checked).toBe(false);
    fireEvent.click(salesCheckbox);
    expect(salesCheckbox.checked).toBe(true);
    fireEvent.click(salesCheckbox);
    expect(salesCheckbox.checked).toBe(false);
  });

  it("includes department in submission when selected", async () => {
    render(<IdentityForm userName="Test User" />);
    fireEvent.click(screen.getByLabelText("Sales"));
    fireEvent.click(screen.getByText("Next"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/profile",
        expect.objectContaining({
          method: "PUT",
          body: expect.stringContaining('"department":"Sales"'),
        }),
      );
    });
  });
});
