import { describe, expect, it } from "vitest";
import { addressInLink, connectLink, isSecretKey, readAddress } from "./connect";

const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=+$/, "")}.y`;

describe("readAddress", () => {
  it("takes an address as it is typed or copied", () => {
    for (const typed of ["policydesk.example.com", " https://policydesk.example.com/today?x=1 ", "HTTPS://PolicyDesk.example.com/"]) {
      expect(readAddress(typed)).toEqual({ origin: "https://policydesk.example.com", host: "policydesk.example.com", isPrivate: false });
    }
    expect(readAddress("https://policydesk.example.com:8443").host).toBe("policydesk.example.com:8443");
  });

  it("does without https only on this device and in the same network", () => {
    for (const host of ["192.168.1.5:3000", "10.0.2.2:3000", "172.20.0.4", "localhost:3000", "office.local", "[fd00::1]:3000"]) {
      expect(readAddress(host)).toEqual({ origin: `http://${host}`, host, isPrivate: true });
    }
    expect(readAddress("https://192.168.1.5").origin).toBe("https://192.168.1.5");
    // These only look like it.
    for (const host of ["10.0.0.1.example.com", "192.168.example.com", "172.32.0.1", "11.0.0.1", "local", "localhost.example.com"]) {
      expect(() => readAddress(`http://${host}`), host).toThrow();
    }
  });

  it("refuses what is not the address of a web app", () => {
    const bad = ["", "policydesk", "file:///etc/passwd", "javascript://x.example/%0aalert(1)", "https://policydesk.example.com@evil.example", "https://pоlicydesk.example", "two words.example"];
    for (const text of bad) expect(() => readAddress(text), text).toThrow(/address/);
  });
});

it("finds the address in its own link and in no other", () => {
  expect(addressInLink(connectLink("https://policydesk.example.com"))).toBe("https://policydesk.example.com");
  expect(addressInLink("policydesk://connect?from=x&address=a.example")).toBe("a.example");
  for (const link of ["policydesk://connect", "policydesk://other?address=a.example", "https://a.example/connect?address=b.example", "policydesk://connect?address=%"]) {
    expect(addressInLink(link), link).toBeNull();
  }
});

it("tells a public key from a secret one", () => {
  for (const key of ["sb_publishable_abc", jwt("anon")]) expect(isSecretKey(key)).toBe(false);
  for (const key of ["sb_secret_abc", jwt("service_role"), "x.not-a-token.y"]) expect(isSecretKey(key)).toBe(true);
});
