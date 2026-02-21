// @vitest-environment jsdom
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import "@testing-library/jest-dom/vitest";
import { ToolCallCard } from "./tool-call-card";

describe("ToolCallCard", () => {
  it("renders tool name", () => {
    render(
      <ToolCallCard
        name="asana.createTask"
        input={{ projectId: "123", data: { name: "Test task" } }}
        result={{ data: { gid: "456" } }}
      />,
    );
    expect(screen.getByText("asana.createTask")).toBeInTheDocument();
  });

  it("is collapsed by default", () => {
    render(
      <ToolCallCard
        name="slack.postMessage"
        input={{ channel: "C123", text: "Hello" }}
        result={{ ok: true }}
      />,
    );
    expect(screen.queryByText(/"channel"/)).not.toBeInTheDocument();
  });

  it("expands to show input and result on click", () => {
    render(
      <ToolCallCard
        name="slack.postMessage"
        input={{ channel: "C123", text: "Hello" }}
        result={{ ok: true }}
      />,
    );

    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText(/C123/)).toBeInTheDocument();
  });

  it("shows error state for error results", () => {
    render(
      <ToolCallCard
        name="asana.createTask"
        input={{ projectId: "123" }}
        result={{ error: "Not found" }}
      />,
    );
    expect(screen.getByTestId("tool-call-error")).toBeInTheDocument();
  });

  it("shows loading state when loading prop is true", () => {
    render(
      <ToolCallCard
        name="asana.createTask"
        input={{ projectId: "123" }}
        loading={true}
      />,
    );
    expect(screen.getByText("Running...")).toBeInTheDocument();
  });

  it("shows success icon when result is present and not an error", () => {
    render(
      <ToolCallCard
        name="asana.createTask"
        input={{ projectId: "123" }}
        result={{ data: { gid: "456" } }}
      />,
    );
    expect(screen.queryByTestId("tool-call-error")).not.toBeInTheDocument();
    expect(screen.queryByText("Running...")).not.toBeInTheDocument();
  });
});
