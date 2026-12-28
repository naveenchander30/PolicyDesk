import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InstalmentProgress } from "./instalment-progress";

const rpc = vi.fn();
const router = { refresh: vi.fn() };
vi.mock("@/lib/supabase/browser", () => ({ createBrowserSupabaseClient: () => ({ rpc }) }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const answer = (data: number) => ({ data, error: null });

describe("InstalmentProgress", () => {
  beforeEach(() => {
    rpc.mockReset();
    router.refresh.mockReset();
  });

  it("repeats the call until nothing is left, counts, and loads the page again", async () => {
    let finish = () => {};
    rpc
      .mockResolvedValueOnce(answer(900))
      .mockResolvedValueOnce(answer(300))
      .mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(answer(0)); }));
    render(<InstalmentProgress />);
    expect(await screen.findByText(/1,200 created so far/)).toHaveTextContent("The sums here are not complete yet.");
    expect(router.refresh).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("says when it failed, and goes on after another try", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "no answer" } }).mockResolvedValue(answer(0));
    render(<InstalmentProgress />);
    expect(await screen.findByRole("alert")).toHaveTextContent("some may be missing here. no answer");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("stops when the agent leaves", async () => {
    let finish = () => {};
    rpc.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(answer(300)); }));
    const { unmount } = render(<InstalmentProgress />);
    unmount();
    finish();
    await Promise.resolve();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
