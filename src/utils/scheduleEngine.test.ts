import { describe, expect, it } from 'vitest';
import { DEFAULT_FIXED_RULES } from '../data/defaultRules';
import {
  buildMonthRows,
  computeDoctorCounts,
  getDefaultTargetMonth,
  getFixedDoctorForDate,
  getWeekdayOccurrence,
  isValidMedicalLicense,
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
});
