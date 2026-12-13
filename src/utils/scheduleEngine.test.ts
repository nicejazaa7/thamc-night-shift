import { describe, expect, it } from 'vitest';
import { DEFAULT_FIXED_RULES } from '../data/defaultRules';
import {
  buildMonthRows,
  buildNormalizedSwapPair,
  computeDoctorCounts,
  extractMedicalLicenseDigits,
  findConflictingPendingRequest,
  findDriftedRequestLegs,
  getDefaultTargetMonth,
  getFixedDoctorForDate,
  getPendingMonthKeys,
  getPremierRemainingMinutes,
  getUpfrontMonths,
  getWeekdayOccurrence,
  groupPendingRequestsByDate,
  indexPendingRequestsByDate,
  isPremierLockActive,
  isValidMedicalLicense,
  normalizeFixedRules,
} from './scheduleEngine';

describe('scheduleEngine', () => {
  it('calculates weekday occurrence 1..5 accurately', () => {
    expect(getWeekdayOccurrence(1)).toBe(1);
    expect(getWeekdayOccurrence(7)).toBe(1);
    expect(getWeekdayOccurrence(8)).toBe(2);
    expect(getWeekdayOccurrence(14)).toBe(2);
    expect(getWeekdayOccurrence(15)).toBe(3);
    expect(getWeekdayOccurrence(21)).toBe(3);
    expect(getWeekdayOccurrence(22)).toBe(4);
    expect(getWeekdayOccurrence(28)).toBe(4);
    expect(getWeekdayOccurrence(29)).toBe(5);
    expect(getWeekdayOccurrence(31)).toBe(5);
  });

  it('assigns fixed doctors matching ThamC.Update.DEC.26 matrix', () => {
    // December 2026:
    // Dec 1 = Tue (1st Tue, <=15) -> กัญจน์
    expect(getFixedDoctorForDate(new Date(2026, 11, 1), DEFAULT_FIXED_RULES)).toBe('กัญจน์');
    // Dec 2 = Wed (1st Wed) -> อัศนี
    expect(getFixedDoctorForDate(new Date(2026, 11, 2), DEFAULT_FIXED_RULES)).toBe('อัศนี');
    // Dec 3 = Thu (1st Thu) -> วิทวัส
    expect(getFixedDoctorForDate(new Date(2026, 11, 3), DEFAULT_FIXED_RULES)).toBe('วิทวัส');
    // Dec 6 = Sun (1st Sun) -> อัศนี
    expect(getFixedDoctorForDate(new Date(2026, 11, 6), DEFAULT_FIXED_RULES)).toBe('อัศนี');
    // Dec 7 = Mon (1st Mon) -> ณฐอร
    expect(getFixedDoctorForDate(new Date(2026, 11, 7), DEFAULT_FIXED_RULES)).toBe('ณฐอร');
    // Dec 9 = Wed (2nd Wed) -> สรวิศ
    expect(getFixedDoctorForDate(new Date(2026, 11, 9), DEFAULT_FIXED_RULES)).toBe('สรวิศ');
    // Dec 10 = Thu (2nd Thu) -> กัญจน์
    expect(getFixedDoctorForDate(new Date(2026, 11, 10), DEFAULT_FIXED_RULES)).toBe('กัญจน์');
    // Dec 12 = Sat (2nd Sat) -> ธัญญ์รวี
    expect(getFixedDoctorForDate(new Date(2026, 11, 12), DEFAULT_FIXED_RULES)).toBe('ธัญญ์รวี');
    // Dec 30 = Wed (5th Wed) -> อัศนี
    expect(getFixedDoctorForDate(new Date(2026, 11, 30), DEFAULT_FIXED_RULES)).toBe('อัศนี');

    // November 2026: Nov 30 = 5th Monday -> อัศนี
    expect(getFixedDoctorForDate(new Date(2026, 10, 30), DEFAULT_FIXED_RULES)).toBe('อัศนี');
  });

  it('applies Tuesday <= 15 rule (กัญจน์) and > 15 (ศุภวิทย์)', () => {
    // Dec 15, 2026 is a Tuesday (3rd Tuesday, day 15 <= 15) -> กัญจน์
    expect(getFixedDoctorForDate(new Date(2026, 11, 15), DEFAULT_FIXED_RULES)).toBe('กัญจน์');
    // Sept 15, 2026 is a Tuesday (3rd Tuesday, day 15 <= 15) -> กัญจน์
    expect(getFixedDoctorForDate(new Date(2026, 8, 15), DEFAULT_FIXED_RULES)).toBe('กัญจน์');
    // Dec 22, 2026 is a Tuesday (day 22 > 15) -> ศุภวิทย์
    expect(getFixedDoctorForDate(new Date(2026, 11, 22), DEFAULT_FIXED_RULES)).toBe('ศุภวิทย์');
    // Dec 29, 2026 is a Tuesday (day 29 > 15) -> ศุภวิทย์
    expect(getFixedDoctorForDate(new Date(2026, 11, 29), DEFAULT_FIXED_RULES)).toBe('ศุภวิทย์');
  });

  it('builds full month rows and applies overrides + part-time counts', () => {
    const rows = buildMonthRows(2026, 11, DEFAULT_FIXED_RULES, {
      '2026-12-05': {
        doctor: 'พิชญุตม์พงศ์',
        updatedBy: 'กีรติ',
        medicalLicense: '54321',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
      '2026-12-19': {
        doctor: 'เสฏฐวุฒิ',
        updatedBy: 'กีรติ',
        medicalLicense: '54321',
        updatedAt: '2026-12-01T10:05:00.000Z',
      },
    });

    expect(rows).toHaveLength(31);
    const dec5 = rows.find((r) => r.dateKey === '2026-12-05')!;
    expect(dec5.fixedDoctor).toBe('กีรติ');
    expect(dec5.currentDoctor).toBe('พิชญุตม์พงศ์');
    expect(dec5.isModified).toBe(true);
    expect(dec5.isWeekend).toBe(true);

    const counts = computeDoctorCounts(rows, DEFAULT_FIXED_RULES);
    const total = counts.reduce((sum, item) => sum + item.count, 0);
    expect(total).toBe(31);

    const pt1 = counts.find((c) => c.doctor === 'พิชญุตม์พงศ์');
    const pt2 = counts.find((c) => c.doctor === 'เสฏฐวุฒิ');
    expect(pt1).toEqual({ doctor: 'พิชญุตม์พงศ์', count: 1, isPartTime: true });
    expect(pt2).toEqual({ doctor: 'เสฏฐวุฒิ', count: 1, isPartTime: true });
  });

  it('validates 5-digit medical license strictly', () => {
    expect(isValidMedicalLicense('12345')).toBe(true);
    expect(isValidMedicalLicense('00123')).toBe(true);
    expect(isValidMedicalLicense('1234')).toBe(false);
    expect(isValidMedicalLicense('123456')).toBe(false);
    expect(isValidMedicalLicense('ว.12345')).toBe(false);
    expect(isValidMedicalLicense('12a45')).toBe(false);
    expect(isValidMedicalLicense('')).toBe(false);
  });

  it('defaults target month to Jan 2027 minimum, then next month from day 15 onward', () => {
    expect(getDefaultTargetMonth(new Date(2026, 11, 12))).toEqual({
      year: 2027,
      monthIndex0: 0,
    });
    expect(getDefaultTargetMonth(new Date(2027, 0, 10))).toEqual({
      year: 2027,
      monthIndex0: 0,
    });
    expect(getDefaultTargetMonth(new Date(2027, 0, 25))).toEqual({
      year: 2027,
      monthIndex0: 1,
    });
  });

  it('classifies weekday, weekend, and public holidays from day.xlsx', () => {
    const decRows = buildMonthRows(2026, 11, DEFAULT_FIXED_RULES, {});
    const dec1 = decRows.find((r) => r.dateKey === '2026-12-01')!;
    const dec5 = decRows.find((r) => r.dateKey === '2026-12-05')!;
    const dec7 = decRows.find((r) => r.dateKey === '2026-12-07')!;
    const dec10 = decRows.find((r) => r.dateKey === '2026-12-10')!;
    const dec16 = decRows.find((r) => r.dateKey === '2026-12-16')!;
    const dec31 = decRows.find((r) => r.dateKey === '2026-12-31')!;

    expect(dec1.dayType).toBe('weekday');
    expect(dec5.dayType).toBe('weekend');
    expect(dec7.dayType).toBe('holiday');
    expect(dec7.holidayName).toBe("Substitution for Father's Day");
    expect(dec10.holidayName).toBe('Constitution Day');
    expect(dec16.holidayName).toBe("Ex-Queen's Funeral");
    expect(dec31.holidayName).toBe("New Year's Eve");

    const aprRows = buildMonthRows(2027, 3, DEFAULT_FIXED_RULES, {});
    const songkran = aprRows.filter((r) => r.holidayName === 'Songkran Festival');
    expect(songkran.map((r) => r.dateKey)).toEqual([
      '2027-04-13',
      '2027-04-14',
      '2027-04-15',
    ]);
  });

  it('extracts 5 digits cleanly when pasting prefixed license strings', () => {
    expect(extractMedicalLicenseDigits('ว.54321')).toBe('54321');
    expect(extractMedicalLicenseDigits('ว. 00123 (อายุรกรรม)')).toBe('00123');
    expect(extractMedicalLicenseDigits('123456789')).toBe('12345');
  });

  it('normalizes fixed rules by trimming whitespace, syncing Tuesday rule, and rejecting blanks', () => {
    const dirtyMatrix = JSON.parse(JSON.stringify(DEFAULT_FIXED_RULES.matrix));
    dirtyMatrix[1].Sun = '  อัศนี  ';
    dirtyMatrix[2].Tue = 'ชื่อเก่าที่ควรถูกซิงก์';
    dirtyMatrix[5].Tue = 'ชื่อเก่าอีกอัน';

    const okRes = normalizeFixedRules(
      dirtyMatrix,
      ['  พิชญุตม์พงศ์  ', 'อัศนี', 'พิชญุตม์พงศ์', ''],
      true
    );
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.rules.matrix[1].Sun).toBe('อัศนี');
      expect(okRes.rules.matrix[2].Tue).toBe('กัญจน์');
      expect(okRes.rules.matrix[5].Tue).toBe('ศุภวิทย์');
      expect(okRes.rules.regularDoctors).not.toContain('ชื่อเก่าที่ควรถูกซิงก์');
      expect(okRes.rules.partTimeDoctors).toEqual(['พิชญุตม์พงศ์']);
    }

    const blankMatrix = JSON.parse(JSON.stringify(DEFAULT_FIXED_RULES.matrix));
    blankMatrix[3].Wed = '   ';
    const failRes = normalizeFixedRules(blankMatrix, [], true);
    expect(failRes.ok).toBe(false);
  });

  it('keeps initial Jan–May 2027 upfront pills and advances dynamically afterward', () => {
    expect(getUpfrontMonths(new Date(2026, 11, 12))).toHaveLength(5);
    expect(getUpfrontMonths(new Date(2026, 11, 12))[0]).toEqual({
      year: 2027,
      monthIndex0: 0,
    });
    expect(getUpfrontMonths(new Date(2027, 5, 1))).toEqual([
      { year: 2027, monthIndex0: 5 },
      { year: 2027, monthIndex0: 6 },
      { year: 2027, monthIndex0: 7 },
      { year: 2027, monthIndex0: 8 },
      { year: 2027, monthIndex0: 9 },
    ]);
  });

  it('groups same-date pending requests together and sorts dates 1–31 chronologically', () => {
    const groups = groupPendingRequestsByDate([
      {
        id: 'req-later',
        monthKey: '2027-01',
        dateKey: '2027-01-06',
        weekday: 'Wed',
        fixedDoctor: 'อัศนี',
        previousDoctor: 'อัศนี',
        requestedDoctor: 'ณฐอร',
        editorName: 'ณฐอร',
        medicalLicense: '54321',
        status: 'pending',
        createdAt: '2026-12-12T15:44:00.000Z',
      },
      {
        id: 'req-day10',
        monthKey: '2027-01',
        dateKey: '2027-01-10',
        weekday: 'Sun',
        fixedDoctor: 'อัศนี',
        previousDoctor: 'อัศนี',
        requestedDoctor: 'ณฐอร',
        editorName: 'ณฐอร',
        medicalLicense: '54321',
        status: 'pending',
        createdAt: '2026-12-12T15:43:30.000Z',
      },
      {
        id: 'req-earlier',
        monthKey: '2027-01',
        dateKey: '2027-01-06',
        weekday: 'Wed',
        fixedDoctor: 'อัศนี',
        previousDoctor: 'อัศนี',
        requestedDoctor: 'สรวิศ',
        editorName: 'สรวิศ',
        medicalLicense: '12345',
        status: 'pending',
        createdAt: '2026-12-12T15:43:00.000Z',
      },
      {
        id: 'req-day2',
        monthKey: '2027-01',
        dateKey: '2027-01-02',
        weekday: 'Sat',
        fixedDoctor: 'กีรติ',
        previousDoctor: 'กีรติ',
        requestedDoctor: 'พิชญุตม์พงศ์',
        editorName: 'กีรติ',
        medicalLicense: '11111',
        status: 'pending',
        createdAt: '2026-12-12T15:45:00.000Z',
      },
    ]);

    expect(groups.map((g) => g.dateKey)).toEqual([
      '2027-01-02',
      '2027-01-06',
      '2027-01-10',
    ]);
    expect(groups[1].requests.map((r) => r.id)).toEqual([
      'req-earlier',
      'req-later',
    ]);
  });

  it('normalizes same-month and cross-month swap pairs with earlier date first and rejects invalid pairs', () => {
    const janRows = buildMonthRows(2027, 0, DEFAULT_FIXED_RULES, {});
    const febRows = buildMonthRows(2027, 1, DEFAULT_FIXED_RULES, {});
    const jan1 = janRows[0]; // Fri: โชติวัฒน์
    const jan16 = janRows[15]; // Sat: กีรติ
    const feb2 = febRows[1]; // Tue: กัญจน์

    // Passing later date first still puts earlier date as firstLeg
    const sameMonth = buildNormalizedSwapPair(jan16, jan1);
    expect(sameMonth.ok).toBe(true);
    if (sameMonth.ok) {
      expect(sameMonth.firstLeg.dateKey).toBe('2027-01-01');
      expect(sameMonth.firstLeg.requestedDoctor).toBe(jan16.currentDoctor);
      expect(sameMonth.secondLeg.dateKey).toBe('2027-01-16');
      expect(sameMonth.secondLeg.requestedDoctor).toBe(jan1.currentDoctor);
    }

    // Cross-month swap
    const crossMonth = buildNormalizedSwapPair(feb2, jan16);
    expect(crossMonth.ok).toBe(true);
    if (crossMonth.ok) {
      expect(crossMonth.firstLeg.monthKey).toBe('2027-01');
      expect(crossMonth.secondLeg.monthKey).toBe('2027-02');
    }

    // Same date rejected
    expect(buildNormalizedSwapPair(jan1, jan1).ok).toBe(false);

    // Same doctor rejected (Jan 3 Sun = อัศนี, Jan 10 Sun = อัศนี)
    const jan3 = janRows[2];
    const jan10 = janRows[9];
    expect(buildNormalizedSwapPair(jan3, jan10).ok).toBe(false);
  });

  it('indexes pending swap requests onto both involved dates', () => {
    const indexed = indexPendingRequestsByDate([
      {
        id: 'swap-1',
        requestType: 'swap',
        monthKey: '2027-01',
        dateKey: '2027-01-01',
        weekday: 'Fri',
        fixedDoctor: 'โชติวัฒน์',
        previousDoctor: 'โชติวัฒน์',
        requestedDoctor: 'กีรติ',
        swapTarget: {
          monthKey: '2027-01',
          dateKey: '2027-01-16',
          weekday: 'Sat',
          fixedDoctor: 'กีรติ',
          previousDoctor: 'กีรติ',
          requestedDoctor: 'โชติวัฒน์',
        },
        editorName: 'โชติวัฒน์',
        medicalLicense: '12345',
        status: 'pending',
        createdAt: '2026-12-12T16:00:00.000Z',
      },
      {
        id: 'rep-16',
        requestType: 'replace',
        monthKey: '2027-01',
        dateKey: '2027-01-16',
        weekday: 'Sat',
        fixedDoctor: 'กีรติ',
        previousDoctor: 'กีรติ',
        requestedDoctor: 'พิชญุตม์พงศ์',
        editorName: 'กีรติ',
        medicalLicense: '54321',
        status: 'pending',
        createdAt: '2026-12-12T16:05:00.000Z',
      },
    ]);

    expect(indexed['2027-01-01']?.map((r) => r.id)).toEqual(['swap-1']);
    expect(indexed['2027-01-16']?.map((r) => r.id)).toEqual(['swap-1', 'rep-16']);
  });

  it('detects drifted swap legs across months and collects all pending month keys', () => {
    const crossMonthSwap = {
      id: 'swap-cross',
      requestType: 'swap' as const,
      monthKey: '2027-01',
      dateKey: '2027-01-30',
      weekday: 'Sat' as const,
      fixedDoctor: 'กีรติ',
      previousDoctor: 'กีรติ',
      requestedDoctor: 'กัญจน์',
      swapTarget: {
        monthKey: '2027-02',
        dateKey: '2027-02-02',
        weekday: 'Tue' as const,
        fixedDoctor: 'กัญจน์',
        previousDoctor: 'กัญจน์',
        requestedDoctor: 'กีรติ',
      },
      editorName: 'กีรติ',
      medicalLicense: '12345',
      status: 'pending' as const,
      createdAt: '2026-12-12T16:00:00.000Z',
    };

    const approvedOld = {
      ...crossMonthSwap,
      id: 'approved-mar',
      monthKey: '2027-03',
      dateKey: '2027-03-01',
      status: 'approved' as const,
      swapTarget: undefined,
      requestType: 'replace' as const,
    };

    expect(getPendingMonthKeys([crossMonthSwap, approvedOld])).toEqual([
      '2027-01',
      '2027-02',
    ]);

    // No drift when live doctors match both legs
    expect(
      findDriftedRequestLegs(crossMonthSwap, {
        '2027-01-30': 'กีรติ',
        '2027-02-02': 'กัญจน์',
      })
    ).toEqual([]);

    // Detects drift on the Feb target leg even when viewing Jan
    expect(
      findDriftedRequestLegs(crossMonthSwap, {
        '2027-01-30': 'กีรติ',
        '2027-02-02': 'ศุภวิทย์',
      })
    ).toEqual([
      {
        dateKey: '2027-02-02',
        expectedDoctor: 'กัญจน์',
        liveDoctor: 'ศุภวิทย์',
      },
    ]);
  });

  it('finds conflicting pending requests across both primary and swap target dates', () => {
    const existing = [
      {
        id: 'pending-swap',
        requestType: 'swap' as const,
        monthKey: '2027-01',
        dateKey: '2027-01-06',
        weekday: 'Wed' as const,
        fixedDoctor: 'อัศนี',
        previousDoctor: 'อัศนี',
        requestedDoctor: 'สรวิศ',
        swapTarget: {
          monthKey: '2027-01',
          dateKey: '2027-01-13',
          weekday: 'Wed' as const,
          fixedDoctor: 'สรวิศ',
          previousDoctor: 'สรวิศ',
          requestedDoctor: 'อัศนี',
        },
        editorName: 'อัศนี',
        medicalLicense: '12345',
        status: 'pending' as const,
        createdAt: '2026-12-13T03:00:00.000Z',
      },
      {
        id: 'approved-old',
        requestType: 'replace' as const,
        monthKey: '2027-01',
        dateKey: '2027-01-20',
        weekday: 'Wed' as const,
        fixedDoctor: 'อัศนี',
        previousDoctor: 'อัศนี',
        requestedDoctor: 'กัญจน์',
        editorName: 'อัศนี',
        medicalLicense: '12345',
        status: 'approved' as const,
        createdAt: '2026-12-13T02:00:00.000Z',
      },
    ];

    expect(findConflictingPendingRequest(existing, ['2027-01-06'])?.id).toBe('pending-swap');
    expect(findConflictingPendingRequest(existing, ['2027-01-12', '2027-01-13'])?.id).toBe(
      'pending-swap'
    );
    expect(findConflictingPendingRequest(existing, ['2027-01-20'])).toBeNull();
    expect(findConflictingPendingRequest(existing, ['2027-01-12'])).toBeNull();
  });

  it('evaluates Premier lock active state and 30-min auto-unlock countdown', () => {
    const baseMs = 1_800_000_000_000;
    const lock = { enabled: true, expiresAtMs: baseMs + 30 * 60_000 };

    expect(isPremierLockActive(null, baseMs)).toBe(false);
    expect(isPremierLockActive({ enabled: false, expiresAtMs: baseMs + 60_000 }, baseMs)).toBe(false);
    expect(isPremierLockActive(lock, baseMs)).toBe(true);
    expect(getPremierRemainingMinutes(lock, baseMs)).toBe(30);

    // 10 seconds before expiry -> still active, rounds up to 1 minute remaining
    expect(isPremierLockActive(lock, lock.expiresAtMs - 10_000)).toBe(true);
    expect(getPremierRemainingMinutes(lock, lock.expiresAtMs - 10_000)).toBe(1);

    // At exact expiry and after -> automatically unlocked
    expect(isPremierLockActive(lock, lock.expiresAtMs)).toBe(false);
    expect(getPremierRemainingMinutes(lock, lock.expiresAtMs)).toBe(0);
    expect(isPremierLockActive(lock, lock.expiresAtMs + 1)).toBe(false);
  });
});
