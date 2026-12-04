import { DEFAULT_LOCALE } from "../constants";

/** The date's time in milliseconds, or `undefined` when it isn't a string `Date` can parse. */
export function parsePostDate(value: unknown): number | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

/** True when `value` is a string `Date` can parse. */
export function isValidPostDate(value: unknown): value is string {
  return parsePostDate(value) !== undefined;
}

export function formatPostDate(date: string, locale: string = DEFAULT_LOCALE): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(date));
}

/**
 * The date in ISO 8601 form (`2024-06-15T00:00:00.000Z`), for a `<time dateTime>`
 * attribute. `undefined` when the date can't be parsed.
 */
export function toDateTimeAttribute(date: string): string | undefined {
  const time = parsePostDate(date);
  return time === undefined ? undefined : new Date(time).toISOString();
}
