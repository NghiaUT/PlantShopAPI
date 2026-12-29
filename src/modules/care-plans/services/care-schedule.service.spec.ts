import 'reflect-metadata';
import {
  addCalendarDays,
  diffCalendarDays,
  getGmt7DayBoundsUtc,
  toGmt7CalendarDate,
} from '../../../common/utils/gmt7-calendar.util';
import { CareScheduleService } from './care-schedule.service';

/**
 * Table-driven unit tests cho pure domain service `CareScheduleService` & helper `gmt7-calendar.util`
 * (`T-410`, `US-23`, `BR-035`, `NFR-019`, `ADR-016`, `docs/planning/test-plan.md` §2.4).
 */
describe('CareScheduleService (Pure GMT+7 Domain Service)', () => {
  let service: CareScheduleService;

  beforeEach(() => {
    service = new CareScheduleService();
  });

  it('has ZERO constructor dependencies (pure domain service without TypeORM Repository/DataSource)', () => {
    const paramTypes = Reflect.getMetadata('design:paramtypes', CareScheduleService) as
      unknown[] | undefined;
    expect(paramTypes ?? []).toHaveLength(0);
  });

  describe('calculate() — table-driven GMT+7 calendar schedule tests (test-plan.md §2.4)', () => {
    it.each([
      {
        label: 'biên ngày GMT+7 trước/sau nửa đêm (23:30 ngày 28 -> 00:05 ngày 29, interval = 1)',
        lastWateredAt: new Date('2026-12-28T16:30:00.000Z'), // 23:30 GMT+7 2026-12-28
        wateringIntervalDays: 1,
        now: new Date('2026-12-28T17:05:00.000Z'), // 00:05 GMT+7 2026-12-29
        expected: {
          todayGmt7: '2026-12-29',
          lastWateredDateGmt7: '2026-12-28',
          nextWateringDate: '2026-12-29',
          isDue: true,
          overdueDays: 0,
        },
      },
      {
        label: 'đúng 1ms trước nửa đêm GMT+7 (23:59:59.999 ngày 28) chưa sang ngày 29',
        lastWateredAt: new Date('2026-12-28T16:30:00.000Z'),
        wateringIntervalDays: 1,
        now: new Date('2026-12-28T16:59:59.999Z'), // 23:59:59.999 GMT+7 2026-12-28
        expected: {
          todayGmt7: '2026-12-28',
          lastWateredDateGmt7: '2026-12-28',
          nextWateringDate: '2026-12-29',
          isDue: false,
          overdueDays: 0,
        },
      },
      {
        label: 'đúng 00:00:00.000 GMT+7 (17:00:00.000Z) đã sang ngày mới',
        lastWateredAt: new Date('2026-12-28T16:30:00.000Z'),
        wateringIntervalDays: 1,
        now: new Date('2026-12-28T17:00:00.000Z'), // 00:00:00.000 GMT+7 2026-12-29
        expected: {
          todayGmt7: '2026-12-29',
          lastWateredDateGmt7: '2026-12-28',
          nextWateringDate: '2026-12-29',
          isDue: true,
          overdueDays: 0,
        },
      },
      {
        label: 'chưa đến hạn (lastWateredDate = 2026-12-28, interval = 3, today = 2026-12-29)',
        lastWateredAt: new Date('2026-12-28T05:00:00.000Z'), // 12:00 GMT+7 2026-12-28
        wateringIntervalDays: 3,
        now: new Date('2026-12-29T05:00:00.000Z'), // 12:00 GMT+7 2026-12-29
        expected: {
          todayGmt7: '2026-12-29',
          lastWateredDateGmt7: '2026-12-28',
          nextWateringDate: '2026-12-31',
          isDue: false,
          overdueDays: 0,
        },
      },
      {
        label:
          'quá hạn nhiều ngày (lastWateredDate = 2026-12-20, interval = 3, today = 2026-12-29)',
        lastWateredAt: new Date('2026-12-20T02:00:00.000Z'),
        wateringIntervalDays: 3,
        now: new Date('2026-12-29T02:00:00.000Z'),
        expected: {
          todayGmt7: '2026-12-29',
          lastWateredDateGmt7: '2026-12-20',
          nextWateringDate: '2026-12-23',
          isDue: true,
          overdueDays: 6,
        },
      },
      {
        label: 'lastWateredAt = null (chưa từng tưới -> đến hạn ngay hôm nay, overdueDays = 0)',
        lastWateredAt: null,
        wateringIntervalDays: 5,
        now: new Date('2026-12-29T03:00:00.000Z'),
        expected: {
          todayGmt7: '2026-12-29',
          lastWateredDateGmt7: null,
          nextWateringDate: '2026-12-29',
          isDue: true,
          overdueDays: 0,
        },
      },
      {
        label: 'qua biên năm (2026-12-30 + 3 ngày -> 2027-01-02)',
        lastWateredAt: new Date('2026-12-30T10:00:00.000Z'), // 17:00 GMT+7 2026-12-30
        wateringIntervalDays: 3,
        now: new Date('2027-01-04T01:00:00.000Z'), // 08:00 GMT+7 2027-01-04
        expected: {
          todayGmt7: '2027-01-04',
          lastWateredDateGmt7: '2026-12-30',
          nextWateringDate: '2027-01-02',
          isDue: true,
          overdueDays: 2,
        },
      },
      {
        label: 'năm nhuận (2028-02-28 + 1 ngày -> 2028-02-29)',
        lastWateredAt: new Date('2028-02-28T01:00:00.000Z'),
        wateringIntervalDays: 1,
        now: new Date('2028-02-29T01:00:00.000Z'),
        expected: {
          todayGmt7: '2028-02-29',
          lastWateredDateGmt7: '2028-02-28',
          nextWateringDate: '2028-02-29',
          isDue: true,
          overdueDays: 0,
        },
      },
      {
        label: 'năm không nhuận (2026-02-28 + 1 ngày -> 2026-03-01)',
        lastWateredAt: new Date('2026-02-28T01:00:00.000Z'),
        wateringIntervalDays: 1,
        now: new Date('2026-03-01T01:00:00.000Z'),
        expected: {
          todayGmt7: '2026-03-01',
          lastWateredDateGmt7: '2026-02-28',
          nextWateringDate: '2026-03-01',
          isDue: true,
          overdueDays: 0,
        },
      },
    ])('$label', ({ lastWateredAt, wateringIntervalDays, now, expected }) => {
      expect(service.calculate({ lastWateredAt, wateringIntervalDays }, now)).toEqual(expected);
    });

    it('recalculates nextWateringDate, isDue, and overdueDays immediately when wateringIntervalDays changes from 7 to 2', () => {
      const lastWateredAt = new Date('2026-12-25T03:00:00.000Z'); // 10:00 GMT+7 2026-12-25
      const now = new Date('2026-12-29T03:00:00.000Z'); // 10:00 GMT+7 2026-12-29

      const withInterval7 = service.calculate({ lastWateredAt, wateringIntervalDays: 7 }, now);
      expect(withInterval7).toEqual({
        todayGmt7: '2026-12-29',
        lastWateredDateGmt7: '2026-12-25',
        nextWateringDate: '2027-01-01',
        isDue: false,
        overdueDays: 0,
      });

      const withInterval2 = service.calculate({ lastWateredAt, wateringIntervalDays: 2 }, now);
      expect(withInterval2).toEqual({
        todayGmt7: '2026-12-29',
        lastWateredDateGmt7: '2026-12-25',
        nextWateringDate: '2026-12-27',
        isDue: true,
        overdueDays: 2,
      });
    });

    it('throws when wateringIntervalDays is not a positive safe integer', () => {
      const now = new Date('2026-12-29T03:00:00.000Z');
      expect(() =>
        service.calculate({ lastWateredAt: now, wateringIntervalDays: 0 }, now),
      ).toThrow();
      expect(() =>
        service.calculate({ lastWateredAt: now, wateringIntervalDays: -2 }, now),
      ).toThrow();
      expect(() =>
        service.calculate({ lastWateredAt: now, wateringIntervalDays: 2.5 }, now),
      ).toThrow();
    });
  });

  describe('getTodayGmt7() & getGmt7DayBounds() (ADR-016, NFR-019)', () => {
    it.each([
      {
        label: '00:00:01 GMT+7 ngày 29 (2026-12-28T17:00:01Z)',
        now: new Date('2026-12-28T17:00:01.000Z'),
        expectedDate: '2026-12-29',
        expectedStartIso: '2026-12-28T17:00:00.000Z',
        expectedEndIso: '2026-12-29T17:00:00.000Z',
      },
      {
        label: '23:59:59.999 GMT+7 ngày 28 (2026-12-28T16:59:59.999Z)',
        now: new Date('2026-12-28T16:59:59.999Z'),
        expectedDate: '2026-12-28',
        expectedStartIso: '2026-12-27T17:00:00.000Z',
        expectedEndIso: '2026-12-28T17:00:00.000Z',
      },
      {
        label: 'đúng 00:00:00.000 GMT+7 ngày 01/01/2027 (2026-12-31T17:00:00.000Z)',
        now: new Date('2026-12-31T17:00:00.000Z'),
        expectedDate: '2027-01-01',
        expectedStartIso: '2026-12-31T17:00:00.000Z',
        expectedEndIso: '2027-01-01T17:00:00.000Z',
      },
    ])('$label', ({ now, expectedDate, expectedStartIso, expectedEndIso }) => {
      expect(service.getTodayGmt7(now)).toBe(expectedDate);
      const bounds = service.getGmt7DayBounds(now);
      expect(bounds.date).toBe(expectedDate);
      expect(bounds.startUtc.toISOString()).toBe(expectedStartIso);
      expect(bounds.endUtc.toISOString()).toBe(expectedEndIso);
    });

    it('supports default now parameter without throwing', () => {
      expect(service.getTodayGmt7()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const bounds = service.getGmt7DayBounds();
      expect(bounds.endUtc.getTime() - bounds.startUtc.getTime()).toBe(24 * 60 * 60 * 1000);
      expect(service.calculate({ lastWateredAt: null, wateringIntervalDays: 3 }).isDue).toBe(true);
    });
  });

  describe('gmt7-calendar.util defensive guards', () => {
    it('throws on invalid Date or malformed calendar date strings', () => {
      expect(() => toGmt7CalendarDate(new Date('invalid'))).toThrow();
      expect(() => getGmt7DayBoundsUtc(new Date(Number.NaN))).toThrow();
      expect(() => addCalendarDays('2026/12/29', 1)).toThrow();
      expect(() => addCalendarDays('2026-02-30', 1)).toThrow();
      expect(() => addCalendarDays('2026-12-29', 1.5)).toThrow();
      expect(() => diffCalendarDays('2026-13-01', '2026-12-01')).toThrow();
    });
  });
});
