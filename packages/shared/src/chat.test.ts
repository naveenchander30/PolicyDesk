import { describe, expect, it } from "vitest";
import { initialsOf, senderName } from "./chat";

describe("who writes", () => {
  const talk = { client_name: null, contact_name: "asha k", contact_phone: "+919876543210" };

  it("names the client, and gives the number of somebody who is none", () => {
    expect(senderName({ ...talk, client_name: "Asha Rao" })).toBe("Asha Rao");
    expect(senderName(talk)).toBe("asha k (+91 98765 43210)");
    expect(senderName({ ...talk, contact_name: null })).toBe("+919876543210");
    expect(senderName({ ...talk, contact_phone: null })).toBe("asha k");
  });

  it("takes the first letters of the first and the last name", () => {
    expect(["Asha Rao", "asha", "A. K. Menon", "\u{1F338} Meera", "आशा राव", "+919876543210"].map(initialsOf)).toEqual(["AR", "A", "AM", "M", "आरा", "#"]);
  });
});
