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
