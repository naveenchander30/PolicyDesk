import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListSearch } from "./list-search";

const replace = vi.fn();
const router = { replace };
let address = "";
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/clients",
  useSearchParams: () => new URLSearchParams(address)
}));

const type = (value: string) => fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value } });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("ListSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    replace.mockReset();
    address = "";
  });
  afterEach(() => vi.useRealTimers());

  it("asks once when the typing stops, from the first page on", () => {
    address = "sort=name&page=3";
    render(<ListSearch label="Search" />);
    type("as");
    wait(100);
    type("asha r");
    wait(249);
    expect(replace).not.toHaveBeenCalled();
    wait(1);
    expect(replace.mock.calls).toEqual([["/clients?sort=name&q=asha+r", { scroll: false }]]);
  });

  it("shows the search of the address, and an empty box ends it", () => {
    address = "q=asha";
    render(<ListSearch label="Search" />);
    expect(screen.getByRole("searchbox")).toHaveValue("asha");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    wait(250);
    expect(replace).toHaveBeenCalledWith("/clients", { scroll: false });
  });

  it("starts in the box when the agent came to look for someone", () => {
    render(<ListSearch label="Search" startsWithSearch />);
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });
});
