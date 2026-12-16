const DEFAULT_REMINDER_BODY = "Reminder: {{adventureTitle}} starts {{when}}.\n{{signupUrl}}";
const DEFAULT_FIRST_HOURS = 4;
const DEFAULT_INTERVAL_VALUE = 2;
const DEFAULT_INTERVAL_UNIT = "hours";
const REMINDER_GRACE_MS = 3 * 60 * 1000;

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function coerceSent(raw) {
  const sent = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return sent;
  for (const [key, value] of Object.entries(raw)) {
    if (!key) continue;
    sent[key] = Array.isArray(value)
      ? value.map((item) => Math.round(Number(item))).filter((item) => item > 0)
      : [];
  }
  return sent;
}

function mergeComms(data) {
  const rem = data?.reminders && typeof data.reminders === "object" ? data.reminders : data || {};
  const unit = rem.intervalUnit === "minutes" ? "minutes" : DEFAULT_INTERVAL_UNIT;
  return {
    reminders: {
      enabled: Boolean(rem.enabled),
      firstHoursBefore: clampInt(rem.firstHoursBefore, 1, 168, DEFAULT_FIRST_HOURS),
      intervalValue: clampInt(rem.intervalValue, 1, 10080, DEFAULT_INTERVAL_VALUE),
      intervalUnit: unit,
      body: String(rem.body || DEFAULT_REMINDER_BODY),
      sent: coerceSent(rem.sent)
    }
  };
}

function reminderOffsetsMinutes(firstHoursBefore, intervalValue, intervalUnit) {
  const first = Math.round(Number(firstHoursBefore) * 60);
  if (!(first > 0)) return [];
  const step = intervalUnit === "minutes"
    ? Math.round(Number(intervalValue))
    : Math.round(Number(intervalValue) * 60);
  if (!(step > 0)) return [first];
  const offsets = [];
  for (let t = first; t > 0; t -= step) {
    offsets.push(t);
  }
  return offsets;
}

function reminderSentKey(timeId, startMs) {
  return `${timeId}@${startMs}`;
}

function shouldFireReminder({ nowMs, startMs, offsetMinutes, alreadySent, graceMs = REMINDER_GRACE_MS }) {
  if (alreadySent) return false;
  if (!(startMs > nowMs)) return false;
  const fireAt = startMs - Number(offsetMinutes) * 60 * 1000;
  if (nowMs < fireAt) return false;
  if (nowMs - fireAt > graceMs) return false;
  return true;
}

function reminderFireAts(startMs, offsetsMinutes) {
  return offsetsMinutes
    .map((offset) => startMs - offset * 60 * 1000)
    .filter((at) => at < startMs);
}

function reminderDueOffsets({ scheduled, nowMs, startMs, offsetsMinutes, sent = [], graceMs = REMINDER_GRACE_MS }) {
  if (!scheduled) return [];
  const sentSet = new Set(sent);
  return offsetsMinutes.filter((offset) => shouldFireReminder({
    nowMs,
    startMs,
    offsetMinutes: offset,
    alreadySent: sentSet.has(offset),
    graceMs
  }));
}

module.exports = {
  DEFAULT_REMINDER_BODY,
  DEFAULT_FIRST_HOURS,
  DEFAULT_INTERVAL_VALUE,
  DEFAULT_INTERVAL_UNIT,
  REMINDER_GRACE_MS,
  mergeComms,
  reminderOffsetsMinutes,
  reminderSentKey,
  shouldFireReminder,
  reminderFireAts,
  reminderDueOffsets
};
