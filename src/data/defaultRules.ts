import type { FixedRulesConfig, FixedScheduleMatrix, WeekdayKey } from '../types/schedule';

export const WEEKDAY_KEYS: WeekdayKey[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const WEEKDAY_FULL_EN: Record<WeekdayKey, string> = {
  Sun: 'Sunday',
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
};

export const WEEKDAY_THAI: Record<WeekdayKey, string> = {
  Sun: 'อาทิตย์',
  Mon: 'จันทร์',
  Tue: 'อังคาร',
  Wed: 'พุธ',
  Thu: 'พฤหัสบดี',
  Fri: 'ศุกร์',
  Sat: 'เสาร์',
};

export const WEEKDAY_THAI_SHORT: Record<WeekdayKey, string> = {
  Sun: 'อา.',
  Mon: 'จ.',
  Tue: 'อ.',
  Wed: 'พ.',
  Thu: 'พฤ.',
  Fri: 'ศ.',
  Sat: 'ส.',
};

export const THAI_MONTH_NAMES: string[] = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export const THAI_MONTH_SHORT: string[] = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export const MIN_YEAR = 2027;
export const MIN_MONTH_INDEX0 = 0; // January 2027 (ม.ค. 70)

export const UPFRONT_MONTHS: { year: number; monthIndex0: number }[] = [
  { year: 2027, monthIndex0: 0 }, // Jan 2027 (ม.ค. 70)
  { year: 2027, monthIndex0: 1 }, // Feb 2027 (ก.พ. 70)
  { year: 2027, monthIndex0: 2 }, // Mar 2027 (มี.ค. 70)
  { year: 2027, monthIndex0: 3 }, // Apr 2027 (เม.ย. 70)
  { year: 2027, monthIndex0: 4 }, // May 2027 (พ.ค. 70)
];

/**
 * Thai public holidays extracted from day.xlsx (Jul 2026 – May 2027).
 */
export const PUBLIC_HOLIDAYS: Record<string, string> = {
  '2026-07-28': "King Maha Vajiralongkorn's Birthday",
  '2026-07-29': 'Asarnha Bucha Day',
  '2026-07-30': 'Buddhist Lent Day',
  '2026-08-12': "Queen Sirikit Mother's Day",
  '2026-10-13': 'King Bhumibol Memorial Day',
  '2026-10-23': 'Chulalongkorn Day',
  '2026-12-07': "Substitution for Father's Day",
  '2026-12-10': 'Constitution Day',
  '2026-12-16': "Ex-Queen's Funeral",
  '2026-12-31': "New Year's Eve",
  '2027-01-01': "New Year's Day",
  '2027-02-22': 'Substitution for Makha Bucha Day',
  '2027-04-06': 'Chakri Memorial Day',
  '2027-04-13': 'Songkran Festival',
  '2027-04-14': 'Songkran Festival',
  '2027-04-15': 'Songkran Festival',
  '2027-05-04': 'Coronation Day',
  '2027-05-19': 'Visakha Bucha Day',
  '2027-05-24': 'Royal Ploughing Ceremony Day',
};

export const EN_MONTH_NAMES: string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const DEFAULT_FIXED_MATRIX: FixedScheduleMatrix = {
  1: {
    Sun: 'อัศนี',
    Mon: 'ณฐอร',
    Tue: 'กัญจน์',
    Wed: 'อัศนี',
    Thu: 'วิทวัส',
    Fri: 'โชติวัฒน์',
    Sat: 'กีรติ',
  },
  2: {
    Sun: 'อัศนี',
    Mon: 'ณฐอร',
    Tue: 'กัญจน์',
    Wed: 'สรวิศ',
    Thu: 'กัญจน์',
    Fri: 'วงศธร',
    Sat: 'ธัญญ์รวี',
  },
  3: {
    Sun: 'อัศนี',
    Mon: 'ณฐอร',
    Tue: 'ศุภวิทย์',
    Wed: 'อัศนี',
    Thu: 'วิทวัส',
    Fri: 'โชติวัฒน์',
    Sat: 'กีรติ',
  },
  4: {
    Sun: 'อัศนี',
    Mon: 'ณฐอร',
    Tue: 'ศุภวิทย์',
    Wed: 'สรวิศ',
    Thu: 'วิทวัส',
    Fri: 'วงศธร',
    Sat: 'ธัญญ์รวี',
  },
  5: {
    Sun: 'อัศนี',
    Mon: 'อัศนี',
    Tue: 'ศุภวิทย์',
    Wed: 'อัศนี',
    Thu: 'วิทวัส',
    Fri: 'โชติวัฒน์',
    Sat: 'กีรติ',
  },
};

export const DEFAULT_REGULAR_DOCTORS: string[] = [
  'อัศนี',
  'ณฐอร',
  'กัญจน์',
  'ศุภวิทย์',
  'สรวิศ',
  'วิทวัส',
  'โชติวัฒน์',
  'วงศธร',
  'กีรติ',
  'ธัญญ์รวี',
];

export const DEFAULT_PART_TIME_DOCTORS: string[] = [
  'พิชญุตม์พงศ์',
  'เสฏฐวุฒิ',
];

export const DEFAULT_FIXED_RULES: FixedRulesConfig = {
  matrix: DEFAULT_FIXED_MATRIX,
  regularDoctors: DEFAULT_REGULAR_DOCTORS,
  partTimeDoctors: DEFAULT_PART_TIME_DOCTORS,
  tuesdaySplitDay15: true,
};
