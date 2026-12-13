export type WeekdayKey = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';

export type FixedScheduleMatrix = Record<1 | 2 | 3 | 4 | 5, Record<WeekdayKey, string>>;

export interface FixedRulesConfig {
  matrix: FixedScheduleMatrix;
  regularDoctors: string[];
  partTimeDoctors: string[];
  tuesdaySplitDay15: boolean;
  updatedAt?: string;
}

export interface PremierLockState {
  enabled: boolean;
  expiresAtMs?: number; // Epoch ms; automatically unlocks when now >= expiresAtMs
  updatedAt?: string; // ISO timestamp
  updatedBy?: string;
}

export interface ShiftOverride {
  doctor: string;
  updatedBy: string;
  medicalLicense: string;
  note?: string;
  updatedAt: string; // ISO timestamp
}

export interface MonthScheduleDoc {
  monthKey: string; // "YYYY-MM"
  overrides: Record<string, ShiftOverride>; // key: "YYYY-MM-DD"
}

export interface ChangeLogEntry {
  id: string;
  monthKey: string; // "YYYY-MM"
  dateKey: string; // "YYYY-MM-DD"
  weekday: WeekdayKey;
  previousDoctor: string;
  newDoctor: string;
  fixedDoctor: string;
  editorName: string;
  medicalLicense: string;
  note?: string;
  approvedBy?: string;
  requestId?: string;
  swapWithDateKey?: string; // "YYYY-MM-DD" when part of a swap
  createdAt: string; // ISO timestamp
}

export type ShiftRequestStatus = 'pending' | 'approved' | 'rejected';
export type ShiftRequestType = 'replace' | 'swap';

export interface SwapLegTarget {
  monthKey: string; // "YYYY-MM"
  dateKey: string; // "YYYY-MM-DD"
  weekday: WeekdayKey;
  fixedDoctor: string;
  previousDoctor: string;
  requestedDoctor: string;
}

export interface ShiftChangeRequest {
  id: string;
  requestType?: ShiftRequestType;
  monthKey: string; // "YYYY-MM"
  dateKey: string; // "YYYY-MM-DD"
  weekday: WeekdayKey;
  fixedDoctor: string;
  previousDoctor: string;
  requestedDoctor: string;
  swapTarget?: SwapLegTarget;
  editorName: string;
  medicalLicense: string;
  note?: string;
  status: ShiftRequestStatus;
  createdAt: string; // ISO timestamp
  reviewedAt?: string; // ISO timestamp
  reviewedBy?: string;
  reviewNote?: string;
}

export interface CreateShiftRequestInput {
  requestType?: ShiftRequestType;
  monthKey: string;
  dateKey: string;
  weekday: WeekdayKey;
  fixedDoctor: string;
  previousDoctor: string;
  requestedDoctor: string;
  swapTarget?: SwapLegTarget;
  editorName: string;
  medicalLicense: string;
  note?: string;
}

export interface SaveDirectSwapInput {
  firstLeg: SwapLegTarget;
  secondLeg: SwapLegTarget;
  editorName: string;
  medicalLicense: string;
  note?: string;
}

export interface MasterProfile {
  uid: string;
  email: string | null;
  name?: string;
  medicalLicense?: string;
  isDemo?: boolean;
}

export type DayType = 'weekday' | 'weekend' | 'holiday';

export interface ScheduleDayRow {
  dateKey: string; // "YYYY-MM-DD"
  date: Date;
  dayOfMonth: number;
  weekdayKey: WeekdayKey;
  weekdayFull: string; // e.g., "Tuesday"
  weekdayThai: string; // e.g., "อังคาร"
  occurrence: 1 | 2 | 3 | 4 | 5;
  fixedDoctor: string;
  currentDoctor: string;
  isModified: boolean;
  isWeekend: boolean;
  isHoliday: boolean;
  dayType: DayType;
  holidayName?: string;
  override?: ShiftOverride;
}

export interface DoctorShiftCount {
  doctor: string;
  count: number;
  isPartTime: boolean;
}

export interface SaveShiftChangeInput {
  monthKey: string;
  dateKey: string;
  weekday: WeekdayKey;
  fixedDoctor: string;
  previousDoctor: string;
  newDoctor: string;
  editorName: string;
  medicalLicense: string;
  note?: string;
}
