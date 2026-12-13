import {
  MIN_MONTH_INDEX0,
  MIN_YEAR,
  PUBLIC_HOLIDAYS,
  THAI_MONTH_NAMES,
  THAI_MONTH_SHORT,
  EN_MONTH_NAMES,
  UPFRONT_MONTHS,
  WEEKDAY_FULL_EN,
  WEEKDAY_KEYS,
  WEEKDAY_THAI,
} from '../data/defaultRules';
import type {
  DayType,
  DoctorShiftCount,
  FixedRulesConfig,
  FixedScheduleMatrix,
  PremierLockState,
  ScheduleDayRow,
  ShiftChangeRequest,
  ShiftOverride,
  SwapLegTarget,
  WeekdayKey,
} from '../types/schedule';

export const PREMIER_INACTIVITY_MS = 30 * 60 * 1000;

export function isPremierLockActive(
  lock: PremierLockState | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!lock || !lock.enabled) return false;
  if (typeof lock.expiresAtMs === 'number' && lock.expiresAtMs <= nowMs) {
    return false;
  }
  return true;
}

export function getPremierRemainingMinutes(
  lock: PremierLockState | null | undefined,
  nowMs: number = Date.now()
): number {
  if (!isPremierLockActive(lock, nowMs)) return 0;
  if (typeof lock?.expiresAtMs !== 'number') return 0;
  return Math.max(1, Math.ceil((lock.expiresAtMs - nowMs) / 60_000));
}

export const LICENSE_REGEX = /^\d{5}$/;

export function extractMedicalLicenseDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 5);
}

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

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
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
 * Returns 5 quick-jump months: Jan–May 2027 during the initial rollout window,
 * then dynamically tracks the current target month + next 4 months afterwards.
 */
export function getUpfrontMonths(
  now: Date = new Date()
): { year: number; monthIndex0: number }[] {
  const target = getDefaultTargetMonth(now);
  const lastInitial = UPFRONT_MONTHS[UPFRONT_MONTHS.length - 1];
  const withinInitialWindow =
    target.year < lastInitial.year ||
    (target.year === lastInitial.year && target.monthIndex0 <= lastInitial.monthIndex0);

  if (withinInitialWindow) {
    return UPFRONT_MONTHS;
  }

  return Array.from({ length: 5 }, (_, idx) =>
    shiftMonth(target.year, target.monthIndex0, idx)
  );
}

const MATRIX_WEEKS: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

export type NormalizeFixedRulesResult =
  | { ok: true; rules: FixedRulesConfig }
  | { ok: false; error: string };

/**
 * Trims all matrix cells, validates none are blank, syncs Tuesday cells when
 * tuesdaySplitDay15 is enabled, and derives a clean regular/part-time roster.
 */
export function normalizeFixedRules(
  matrix: FixedScheduleMatrix,
  partTimeDoctors: string[],
  tuesdaySplitDay15: boolean
): NormalizeFixedRulesResult {
  const cleanedMatrix = {} as FixedScheduleMatrix;

  for (const w of MATRIX_WEEKS) {
    const row = {} as Record<WeekdayKey, string>;
    for (const d of WEEKDAY_KEYS) {
      row[d] = (matrix[w]?.[d] ?? '').trim();
    }
    cleanedMatrix[w] = row;
  }

  if (tuesdaySplitDay15) {
    const firstHalfTue = cleanedMatrix[1].Tue;
    const secondHalfTue = cleanedMatrix[3].Tue;
    cleanedMatrix[2].Tue = firstHalfTue;
    cleanedMatrix[4].Tue = secondHalfTue;
    cleanedMatrix[5].Tue = secondHalfTue;
  }

  const regularSet = new Set<string>();
  for (const w of MATRIX_WEEKS) {
    for (const d of WEEKDAY_KEYS) {
      const value = cleanedMatrix[w][d];
      if (!value) {
        return {
          ok: false,
          error: `กรุณากรอกชื่อแพทย์ในตาราง Fix ให้ครบทุกช่อง (พบช่องว่างที่สัปดาห์ ${w} วัน ${d})`,
        };
      }
      regularSet.add(value);
    }
  }

  const cleanedPartTime: string[] = [];
  const seenPartTime = new Set<string>();
  for (const rawName of partTimeDoctors) {
    const cleaned = rawName.trim();
    if (!cleaned || regularSet.has(cleaned) || seenPartTime.has(cleaned)) continue;
    seenPartTime.add(cleaned);
    cleanedPartTime.push(cleaned);
  }

  return {
    ok: true,
    rules: {
      matrix: cleanedMatrix,
      regularDoctors: Array.from(regularSet),
      partTimeDoctors: cleanedPartTime,
      tuesdaySplitDay15,
    },
  };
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

export function formatThaiDateShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const shortYear = String(y + 543).slice(-2);
  return `${d} ${THAI_MONTH_SHORT[m - 1]} ${shortYear}`;
}

export type NormalizedSwapPairResult =
  | { ok: true; firstLeg: SwapLegTarget; secondLeg: SwapLegTarget }
  | { ok: false; error: string };

/**
 * Normalizes a 2-date shift swap so the chronologically earlier date is always
 * firstLeg and the later date is secondLeg, ensuring consistent 1–31 ordering.
 */
