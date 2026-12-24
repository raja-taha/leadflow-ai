export const DEFAULT_TIMEZONE = "UTC";

export function isValidTimeZone(value: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function resolveTimeZone(value: string | null | undefined): string {
  if (value && isValidTimeZone(value)) {
    return value;
  }
  return DEFAULT_TIMEZONE;
}

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);

  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");

  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

function offsetMs(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - date.getTime();
}

export function zonedLocalDateTimeToUtcIso(
  localDateTime: string,
  timeZone: string,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localDateTime);
  if (!match) {
    throw new Error("The due date and time are invalid.");
  }

  const [, year, month, day, hour, minute] = match;
  const utcGuess = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    0,
  );
  const firstPass = new Date(utcGuess - offsetMs(new Date(utcGuess), timeZone));
  const secondPass = new Date(utcGuess - offsetMs(firstPass, timeZone));
  return secondPass.toISOString();
}

export function formatInTimeZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: resolveTimeZone(timeZone),
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function zonedDateStamp(date: Date, timeZone: string): string {
  const parts = zonedParts(date, resolveTimeZone(timeZone));
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function startOfZonedDayUtc(date: Date, timeZone: string): Date {
  return new Date(
    zonedLocalDateTimeToUtcIso(
      `${zonedDateStamp(date, timeZone)}T00:00`,
      timeZone,
    ),
  );
}

export function endOfZonedDayUtc(date: Date, timeZone: string): Date {
  const start = startOfZonedDayUtc(date, timeZone);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
}

export function defaultFollowupDueLocal(
  timeZone: string,
  hoursFromNow = 4,
): string {
  return toDateTimeLocalValue(
    new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString(),
    timeZone,
  );
}

export function toDateTimeLocalValue(iso: string, timeZone: string): string {
  const parts = zonedParts(new Date(iso), resolveTimeZone(timeZone));
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}T${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}
