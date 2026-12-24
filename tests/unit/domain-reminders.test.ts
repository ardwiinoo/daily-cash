import { describe, expect, it } from "vitest";
import { allowedEndpoint, hasDay, isDue, localParts, validAuth, validDays, validP256dh, validTime, validZone, REMINDER_BODY, type Settings } from "@/lib/domain/reminders";

const base: Settings = { enabled: true, time: "20:00", days: 127, tz: "Asia/Jakarta", lastSentOn: null };
// 2026-12-14 is a Monday. 13:00Z = 20:00 in Jakarta.
const at = (iso: string) => new Date(iso);

describe("Reminder settings belong to the user", () => {
  it("Invalid input: bad time, empty days, unknown zone", () => {
    expect([validTime("25:99"), validTime("7:30"), validTime("19:30")]).toEqual([false, false, true]);
    expect([validDays(0), validDays(128), validDays(1.5), validDays(62)]).toEqual([false, false, false, true]);
    expect([validZone("Mars/Base"), validZone(""), validZone("Asia/Jakarta"), validZone("UTC")]).toEqual([false, false, true, true]);
  });
  it("Days bitmask: bit 0 is Sunday", () => {
    const weekdays = 0b0111110;
    expect([0, 1, 5, 6].map((d) => hasDay(weekdays, d))).toEqual([false, true, true, false]);
  });
});

describe("One generic reminder per day", () => {
  it("Due reminder at the chosen local time", () => {
    expect(isDue(base, at("2026-12-14T13:00:00Z"))).toBe(true);
    expect(isDue(base, at("2026-12-14T12:59:00Z"))).toBe(false);
  });
  it("Sent once: already sent today is not due; the next day is", () => {
    expect(isDue({ ...base, lastSentOn: "2026-12-14" }, at("2026-12-14T13:30:00Z"))).toBe(false);
    expect(isDue({ ...base, lastSentOn: "2026-12-14" }, at("2026-12-15T13:00:00Z"))).toBe(true);
  });
  it("Not a selected day, off, or too late", () => {
    expect(isDue({ ...base, days: 0b0111110 }, at("2026-12-13T13:00:00Z"))).toBe(false); // Sunday
    expect(isDue({ ...base, enabled: false }, at("2026-12-14T13:00:00Z"))).toBe(false);
    expect(isDue(base, at("2026-12-14T15:01:00Z"))).toBe(false); // 22:01 local, past the 2 hour window
    expect(isDue(base, at("2026-12-14T14:59:00Z"))).toBe(true); // 21:59 local
  });
  it("The window never crosses local midnight", () => {
    const late = { ...base, time: "23:30" };
    expect(isDue(late, at("2026-12-14T16:45:00Z"))).toBe(true); // 23:45
    expect(isDue(late, at("2026-12-14T17:05:00Z"))).toBe(false); // 00:05 next day: not the same window
  });
  it("Time zone: the same chosen time fires at each user's own local time", () => {
    const tokyo = { ...base, tz: "Asia/Tokyo" };
    expect([isDue(base, at("2026-12-14T13:30:00Z")), isDue(tokyo, at("2026-12-14T13:30:00Z"))]).toEqual([true, false]);
    expect(isDue(tokyo, at("2026-12-14T11:00:00Z"))).toBe(true);
    expect(localParts(at("2026-12-14T17:30:00Z"), "Asia/Jakarta")).toEqual({ date: "2026-12-15", minutes: 30, weekday: 2 });
  });
  it("Fixed text carries no data", () => {
    expect(REMINDER_BODY).not.toMatch(/\d/);
  });
});

describe("Devices subscribe only on a user action", () => {
  it("Allowed endpoints", () => {
    for (const u of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://web.push.apple.com/abc", "https://wns2-par02p.notify.windows.com/w/?token=x"]) expect(allowedEndpoint(u)).toBe(true);
  });
  it("Disallowed endpoint: http, internal, unknown host, ports, credentials, lookalikes", () => {
    for (const u of [
      "http://fcm.googleapis.com/x",
      "https://127.0.0.1/x",
      "https://10.0.0.5/x",
      "https://localhost/x",
      "https://example.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com.evil.com/x",
      "https://evilpush.apple.com.evil.test/x",
      "https://notify.windows.com/x",
      "not a url",
      "",
    ]) expect(allowedEndpoint(u)).toBe(false);
    expect(allowedEndpoint(`https://fcm.googleapis.com/${"a".repeat(2100)}`)).toBe(false);
  });
  it("Key shapes", () => {
    expect([validP256dh("A".repeat(87)), validP256dh("A".repeat(86)), validAuth("a".repeat(22)), validAuth("a+".repeat(11))]).toEqual([true, false, true, false]);
  });
});
