/**
 * Pure helper chuẩn hóa ngày lịch theo múi giờ `Asia/Ho_Chi_Minh` (`GMT+7`)
 * (`T-410`, `BR-035`, `NFR-019`, `ADR-016`).
 *
 * Lưu ý: Việt Nam (`Asia/Ho_Chi_Minh`) không áp dụng DST nên offset cố định là UTC+7.
 * Toàn bộ phép tính sử dụng arithmetic UTC trên offset +7h để bất biến trước timezone của OS/container.
 */
export const GMT7_OFFSET_HOURS = 7;
export const GMT7_OFFSET_MS = GMT7_OFFSET_HOURS * 60 * 60 * 1000;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

const ISO_CALENDAR_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface Gmt7DayBounds {
  /** Ngày lịch theo `Asia/Ho_Chi_Minh` (`YYYY-MM-DD`). */
  date: string;
  /** Mốc bắt đầu ngày `00:00:00.000 GMT+7` quy đổi sang UTC (`inclusive`). */
  startUtc: Date;
  /** Mốc bắt đầu ngày kế tiếp `00:00:00.000 GMT+7` quy đổi sang UTC (`exclusive`). */
  endUtc: Date;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function pad4(value: number): string {
  return String(value).padStart(4, '0');
}

function assertValidDate(date: Date, label: string): void {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new Error(`${label} phải là Date hợp lệ`);
  }
}

function parseCalendarDateUtcMs(dateStr: string): number {
  const match = ISO_CALENDAR_DATE_REGEX.exec(dateStr);
  if (!match) {
    throw new Error(`Ngày lịch không hợp lệ (yêu cầu YYYY-MM-DD): ${dateStr}`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const verify = new Date(utcMs);

  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day
  ) {
    throw new Error(`Ngày lịch không tồn tại: ${dateStr}`);
  }

  return utcMs;
}

/**
 * Quy đổi mốc thời gian `Date` (UTC) sang chuỗi ngày lịch `YYYY-MM-DD` theo `Asia/Ho_Chi_Minh` (`GMT+7`).
 */
export function toGmt7CalendarDate(date: Date): string {
  assertValidDate(date, 'date');
  const shifted = new Date(date.getTime() + GMT7_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Cộng số ngày lịch nguyên vào chuỗi ngày `YYYY-MM-DD` và trả về chuỗi `YYYY-MM-DD`.
 */
export function addCalendarDays(dateStr: string, days: number): string {
  if (!Number.isSafeInteger(days)) {
    throw new Error('days phải là số nguyên an toàn');
  }

  const baseUtcMs = parseCalendarDateUtcMs(dateStr);
  const next = new Date(baseUtcMs + days * MS_PER_DAY);
  return `${pad4(next.getUTCFullYear())}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

/**
 * Tính hiệu số ngày lịch (`laterDateStr - earlierDateStr`) giữa 2 chuỗi `YYYY-MM-DD`.
 */
export function diffCalendarDays(laterDateStr: string, earlierDateStr: string): number {
  const laterMs = parseCalendarDateUtcMs(laterDateStr);
  const earlierMs = parseCalendarDateUtcMs(earlierDateStr);
  return Math.round((laterMs - earlierMs) / MS_PER_DAY);
}

/**
 * Trả về khung nửa mở `[startUtc, endUtc)` đại diện cho trọn ngày lịch `Asia/Ho_Chi_Minh` (`GMT+7`)
 * chứa mốc `now` (dùng cho Care Plan và đếm hạn mức đơn/ngày `maxOrdersPerDay` của Agent PAT).
 */
export function getGmt7DayBoundsUtc(now: Date = new Date()): Gmt7DayBounds {
  const date = toGmt7CalendarDate(now);
  const midnightGmt7AsUtcMs = parseCalendarDateUtcMs(date);
  const startUtc = new Date(midnightGmt7AsUtcMs - GMT7_OFFSET_MS);
  const endUtc = new Date(startUtc.getTime() + MS_PER_DAY);
  return { date, startUtc, endUtc };
}
