// @vitest-environment node
import { createServer } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { freePorts, isFree } from "./tools";

const open: ReturnType<typeof createServer>[] = [];
const listen = (host: string, port = 0) =>
  new Promise<number>((resolve, reject) => {
    const server = createServer().once("error", reject);
    open.push(server);
    server.listen(port, host, () => resolve((server.address() as { port: number }).port));
  });
afterEach(() => Promise.all(open.splice(0).map((server) => new Promise((resolve) => server.close(resolve)))));

describe("a port", () => {
  it.each(["localhost", "127.0.0.1"])("is taken when another program listens at %s", async (host) => {
    const port = await listen(host);
    expect(await isFree(port)).toBe(false);
    expect(await freePorts(port, 1)).toBeGreaterThan(port);
  });

  it("is free when nobody listens, and stays free after the look", async () => {
    const port = await listen("127.0.0.1");
    await new Promise((resolve) => open.pop()!.close(resolve));
    expect(await isFree(port)).toBe(true);
    expect(await isFree(port)).toBe(true);
  });
});
