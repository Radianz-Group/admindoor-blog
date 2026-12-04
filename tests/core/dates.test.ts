import { describe, expect, it } from "vitest";

import {
  formatPostDate,
  getDisplayUpdatedDate,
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

  it("writes the short style with a two-digit day and short month", () => {
    expect(formatPostDate("2025-01-08T12:00:00.000Z", undefined, "short")).toBe(
      "08 Jan 2025",
    );
    expect(formatPostDate("2025-01-08T12:00:00.000Z", "en-US", "short")).toBe(
      "Jan 08, 2025",
    );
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

describe("getDisplayUpdatedDate", () => {
  it("returns the updated date when it's on a later day", () => {
    expect(
      getDisplayUpdatedDate("2024-01-15T12:00:00.000Z", "2024-02-01T12:00:00.000Z"),
    ).toEqual({ date: "1 February 2024", dateTime: "2024-02-01T12:00:00.000Z" });
  });

  it("formats with the given style", () => {
    expect(
      getDisplayUpdatedDate(
        "2025-01-08T12:00:00.000Z",
        "2025-01-09T12:00:00.000Z",
        undefined,
        "short",
      )?.date,
    ).toBe("09 Jan 2025");
  });

  it("formats with the given locale", () => {
    expect(
      getDisplayUpdatedDate(
        "2024-01-15T12:00:00.000Z",
        "2024-02-01T12:00:00.000Z",
        "en-US",
      )?.date,
    ).toBe("February 1, 2024");
  });

  it("shows nothing when there's no later day to show", () => {
    // Noon UTC: the same calendar day from UTC-12 to UTC+11.
    const published = "2024-01-15T12:00:00.000Z";
    for (const updatedAt of [
      undefined,
      "",
      "not a date",
      published,
      "2024-01-15T13:00:00.000Z", // same day as shown
      "2024-01-10T12:00:00.000Z", // before the publish date
    ]) {
      expect(getDisplayUpdatedDate(published, updatedAt)).toBeUndefined();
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
