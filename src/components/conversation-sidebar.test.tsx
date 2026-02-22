// @vitest-environment jsdom
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { ConversationSidebar } from "./conversation-sidebar";

describe("ConversationSidebar", () => {
  const conversations = [
    { id: "c1", title: "First chat", createdAt: "2026-02-21T00:00:00Z", updatedAt: "2026-02-21T00:00:00Z" },
    { id: "c2", title: "Second chat", createdAt: "2026-02-20T00:00:00Z", updatedAt: "2026-02-20T00:00:00Z" },
  ];

  it("renders conversation list", () => {
    render(
      <ConversationSidebar
        conversations={conversations}
        activeId={null}
        onSelect={vi.fn()}
        onNew={vi.fn()}
      />,
    );
    expect(screen.getByText("First chat")).toBeInTheDocument();
    expect(screen.getByText("Second chat")).toBeInTheDocument();
  });

  it("highlights active conversation", () => {
    render(
      <ConversationSidebar
        conversations={conversations}
        activeId="c1"
        onSelect={vi.fn()}
        onNew={vi.fn()}
      />,
    );
    const active = screen.getByText("First chat").closest("button") as HTMLElement;
    expect(active?.style.background).toContain("rgba(255");
  });

  it("calls onSelect when conversation clicked", () => {
    const onSelect = vi.fn();
    render(
      <ConversationSidebar
        conversations={conversations}
        activeId={null}
        onSelect={onSelect}
        onNew={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Second chat"));
    expect(onSelect).toHaveBeenCalledWith("c2");
  });

  it("calls onNew when new conversation button clicked", () => {
    const onNew = vi.fn();
    render(
      <ConversationSidebar
        conversations={conversations}
        activeId={null}
        onSelect={vi.fn()}
        onNew={onNew}
      />,
    );
    fireEvent.click(screen.getByText(/new/i));
    expect(onNew).toHaveBeenCalled();
  });

  it("shows empty state when no conversations", () => {
    render(
      <ConversationSidebar
        conversations={[]}
        activeId={null}
        onSelect={vi.fn()}
        onNew={vi.fn()}
      />,
    );
    expect(screen.getByText("No conversations yet")).toBeInTheDocument();
  });
});
