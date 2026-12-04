import { describe, expect, it } from "vitest";

import {
  formatPostDate,
  isValidPostDate,
  parsePostDate,
  toDateTimeAttribute,
} from "../../src/core/dates";

describe("formatPostDate", () => {
  it("formats dates with the default locale", () => {
    expect(formatPostDate("2024-06-15")).toBe("15 June 2024");
  });

  it("accepts a custom locale", () => {
    expect(formatPostDate("2024-06-15", "en-US")).toBe("June 15, 2024");
  });
});

describe("parsePostDate / isValidPostDate", () => {
  it("parses ISO dates", () => {
    expect(parsePostDate("2024-06-15T00:00:00.000Z")).toBe(Date.UTC(2024, 5, 15));
    expect(isValidPostDate("2024-06-15")).toBe(true);
  });

  it("rejects values that aren't parseable date strings", () => {
    for (const value of [
      "",
      "   ",
      "18/02/2025",
      "not a date",
      1718409600000,
      null,
      undefined,
    ]) {
      expect(parsePostDate(value)).toBeUndefined();
      expect(isValidPostDate(value)).toBe(false);
    }
  });
});

describe("toDateTimeAttribute", () => {
  it("returns the date in ISO 8601 form", () => {
    expect(toDateTimeAttribute("2024-06-15T00:00:00.000Z")).toBe(
      "2024-06-15T00:00:00.000Z",
    );
    expect(toDateTimeAttribute("2024-06-15")).toBe("2024-06-15T00:00:00.000Z");
    expect(toDateTimeAttribute("2024-06-15T10:30:00+05:30")).toBe(
      "2024-06-15T05:00:00.000Z",
    );
  });

  it("returns undefined for an invalid date", () => {
    expect(toDateTimeAttribute("18/02/2025")).toBeUndefined();
  });
});
