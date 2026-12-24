import { describe, expect, it } from "vitest";
import {
  endOfZonedDayUtc,
  formatInTimeZone,
  startOfZonedDayUtc,
  zonedLocalDateTimeToUtcIso,
} from "./timezone";

describe("timezone helpers", () => {
  it("stores UTC local times without shifting the clock", () => {
    expect(zonedLocalDateTimeToUtcIso("2026-12-24T09:30", "UTC")).toBe(
      "2026-12-24T09:30:00.000Z",
    );
  });

  it("converts Asia/Karachi local time to UTC", () => {
    expect(zonedLocalDateTimeToUtcIso("2026-12-24T14:30", "Asia/Karachi")).toBe(
      "2026-12-24T09:30:00.000Z",
    );
  });

  it("computes zoned day bounds in UTC", () => {
    const noonUtc = new Date("2026-12-24T12:00:00.000Z");
    expect(startOfZonedDayUtc(noonUtc, "UTC").toISOString()).toBe(
      "2026-12-24T00:00:00.000Z",
    );
    expect(endOfZonedDayUtc(noonUtc, "UTC").toISOString()).toBe(
      "2026-12-24T23:59:59.999Z",
    );
  });

  it("formats timestamps in the requested timezone", () => {
    expect(formatInTimeZone("2026-12-24T09:30:00.000Z", "UTC")).toContain(
      "24 Dec 2026",
    );
  });
});
