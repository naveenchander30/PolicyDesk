// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readBody, readJson } from "./request-body";

const post = (body: BodyInit, headers: HeadersInit = {}) =>
  new Request("https://desk.test/api", { method: "POST", body, headers, duplex: "half" } as RequestInit);

describe("reading a request", () => {
  it("gives the JSON, and null for anything else", async () => {
    expect(await readJson(post('{"email":"அ@agent.test"}'))).toEqual({ email: "அ@agent.test" });
    expect(await readJson(post("{"))).toBeNull();
    expect(await readJson(post(""))).toBeNull();
  });

  it("stops reading at the limit, also when no size was announced", async () => {
    let sent = 0;
    const endless = new ReadableStream({
      pull(controller) {
        sent += 1024;
        controller.enqueue(new Uint8Array(1024));
      }
    });
    expect(await readBody(post(endless), 10 * 1024)).toBeNull();
    expect(sent).toBeLessThan(20 * 1024);
  });

  it("does not start when the announced size is too large", async () => {
    const request = post("{}", { "content-length": "5000000" });
    expect(await readJson(request)).toBeNull();
    expect(request.bodyUsed).toBe(false);
  });
});
