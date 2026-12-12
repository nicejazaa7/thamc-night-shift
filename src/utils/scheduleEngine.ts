import {
  MIN_MONTH_INDEX0,
  MIN_YEAR,
  PUBLIC_HOLIDAYS,
  THAI_MONTH_NAMES,
  EN_MONTH_NAMES,
  WEEKDAY_FULL_EN,
  WEEKDAY_KEYS,
  WEEKDAY_THAI,
} from '../data/defaultRules';
import type {
  DayType,
  DoctorShiftCount,
  FixedRulesConfig,
  ScheduleDayRow,
  ShiftOverride,
  WeekdayKey,
} from '../types/schedule';

export const LICENSE_REGEX = /^\d{5}$/;

export function isValidMedicalLicense(value: string): boolean {
  return LICENSE_REGEX.test(value.trim());
}

export function formatMonthKey(year: number, monthIndex0: number): string {
  const mm = String(monthIndex0 + 1).padStart(2, '0');
  return `${year}-${mm}`;
}

export function parseMonthKey(monthKey: string): { year: number; monthIndex0: number } {
  const [yStr, mStr] = monthKey.split('-');
  return {
    year: Number(yStr),
    monthIndex0: Number(mStr) - 1,
  };
}

export function formatDateKey(year: number, monthIndex0: number, day: number): string {
  const mm = String(monthIndex0 + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function shiftMonth(
  year: number,
  monthIndex0: number,
  delta: number
): { year: number; monthIndex0: number } {
  const d = new Date(year, monthIndex0 + delta, 1);
  return { year: d.getFullYear(), monthIndex0: d.getMonth() };
}

export function isBeforeMinMonth(year: number, monthIndex0: number): boolean {
  return year < MIN_YEAR || (year === MIN_YEAR && monthIndex0 < MIN_MONTH_INDEX0);
}

/**
 * Defaults to Jan 2027 (ม.ค. 70) as the earliest active month; once inside 2027+,
 * automatically switches to next month starting on day 15 for secretary submission.
 */
export function getDefaultTargetMonth(now: Date = new Date()): {
  year: number;
  monthIndex0: number;
} {
  const candidate =
    now.getDate() >= 15
      ? shiftMonth(now.getFullYear(), now.getMonth(), 1)
      : { year: now.getFullYear(), monthIndex0: now.getMonth() };

  if (isBeforeMinMonth(candidate.year, candidate.monthIndex0)) {
    return { year: MIN_YEAR, monthIndex0: MIN_MONTH_INDEX0 };
  }
  return candidate;
}

/**
 * Occurrence of the weekday within the month (1..5):
 * Days 1–7 -> 1, Days 8–14 -> 2, Days 15–21 -> 3, Days 22–28 -> 4, Days 29–31 -> 5.
 */
export function getWeekdayOccurrence(dayOfMonth: number): 1 | 2 | 3 | 4 | 5 {
  return (Math.floor((dayOfMonth - 1) / 7) + 1) as 1 | 2 | 3 | 4 | 5;
}

export function getWeekdayKey(date: Date): WeekdayKey {
  return WEEKDAY_KEYS[date.getDay()];
}

export function getFixedDoctorForDate(
  date: Date,
  rules: FixedRulesConfig
): string {
  const dayOfMonth = date.getDate();
  const weekday = getWeekdayKey(date);
  const occurrence = getWeekdayOccurrence(dayOfMonth);

  // Rule from D10: On Tuesdays, กัญจน์ covers day <= 15 and ศุภวิทย์ (มาร์ค) covers day > 15.
  if (rules.tuesdaySplitDay15 && weekday === 'Tue') {
    return dayOfMonth <= 15 ? rules.matrix[1].Tue : rules.matrix[3].Tue;
  }

  return rules.matrix[occurrence][weekday];
}

export function buildMonthRows(
  year: number,
  monthIndex0: number,
  rules: FixedRulesConfig,
  overrides: Record<string, ShiftOverride> = {}
): ScheduleDayRow[] {
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const rows: ScheduleDayRow[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, monthIndex0, day);
    const dateKey = formatDateKey(year, monthIndex0, day);
    const weekdayKey = getWeekdayKey(date);
    const occurrence = getWeekdayOccurrence(day);
    const fixedDoctor = getFixedDoctorForDate(date, rules);
    const override = overrides[dateKey];
    const currentDoctor = override?.doctor?.trim() || fixedDoctor;
    const isModified = Boolean(override && currentDoctor !== fixedDoctor);
    const isWeekend = weekdayKey === 'Sat' || weekdayKey === 'Sun';
    const holidayName = PUBLIC_HOLIDAYS[dateKey];
    const isHoliday = Boolean(holidayName);
    const dayType: DayType = isHoliday ? 'holiday' : isWeekend ? 'weekend' : 'weekday';

    rows.push({
      dateKey,
      date,
      dayOfMonth: day,
      weekdayKey,
      weekdayFull: WEEKDAY_FULL_EN[weekdayKey],
      weekdayThai: WEEKDAY_THAI[weekdayKey],
      occurrence,
      fixedDoctor,
      currentDoctor,
      isModified,
      isWeekend,
      isHoliday,
      dayType,
      holidayName,
      override,
    });
  }

  return rows;
}

export function computeDoctorCounts(
  rows: ScheduleDayRow[],
  rules: FixedRulesConfig
): DoctorShiftCount[] {
  const regularSet = new Set(rules.regularDoctors);
  const counts = new Map<string, number>();

  for (const row of rows) {
    const doc = row.currentDoctor.trim();
    if (!doc) continue;
    counts.set(doc, (counts.get(doc) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([doctor, count]) => ({
      doctor,
      count,
      isPartTime: !regularSet.has(doctor),
    }))
    .sort((a, b) => b.count - a.count || a.doctor.localeCompare(b.doctor, 'th'));
}

export function getAllKnownDoctors(
  rules: FixedRulesConfig,
  rows: ScheduleDayRow[] = []
): { regular: string[]; partTime: string[] } {
  const regularSet = new Set(rules.regularDoctors);
  const partTimeSet = new Set(rules.partTimeDoctors);

  for (const row of rows) {
    const doc = row.currentDoctor.trim();
    if (doc && !regularSet.has(doc)) {
      partTimeSet.add(doc);
    }
  }

  return {
    regular: Array.from(regularSet),
    partTime: Array.from(partTimeSet),
  };
}

export function formatThaiMonthYear(year: number, monthIndex0: number): string {
  const thaiYear = year + 543;
  return `${THAI_MONTH_NAMES[monthIndex0]} ${thaiYear}`;
}

export function formatEnMonthYear(year: number, monthIndex0: number): string {
  return `${EN_MONTH_NAMES[monthIndex0]} ${year}`;
}

export function formatThaiDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return `${d} ${THAI_MONTH_NAMES[m - 1]} ${y + 543}`;
}

export function formatBangkokTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      timeZone: 'Asia/Bangkok',
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
