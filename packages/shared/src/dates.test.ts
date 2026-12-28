import { describe, expect, it } from "vitest";
import { addDays, dayInIndia, daysBetween, formatDate, formatDay, monthRange } from "./dates";

describe("dayInIndia", () => {
  it("is already the next day just after midnight in India", () => {
    // 12:30 am on 1 January 2027 in India is still 31 December in UTC.
    expect(dayInIndia(new Date("2026-12-31T19:00:00Z"))).toBe("2027-01-01");
  });

  it("changes exactly at midnight in India", () => {
    expect(dayInIndia(new Date("2026-12-22T18:29:59Z"))).toBe("2026-12-22");
    expect(dayInIndia(new Date("2026-12-22T18:30:00Z"))).toBe("2026-12-23");
  });
});

describe("addDays", () => {
  it("crosses months, years and leap days", () => {
    expect(addDays("2026-12-22", 10)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });
});

describe("monthRange", () => {
  it.each([
    ["2026-12-22", "2026-12-01", "2027-01-01"],
    ["2027-02-01", "2027-02-01", "2027-03-01"],
    ["2027-01-31", "2027-01-01", "2027-02-01"],
    ["2027-04-30", "2027-04-01", "2027-05-01"]
  ])("for %s runs from %s up to %s", (day, start, nextStart) => {
    expect(monthRange(day)).toEqual({ start, nextStart });
  });
});

describe("formatDate", () => {
  it("shows a plain date unchanged, with the month as a word", () => {
    expect(formatDate("2026-03-04")).toBe("4 Mar 2026");
    expect(formatDate("2026-09-30")).toBe("30 Sep 2026");
  });

  it("shows a timestamp as the day it was in India", () => {
    expect(formatDate("2026-12-31T19:00:00.123456+00:00")).toBe("1 Jan 2027");
    expect(formatDate("2026-12-31T19:00:00Z")).toBe("1 Jan 2027");
  });

  it("treats a timestamp without a time zone as UTC", () => {
    expect(formatDate("2026-12-31T19:00:00.123456")).toBe("1 Jan 2027");
  });

  it("shows a dash when there is no date", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate(undefined)).toBe("—");
    expect(formatDate("")).toBe("—");
  });
});

describe("daysBetween", () => {
  it("counts days across months and years, in both directions", () => {
    expect(daysBetween("2026-12-22", "2027-01-01")).toBe(10);
    expect(daysBetween("2027-01-01", "2026-12-22")).toBe(-10);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
  });
});

describe("formatDay", () => {
  it("leaves out the year", () => {
    expect(formatDay("2027-01-04")).toBe("4 Jan");
  });
});
