import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast, type ToastAction, type ToastType } from "./toast-context";

function show(message: string, type: ToastType, action?: ToastAction) {
  function Trigger() {
    const { addToast } = useToast();
    return <button onClick={() => addToast(message, type, action)}>Show</button>;
  }

  render(
    <ToastProvider>
      <Trigger />
    </ToastProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
}

const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("toasts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces success politely", () => {
    show("Saved.", "success");
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("announces errors as alerts", () => {
    show("Not saved.", "error");
    expect(screen.getByRole("alert")).toHaveTextContent("Not saved.");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("keeps an action within reach for about eight seconds", async () => {
    show("Saved.", "success", { label: "Undo", onClick: vi.fn() });

    await after(7500);
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    await after(1500);
    expect(screen.queryByText("Saved.")).not.toBeInTheDocument();
  });

  it("runs an action once, and stays until it is finished", async () => {
    let finish = () => {};
    const undo = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    show("Saved.", "success", { label: "Undo", onClick: undo });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await after(2000);

    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();

    finish();
    await after(1000);
    expect(screen.queryByText("Saved.")).not.toBeInTheDocument();
  });
});
