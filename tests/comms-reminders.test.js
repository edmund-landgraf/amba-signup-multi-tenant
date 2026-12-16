const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  reminderOffsetsMinutes,
  shouldFireReminder,
  reminderSentKey,
  reminderFireAts,
  reminderDueOffsets,
  mergeComms,
  REMINDER_GRACE_MS
} = require("../lib/comms-reminders");

describe("session reminder offsets", () => {
  it("defaults 4 hours then every 2 hours to T-4h and T-2h, not T-0", () => {
    assert.deepEqual(reminderOffsetsMinutes(4, 2, "hours"), [240, 120]);
    const start = Date.parse("2026-09-13T20:00:00.000Z");
    const ats = reminderFireAts(start, [240, 120]);
    assert.deepEqual(ats, [start - 240 * 60 * 1000, start - 120 * 60 * 1000]);
    assert.ok(ats.every((at) => at < start));
  });

  it("uses 4 hours then every 3 hours as T-4h and T-1h", () => {
    assert.deepEqual(reminderOffsetsMinutes(4, 3, "hours"), [240, 60]);
  });

  it("keeps only the first ping when the interval is larger than the first offset", () => {
    assert.deepEqual(reminderOffsetsMinutes(4, 5, "hours"), [240]);
  });

  it("supports a minutes interval", () => {
    assert.deepEqual(reminderOffsetsMinutes(1, 20, "minutes"), [60, 40, 20]);
  });

  it("does not fire at or after start", () => {
    const startMs = 1_000_000;
    assert.equal(shouldFireReminder({
      nowMs: startMs,
      startMs,
      offsetMinutes: 120,
      alreadySent: false,
      graceMs: REMINDER_GRACE_MS
    }), false);
  });

  it("skips missed windows instead of catch-up spam", () => {
    const startMs = 10 * 60 * 60 * 1000;
    const nowMs = startMs - 60 * 60 * 1000;
    assert.equal(shouldFireReminder({
      nowMs,
      startMs,
      offsetMinutes: 240,
      alreadySent: false,
      graceMs: REMINDER_GRACE_MS
    }), false);
  });

  it("fires inside the grace window after the offset", () => {
    const startMs = 10 * 60 * 60 * 1000;
    const fireAt = startMs - 240 * 60 * 1000;
    assert.equal(shouldFireReminder({
      nowMs: fireAt + 30 * 1000,
      startMs,
      offsetMinutes: 240,
      alreadySent: false,
      graceMs: REMINDER_GRACE_MS
    }), true);
    assert.equal(shouldFireReminder({
      nowMs: fireAt + 30 * 1000,
      startMs,
      offsetMinutes: 240,
      alreadySent: true,
      graceMs: REMINDER_GRACE_MS
    }), false);
  });

  it("does not queue pings for unscheduled slots", () => {
    const startMs = Date.now() + 4 * 60 * 60 * 1000;
    const nowMs = startMs - 4 * 60 * 60 * 1000 + 1000;
    assert.deepEqual(reminderDueOffsets({
      scheduled: false,
      nowMs,
      startMs,
      offsetsMinutes: [240, 120]
    }), []);
    assert.deepEqual(reminderDueOffsets({
      scheduled: true,
      nowMs,
      startMs,
      offsetsMinutes: [240, 120]
    }), [240]);
  });

  it("keys sent state by slot id and start time", () => {
    assert.equal(reminderSentKey("slot-1", 123), "slot-1@123");
  });

  it("defaults reminder settings when merging", () => {
    const merged = mergeComms(null);
    assert.equal(merged.reminders.enabled, false);
    assert.equal(merged.reminders.firstHoursBefore, 4);
    assert.equal(merged.reminders.intervalValue, 2);
    assert.equal(merged.reminders.intervalUnit, "hours");
  });
});
