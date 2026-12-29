import { Injectable } from '@nestjs/common';
import {
  addCalendarDays,
  diffCalendarDays,
  type Gmt7DayBounds,
  getGmt7DayBoundsUtc,
  toGmt7CalendarDate,
} from '../../../common/utils/gmt7-calendar.util';

/**
 * Đầu vào tối thiểu để tính lịch tưới động cho một Care Plan (`BR-035`, `ADR-016`).
 */
export interface CareScheduleInput {
  lastWateredAt: Date | null;
  wateringIntervalDays: number;
}

/**
 * Kết quả tính lịch tưới động theo ngày lịch `Asia/Ho_Chi_Minh` (`GMT+7`).
 */
export interface CareScheduleResult {
  todayGmt7: string;
  lastWateredDateGmt7: string | null;
  nextWateringDate: string;
  isDue: boolean;
  overdueDays: number;
}

/**
 * Pure Domain Service tính toán hạn tưới cây (`nextWateringDate`, `isDue`, `overdueDays`)
 * theo ngày lịch `Asia/Ho_Chi_Minh` (`GMT+7`) (`T-410`, `FR-034`, `BR-035`, `NFR-019`, `ADR-016`).
 *
 * Lưu ý: Tuyệt đối KHÔNG inject TypeORM `Repository` hay `DataSource` vào service này (`ADR-008`, `ADR-016`).
 */
@Injectable()
export class CareScheduleService {
  /**
   * Trả về chuỗi ngày lịch hôm nay (`YYYY-MM-DD`) theo `Asia/Ho_Chi_Minh` (`GMT+7`).
   */
  getTodayGmt7(now: Date = new Date()): string {
    return toGmt7CalendarDate(now);
  }

  /**
   * Trả về khung nửa mở `[startUtc, endUtc)` đại diện cho ngày lịch `GMT+7` chứa mốc `now`.
   * Dùng chung cho Care Plan và kiểm tra hạn mức số đơn/ngày của Agent PAT (`NFR-019`, `ADR-016`).
   */
  getGmt7DayBounds(now: Date = new Date()): Gmt7DayBounds {
    return getGmt7DayBoundsUtc(now);
  }

  /**
   * Tính động `nextWateringDate`, `isDue`, `overdueDays` theo ngày lịch `GMT+7` từ `lastWateredAt`
   * và `wateringIntervalDays` (`BR-035`, `ADR-016`).
   */
  calculate(input: CareScheduleInput, now: Date = new Date()): CareScheduleResult {
    if (!Number.isSafeInteger(input.wateringIntervalDays) || input.wateringIntervalDays < 1) {
      throw new Error('wateringIntervalDays phải là số nguyên dương');
    }

    const todayGmt7 = toGmt7CalendarDate(now);

    if (input.lastWateredAt === null) {
      return {
        todayGmt7,
        lastWateredDateGmt7: null,
        nextWateringDate: todayGmt7,
        isDue: true,
        overdueDays: 0,
      };
    }

    const lastWateredDateGmt7 = toGmt7CalendarDate(input.lastWateredAt);
    const nextWateringDate = addCalendarDays(lastWateredDateGmt7, input.wateringIntervalDays);
    const diffDays = diffCalendarDays(todayGmt7, nextWateringDate);

    return {
      todayGmt7,
      lastWateredDateGmt7,
      nextWateringDate,
      isDue: diffDays >= 0,
      overdueDays: Math.max(0, diffDays),
    };
  }
}
