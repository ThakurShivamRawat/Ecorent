const DOB_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

export const MS_PER_DAY = 86_400_000;
export const MAX_RENTAL_DURATION_DAYS = 3650;
export const MAX_RENTAL_DURATION_MS = MAX_RENTAL_DURATION_DAYS * MS_PER_DAY;

/**
 * Returns { year, month, day, hour, minute, second } for the given epoch ms
 * in the specified IANA timezone (independent of process.env.TZ).
 */
export function getWallClockParts(timeZone = 'Asia/Kolkata', nowMs = Date.now()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = Object.fromEntries(
    formatter
      .formatToParts(new Date(nowMs))
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, Number(p.value)])
  );

  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

export function getTodayDateOnlyString(timeZone = 'Asia/Kolkata', nowMs = Date.now()) {
  const { year, month, day } = getWallClockParts(timeZone, nowMs);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Validates and normalizes a date-only YYYY-MM-DD string (e.g., userDob).
 * Explicitly enforces 1900 <= year <= currentYearInAppTimezone to prevent
 * Date.UTC year 0-99 wrapping and rejects impossible calendar dates (e.g., Feb 30).
 */
export function parseDateOnly(value, { timeZone = 'Asia/Kolkata', nowMs = Date.now() } = {}) {
  if (typeof value !== 'string') {
    return { valid: false, error: 'Date of birth must be a YYYY-MM-DD string' };
  }

  const trimmed = value.trim();
  const match = DOB_REGEX.exec(trimmed);
  if (!match) {
    return { valid: false, error: 'Date of birth must be in YYYY-MM-DD format' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const todayStr = getTodayDateOnlyString(timeZone, nowMs);
  const currentYear = Number(todayStr.slice(0, 4));

  if (year < 1900 || year > currentYear) {
    return { valid: false, error: `Birth year must be between 1900 and ${currentYear}` };
  }

  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() !== month - 1 ||
    utcCheck.getUTCDate() !== day
  ) {
    return { valid: false, error: 'Date of birth is not a valid calendar date' };
  }

  if (trimmed > todayStr) {
    return { valid: false, error: 'Date of birth cannot be in the future' };
  }

  return { valid: true, value: trimmed };
}

/**
 * Parses a timezone-free Java LocalDateTime-compatible string
 * (YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss) without relying on JS Date(str) or process.env.TZ.
 * Rejects timezone offsets (Z, +HH:MM) and invalid calendar/clock combinations.
 */
export function parseLocalDateTime(value, fieldName = 'dateTime') {
  if (typeof value !== 'string') {
    return { valid: false, error: `${fieldName} must be a YYYY-MM-DDTHH:mm:ss string` };
  }

  const trimmed = value.trim();
  const match = LOCAL_DATETIME_REGEX.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      error: `${fieldName} must be in YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss format without timezone offset`,
    };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] !== undefined ? Number(match[6]) : 0;

  if (year < 1970 || year > 2100) {
    return { valid: false, error: `${fieldName} year must be between 1970 and 2100` };
  }

  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second
  ) {
    return { valid: false, error: `${fieldName} is not a valid calendar date or time` };
  }

  const normalized =
    `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` +
    `T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;

  return { valid: true, value: normalized, ms: utcMs };
}

/**
 * Returns the current wall-clock LocalDateTime string and wall-clock epoch ms
 * in APP_TIMEZONE, completely independent of process.env.TZ.
 */
export function getNowLocalDateTime(timeZone = 'Asia/Kolkata', nowMs = Date.now()) {
  const { year, month, day, hour, minute, second } = getWallClockParts(timeZone, nowMs);
  const str =
    `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` +
    `T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  return { str, ms };
}