export function buildNormalizedSwapPair(
  rowA: ScheduleDayRow,
  rowB: ScheduleDayRow
): NormalizedSwapPairResult {
  if (rowA.dateKey === rowB.dateKey) {
    return { ok: false, error: 'ไม่สามารถแลกเวรวันเดียวกันได้ กรุณาเลือกวันอื่น' };
  }
  const docA = rowA.currentDoctor.trim();
  const docB = rowB.currentDoctor.trim();
  if (!docA || !docB || docA === docB) {
    return {
      ok: false,
      error: 'ทั้งสองวันเป็นแพทย์คนเดียวกันอยู่แล้ว กรุณาเลือกวันของแพทย์ท่านอื่น',
    };
  }

  const [earlier, later] =
    rowA.dateKey < rowB.dateKey ? [rowA, rowB] : [rowB, rowA];

  const firstLeg: SwapLegTarget = {
    monthKey: earlier.dateKey.slice(0, 7),
    dateKey: earlier.dateKey,
    weekday: earlier.weekdayKey,
    fixedDoctor: earlier.fixedDoctor,
    previousDoctor: earlier.currentDoctor,
    requestedDoctor: later.currentDoctor,
  };

  const secondLeg: SwapLegTarget = {
    monthKey: later.dateKey.slice(0, 7),
    dateKey: later.dateKey,
    weekday: later.weekdayKey,
    fixedDoctor: later.fixedDoctor,
    previousDoctor: later.currentDoctor,
    requestedDoctor: earlier.currentDoctor,
  };

  return { ok: true, firstLeg, secondLeg };
}

/**
 * Indexes pending requests by every date they touch (both primary dateKey and
 * swapTarget.dateKey for swap requests) so schedule badges and conflict checks
 * stay accurate across both dates.
 */
export function indexPendingRequestsByDate(
  requests: ShiftChangeRequest[]
): Record<string, ShiftChangeRequest[]> {
  const map: Record<string, ShiftChangeRequest[]> = {};
  for (const req of requests) {
    if (req.status !== 'pending') continue;
    if (!map[req.dateKey]) map[req.dateKey] = [];
    map[req.dateKey].push(req);

    if (req.requestType === 'swap' && req.swapTarget && req.swapTarget.dateKey !== req.dateKey) {
      const targetKey = req.swapTarget.dateKey;
      if (!map[targetKey]) map[targetKey] = [];
      map[targetKey].push(req);
    }
  }
  return map;
}

/**
 * Returns the first pending request touching any of `dateKeys`, or null if none.
 * Used to prevent submitting new requests on dates already waiting for Master review.
 */
export function findConflictingPendingRequest(
  requests: ShiftChangeRequest[],
  dateKeys: string[]
): ShiftChangeRequest | null {
  const targetSet = new Set(dateKeys);
  for (const req of requests) {
    if (req.status !== 'pending') continue;
    if (targetSet.has(req.dateKey)) return req;
    if (req.requestType === 'swap' && req.swapTarget && targetSet.has(req.swapTarget.dateKey)) {
      return req;
    }
  }
  return null;
}

export interface DateRequestGroup {
  dateKey: string;
  monthKey: string;
  weekday: WeekdayKey;
  requests: ShiftChangeRequest[];
}

/**
 * Groups pending shift requests by calendar date ascending (1–31 per month),
 * keeping multiple requests for the same date together ordered oldest-first
 * so the Master can see who requested first at a glance.
 */
export function groupPendingRequestsByDate(
  requests: ShiftChangeRequest[]
): DateRequestGroup[] {
  const byDate = new Map<string, ShiftChangeRequest[]>();
  for (const req of requests) {
    const list = byDate.get(req.dateKey);
    if (list) {
      list.push(req);
    } else {
      byDate.set(req.dateKey, [req]);
    }
  }

  return Array.from(byDate.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([dateKey, items]) => {
      const sortedItems = [...items].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt)
      );
      return {
        dateKey,
        monthKey: sortedItems[0].monthKey,
        weekday: sortedItems[0].weekday,
        requests: sortedItems,
      };
    });
}

export interface DriftedLegDetail {
  dateKey: string;
  expectedDoctor: string;
  liveDoctor: string;
}

/**
 * Checks every leg of a shift request (single-day replace or 2-day swap)
 * against the latest live schedule doctors and returns any legs that drifted.
 */
export function findDriftedRequestLegs(
  req: Pick<
    ShiftChangeRequest,
    'requestType' | 'dateKey' | 'previousDoctor' | 'swapTarget'
  >,
  liveDoctorByDate: Record<string, string>
): DriftedLegDetail[] {
  const drifted: DriftedLegDetail[] = [];

  const liveFirst = liveDoctorByDate[req.dateKey];
  if (liveFirst && liveFirst !== req.previousDoctor) {
    drifted.push({
      dateKey: req.dateKey,
      expectedDoctor: req.previousDoctor,
      liveDoctor: liveFirst,
    });
  }

  if (req.requestType === 'swap' && req.swapTarget) {
    const liveSecond = liveDoctorByDate[req.swapTarget.dateKey];
    if (liveSecond && liveSecond !== req.swapTarget.previousDoctor) {
      drifted.push({
        dateKey: req.swapTarget.dateKey,
        expectedDoctor: req.swapTarget.previousDoctor,
        liveDoctor: liveSecond,
      });
    }
  }

  return drifted;
}

/**
 * Collects all unique YYYY-MM month keys referenced by pending requests
 * (including cross-month swap targets) so live schedule drift checks cover every leg.
 */
export function getPendingMonthKeys(requests: ShiftChangeRequest[]): string[] {
  const set = new Set<string>();
  for (const req of requests) {
    if (req.status !== 'pending') continue;
    set.add(req.monthKey);
    if (req.requestType === 'swap' && req.swapTarget) {
      set.add(req.swapTarget.monthKey);
    }
  }
  return Array.from(set).sort();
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
