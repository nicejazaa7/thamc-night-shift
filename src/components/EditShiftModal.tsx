import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Lock,
  RotateCcw,
  Send,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { WEEKDAY_THAI_SHORT } from '../data/defaultRules';
import type {
  FixedRulesConfig,
  MasterProfile,
  ScheduleDayRow,
  ShiftChangeRequest,
  ShiftOverride,
  SwapLegTarget,
} from '../types/schedule';
import { storageService } from '../services/storageService';
import {
  buildMonthRows,
  buildNormalizedSwapPair,
  extractMedicalLicenseDigits,
  formatBangkokTimestamp,
  formatMonthKey,
  formatThaiDate,
  formatThaiDateShort,
  formatThaiMonthYear,
  isBeforeMinMonth,
  isValidMedicalLicense,
  parseMonthKey,
  shiftMonth,
} from '../utils/scheduleEngine';

interface EditShiftModalProps {
  row: ScheduleDayRow | null;
  currentYear: number;
  currentMonthIndex0: number;
  currentMonthRows: ScheduleDayRow[];
  rules: FixedRulesConfig;
  isMaster: boolean;
  isPremierLocked: boolean;
  masterProfile: MasterProfile | null;
  allPendingRequestsByDate: Record<string, ShiftChangeRequest[]>;
  regularDoctors: string[];
  partTimeDoctors: string[];
  onClose: () => void;
  onOpenPendingTab: () => void;
  onSaveReplace: (payload: {
    newDoctor: string;
    editorName: string;
    medicalLicense: string;
    note?: string;
  }) => Promise<void>;
  onSaveSwap: (payload: {
    firstLeg: SwapLegTarget;
    secondLeg: SwapLegTarget;
    editorName: string;
    medicalLicense: string;
    note?: string;
  }) => Promise<void>;
}

interface DoctorChipPickerProps {
  value: string;
  onSelect: (name: string) => void;
  regularDoctors: string[];
  partTimeDoctors: string[];
  partTimeHint?: string;
  currentDoctor?: string;
}

function DoctorChipPicker({
  value,
  onSelect,
  regularDoctors,
  partTimeDoctors,
  partTimeHint,
  currentDoctor,
}: DoctorChipPickerProps) {
  const trimmed = value.trim();
  const query = trimmed.toLowerCase();

  const isExactChipMatch = useMemo(() => {
    if (!query) return false;
    return [...regularDoctors, ...partTimeDoctors].some(
      (d) => d.toLowerCase() === query
    );
  }, [regularDoctors, partTimeDoctors, query]);

  const filteredRegular = useMemo(
    () =>
      !query || isExactChipMatch
        ? regularDoctors
        : regularDoctors.filter((d) => d.toLowerCase().includes(query)),
    [regularDoctors, query, isExactChipMatch]
  );

  const filteredPartTime = useMemo(
    () =>
      !query || isExactChipMatch
        ? partTimeDoctors
        : partTimeDoctors.filter((d) => d.toLowerCase().includes(query)),
    [partTimeDoctors, query, isExactChipMatch]
  );

  return (
    <div className="mt-2.5 space-y-2.5">
      {filteredRegular.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-500">
            แพทย์ประจำ (Regular)
          </p>
          <div className="flex flex-wrap gap-2 sm:gap-1.5">
            {filteredRegular.map((docName) => {
              const isCurrent = Boolean(currentDoctor && docName === currentDoctor);
              const selected = trimmed === docName;
              return (
                <button
                  key={docName}
                  type="button"
                  disabled={isCurrent}
                  onClick={() => onSelect(docName)}
                  className={`rounded-xl px-3 py-2 text-sm font-medium transition active:scale-95 sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-xs ${
                    isCurrent
                      ? 'cursor-not-allowed bg-slate-100 text-slate-400 ring-1 ring-slate-200'
                      : selected
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {docName}
                  {isCurrent && <span className="ml-1 text-[10px]">(ปัจจุบัน)</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {filteredPartTime.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-500">
            {partTimeHint ?? 'แพทย์ Part-time'}
          </p>
          <div className="flex flex-wrap gap-2 sm:gap-1.5">
            {filteredPartTime.map((docName) => {
              const isCurrent = Boolean(currentDoctor && docName === currentDoctor);
              const selected = trimmed === docName;
              return (
                <button
                  key={docName}
                  type="button"
                  disabled={isCurrent}
                  onClick={() => onSelect(docName)}
                  className={`rounded-xl px-3 py-2 text-sm font-medium transition active:scale-95 sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-xs ${
                    isCurrent
                      ? 'cursor-not-allowed bg-slate-100 text-slate-400 ring-1 ring-slate-200'
                      : selected
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  {docName}
                  {isCurrent && <span className="ml-1 text-[10px]">(ปัจจุบัน)</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function EditShiftModal({
  row,
  currentYear,
  currentMonthIndex0,
  currentMonthRows,
  rules,
  isMaster,
  isPremierLocked,
  masterProfile,
  allPendingRequestsByDate,
  regularDoctors,
  partTimeDoctors,
  onClose,
  onOpenPendingTab,
  onSaveReplace,
  onSaveSwap,
}: EditShiftModalProps) {
  const [mode, setMode] = useState<'swap' | 'replace'>('swap');
  const [newDoctor, setNewDoctor] = useState('');
  const [editorName, setEditorName] = useState('');
  const [medicalLicense, setMedicalLicense] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Swap partner picker state (live-synced; never persisted stale across modal sessions)
  const [swapYear, setSwapYear] = useState(currentYear);
  const [swapMonthIndex0, setSwapMonthIndex0] = useState(currentMonthIndex0);
  const [swapDoctorFilter, setSwapDoctorFilter] = useState<string>('ALL');
  const [selectedSwapDateKey, setSelectedSwapDateKey] = useState<string | null>(null);
  const [otherMonthOverrides, setOtherMonthOverrides] = useState<
    Record<string, Record<string, ShiftOverride>>
  >({});
  const [swapMonthLoadError, setSwapMonthLoadError] = useState<string | null>(null);
  const [swapRetryNonce, setSwapRetryNonce] = useState(0);
  const [, setDriftAckVersion] = useState(0);

  const openedDoctorRef = useRef<string | null>(null);
  const selectedSwapOpenedDoctorRef = useRef<string | null>(null);
  const rowDateKey = row?.dateKey ?? null;
  const activeMonthKey = formatMonthKey(currentYear, currentMonthIndex0);
  const swapMonthKey = formatMonthKey(swapYear, swapMonthIndex0);
  const selectedSwapMonthKey = selectedSwapDateKey ? selectedSwapDateKey.slice(0, 7) : null;

  // Reset form and clear cross-month overrides cache whenever modal opens/closes or switches date
  useEffect(() => {
    if (rowDateKey && row) {
      openedDoctorRef.current = row.currentDoctor;
      selectedSwapOpenedDoctorRef.current = null;
      setMode('swap');
      setNewDoctor('');
      setEditorName(isMaster && masterProfile?.name ? masterProfile.name : '');
      setMedicalLicense(
        isMaster && masterProfile?.medicalLicense ? masterProfile.medicalLicense : ''
      );
      setNote('');
      setSwapYear(currentYear);
      setSwapMonthIndex0(currentMonthIndex0);
      setSwapDoctorFilter('ALL');
      setSelectedSwapDateKey(null);
      setOtherMonthOverrides({});
      setSwapMonthLoadError(null);
      setDriftAckVersion(0);
      setError(null);
      setSaving(false);
    } else {
      openedDoctorRef.current = null;
      selectedSwapOpenedDoctorRef.current = null;
      setOtherMonthOverrides({});
      setSelectedSwapDateKey(null);
      setSwapMonthLoadError(null);
      setDriftAckVersion(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowDateKey, isMaster]);

  const watchedOtherMonthsKey = useMemo(() => {
    if (!rowDateKey || mode !== 'swap') return '';
    const set = new Set<string>();
    if (swapMonthKey !== activeMonthKey) set.add(swapMonthKey);
    if (selectedSwapMonthKey && selectedSwapMonthKey !== activeMonthKey) {
      set.add(selectedSwapMonthKey);
    }
    return Array.from(set).sort().join(',');
  }, [rowDateKey, mode, swapMonthKey, selectedSwapMonthKey, activeMonthKey]);

  // Live-subscribe to other months needed for cross-month swap selection & preview
  useEffect(() => {
    const keys = watchedOtherMonthsKey ? watchedOtherMonthsKey.split(',') : [];
    const keySet = new Set(keys);
    setOtherMonthOverrides((prev) => {
      let changed = false;
      const next: Record<string, Record<string, ShiftOverride>> = {};
      for (const k of Object.keys(prev)) {
        if (keySet.has(k)) {
          next[k] = prev[k];
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    if (keys.length === 0) {
      setSwapMonthLoadError(null);
      return;
    }

    let active = true;
    setSwapMonthLoadError(null);

    const unsubs = keys.map((mKey) =>
      storageService.subscribeMonthOverrides(
        mKey,
        (data) => {
          if (!active) return;
          setOtherMonthOverrides((prev) => ({ ...prev, [mKey]: data }));
          if (mKey === swapMonthKey) {
            setSwapMonthLoadError(null);
          }
        },
        (err) => {
          if (!active) return;
          setSwapMonthLoadError(
            err instanceof Error
              ? `ไม่สามารถโหลดตารางเดือนที่เลือกได้: ${err.message}`
              : 'ไม่สามารถโหลดตารางเดือนที่เลือกได้'
          );
        }
      )
    );

    return () => {
      active = false;
      unsubs.forEach((unsub) => unsub());
    };
  }, [watchedOtherMonthsKey, swapMonthKey, swapRetryNonce]);

  const isSwapMonthReady =
    swapMonthKey === activeMonthKey ||
    Object.prototype.hasOwnProperty.call(otherMonthOverrides, swapMonthKey);

  const loadingSwapMonth =
    mode === 'swap' && !isSwapMonthReady && !swapMonthLoadError;

  const swapMonthRows = useMemo(() => {
    if (swapMonthKey === activeMonthKey) return currentMonthRows;
    if (!Object.prototype.hasOwnProperty.call(otherMonthOverrides, swapMonthKey)) {
      return [];
    }
    return buildMonthRows(
      swapYear,
      swapMonthIndex0,
      rules,
      otherMonthOverrides[swapMonthKey]
    );
  }, [
    swapMonthKey,
    activeMonthKey,
    currentMonthRows,
    swapYear,
    swapMonthIndex0,
    rules,
    otherMonthOverrides,
  ]);

  // Always resolve the selected swap partner from live month rows (never a stale snapshot)
  const selectedSwapRow = useMemo(() => {
    if (!selectedSwapDateKey || !selectedSwapMonthKey) return null;
    if (selectedSwapMonthKey === activeMonthKey) {
      return currentMonthRows.find((r) => r.dateKey === selectedSwapDateKey) ?? null;
    }
    if (
      !Object.prototype.hasOwnProperty.call(otherMonthOverrides, selectedSwapMonthKey)
    ) {
      return null;
    }
    const { year: y, monthIndex0: m0 } = parseMonthKey(selectedSwapMonthKey);
    const liveRows = buildMonthRows(
      y,
      m0,
      rules,
      otherMonthOverrides[selectedSwapMonthKey]
    );
    return liveRows.find((r) => r.dateKey === selectedSwapDateKey) ?? null;
  }, [
    selectedSwapDateKey,
    selectedSwapMonthKey,
    activeMonthKey,
    currentMonthRows,
    otherMonthOverrides,
    rules,
  ]);

  const eligibleSwapRows = useMemo(() => {
    if (!row) return [];
    return swapMonthRows.filter(
      (candidate) =>
        candidate.dateKey !== row.dateKey &&
        candidate.currentDoctor.trim() !== row.currentDoctor.trim()
    );
  }, [swapMonthRows, row]);

  const swapFilterDoctors = useMemo(() => {
    const set = new Set<string>();
    for (const candidate of eligibleSwapRows) {
      if (candidate.currentDoctor.trim()) set.add(candidate.currentDoctor.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [eligibleSwapRows]);

  useEffect(() => {
    if (swapDoctorFilter !== 'ALL' && !swapFilterDoctors.includes(swapDoctorFilter)) {
      setSwapDoctorFilter('ALL');
    }
  }, [swapDoctorFilter, swapFilterDoctors]);

  const visibleSwapRows = useMemo(() => {
    if (swapDoctorFilter === 'ALL') return eligibleSwapRows;
    return eligibleSwapRows.filter((r) => r.currentDoctor === swapDoctorFilter);
  }, [eligibleSwapRows, swapDoctorFilter]);

  // Combine pending requests from source date AND chosen swap partner date
  const conflictingPendingRequests = useMemo(() => {
    if (!row) return [];
    const seen = new Set<string>();
    const list: ShiftChangeRequest[] = [];
    const keys = [row.dateKey];
    if (mode === 'swap' && selectedSwapRow) {
      keys.push(selectedSwapRow.dateKey);
    }
    for (const key of keys) {
      for (const req of allPendingRequestsByDate[key] ?? []) {
        if (!seen.has(req.id)) {
          seen.add(req.id);
          list.push(req);
        }
      }
    }
    return list;
  }, [row, mode, selectedSwapRow, allPendingRequestsByDate]);

  // Prevent background scroll + support Escape key dismissal
  useEffect(() => {
    if (!rowDateKey) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [rowDateKey, saving, onClose]);

  if (!row) return null;

  const trimmedDoctor = newDoctor.trim();
  const isUnchanged = trimmedDoctor === row.currentDoctor;
  const licenseValid = isValidMedicalLicense(medicalLicense);
  const hasPendingConflict = conflictingPendingRequests.length > 0;
  const isBlockedByPending = !isMaster && hasPendingConflict;
  const isBlockedByPremier = !isMaster && isPremierLocked;
  const liveDoctorChanged =
    openedDoctorRef.current !== null &&
    openedDoctorRef.current !== row.currentDoctor;
  const liveSwapPartnerChanged =
    mode === 'swap' &&
    selectedSwapRow !== null &&
    selectedSwapOpenedDoctorRef.current !== null &&
    selectedSwapOpenedDoctorRef.current !== selectedSwapRow.currentDoctor;
  const hasLiveDrift = liveDoctorChanged || liveSwapPartnerChanged;

  const handleAcknowledgeLiveDrift = () => {
    openedDoctorRef.current = row.currentDoctor;
    if (selectedSwapRow) {
      selectedSwapOpenedDoctorRef.current = selectedSwapRow.currentDoctor;
    }
    setError(null);
    setDriftAckVersion((v) => v + 1);
  };

  const swapPairResult =
    mode === 'swap' && selectedSwapRow
      ? buildNormalizedSwapPair(row, selectedSwapRow)
      : null;

  const prevSwapTarget = shiftMonth(swapYear, swapMonthIndex0, -1);
  const canStepPrevSwap = !isBeforeMinMonth(
    prevSwapTarget.year,
    prevSwapTarget.monthIndex0
  );

  const handleStepSwapMonth = (delta: number) => {
    const next = shiftMonth(swapYear, swapMonthIndex0, delta);
    if (isBeforeMinMonth(next.year, next.monthIndex0)) return;
    setSwapYear(next.year);
    setSwapMonthIndex0(next.monthIndex0);
    setSwapDoctorFilter('ALL');
  };

  const handleLicenseChange = (val: string) => {
    setMedicalLicense(extractMedicalLicenseDigits(val));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'replace') {
      if (!trimmedDoctor) {
        setError('กรุณาระบุชื่อแพทย์ผู้อยู่เวรคนใหม่');
        return;
      }
      if (isUnchanged) {
        setError('ชื่อแพทย์ยังเหมือนเดิมในตาราง กรุณาเลือกหรือพิมพ์ชื่อแพทย์คนใหม่');
        return;
      }
    } else {
      if (!selectedSwapRow) {
        setError('กรุณาเลือกวันที่ต้องการแลกเวรด้วย');
        return;
      }
      if (!swapPairResult || !swapPairResult.ok) {
        setError(swapPairResult?.error ?? 'ไม่สามารถจับคู่แลกเวรวันที่เลือกได้');
        return;
      }
    }

    if (!editorName.trim()) {
      setError('กรุณาระบุชื่อผู้ทำรายการ');
      return;
    }
    if (!licenseValid) {
      setError('กรุณาระบุเลขที่ใบประกอบวิชาชีพเวชกรรมเป็นตัวเลข 5 หลัก');
      return;
    }
    if (isBlockedByPremier) {
      setError('Master กำลังเปิดโหมด Premier เพื่อปรับปรุงตารางเวรชั่วคราว กรุณารอสักครู่แล้วลองใหม่');
      return;
    }
    if (isBlockedByPending) {
      setError('วันที่เลือกมีคำขอเปลี่ยนเวรรออนุมัติอยู่แล้ว กรุณาแจ้ง Master เพื่ออนุมัติหรือปฏิเสธคำขอเดิมก่อน');
      return;
    }
    if (hasLiveDrift) {
      setError('ตารางเวรเพิ่งถูกอัปเดตขณะเปิดหน้าต่างนี้ กรุณาตรวจสอบข้อมูลล่าสุดและกด "รับทราบและใช้ข้อมูลล่าสุด" ก่อนบันทึก');
      return;
    }

    try {
      setSaving(true);
      if (mode === 'replace') {
        await onSaveReplace({
          newDoctor: trimmedDoctor,
          editorName: editorName.trim(),
          medicalLicense: medicalLicense.trim(),
          note: note.trim() || undefined,
        });
      } else if (swapPairResult && swapPairResult.ok) {
        await onSaveSwap({
          firstLeg: swapPairResult.firstLeg,
          secondLeg: swapPairResult.secondLeg,
          editorName: editorName.trim(),
          medicalLicense: medicalLicense.trim(),
          note: note.trim() || undefined,
        });
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setSaving(false);
    }
  };

  // Only show inline amber warning for genuine blockers, not untouched fields
  const validationHint = isBlockedByPremier
    ? 'Master กำลังเปิดโหมด Premier — ปิดรับคำขอเปลี่ยนเวรชั่วคราว กรุณารอสักครู่'
    : isBlockedByPending
    ? 'วันที่เลือกมีคำขอรออนุมัติอยู่แล้ว — กรุณาแจ้ง Master เพื่ออนุมัติหรือปฏิเสธคำขอเดิมก่อน'
    : mode === 'replace' && trimmedDoctor && isUnchanged
    ? 'ชื่อแพทย์นี้ตรงกับแพทย์ปัจจุบันในตารางแล้ว'
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-shift-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl ring-1 ring-slate-200 sm:max-h-[90vh] sm:max-w-lg sm:rounded-2xl">
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between border-b border-slate-100 bg-slate-50/90 px-5 py-4 sm:px-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="edit-shift-title" className="text-lg font-bold text-slate-900">
                {mode === 'swap'
                  ? isMaster
                    ? 'แลกเวรแพทย์ (Master)'
                    : 'ส่งคำขอแลกเวร'
                  : isMaster
                  ? 'เปลี่ยนเวรแพทย์ (Master)'
                  : 'ส่งคำขอเปลี่ยนเวร'}
              </h2>
              {row.isHoliday && (
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  Holiday
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm text-slate-600">
              วัน{row.weekdayThai} ({row.weekdayFull}) • {formatThaiDate(row.dateKey)}
            </p>
            {row.holidayName && (
              <p className="mt-0.5 text-xs font-medium text-rose-700">
                {row.holidayName}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-700"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          id="edit-shift-form"
          noValidate
          onSubmit={handleSubmit}
          className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6"
        >
          {/* Mode Toggle: Swap (default) vs Replace */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('swap');
                setError(null);
              }}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
                mode === 'swap'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowLeftRight className="h-4 w-4" />
              <span>แลกเวร</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('replace');
                setError(null);
              }}
              className={`min-h-[42px] rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
                mode === 'replace'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              เปลี่ยนเวร / อยู่แทน
            </button>
          </div>

          {/* Role Mode Info Banner */}
          {isMaster ? (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 ring-1 ring-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                สิทธิ์ Master:{' '}
                {mode === 'swap'
                  ? 'การแลกเวรจะมีผลกับทั้งสองวันและบันทึกลงประวัติทันที'
                  : 'การเปลี่ยนเวรจะมีผลกับตารางและบันทึกลงประวัติทันที'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
              <Clock className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                คำขอจะแสดงสถานะ <strong>รออนุมัติ</strong> บนตาราง และจะมีผลเมื่อ Master กดยืนยัน
              </span>
            </div>
          )}

          {/* Premier Freeze Lock Warning for Doctors */}
          {isBlockedByPremier && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-100 px-3.5 py-2.5 text-xs font-semibold text-amber-950 ring-1 ring-amber-400">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Master กำลังเปิดโหมด Premier เพื่อปรับปรุงตารางเวรชั่วคราว ไม่สามารถส่งคำขอได้ในขณะนี้ กรุณารอสักครู่
              </span>
            </div>
          )}

          {/* Existing Pending Request Conflict Warning (checks both dates in Swap mode) */}
          {hasPendingConflict && (
            <div className="space-y-2.5 rounded-xl bg-amber-50 p-3.5 text-xs text-amber-950 ring-1 ring-amber-300">
              <div className="flex items-start gap-2 font-semibold text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  วันที่เลือกมีคำขอเปลี่ยนเวรรออนุมัติอยู่แล้ว ({conflictingPendingRequests.length}{' '}
                  รายการ)
                </span>
              </div>

              <ul className="space-y-1.5 pl-6">
                {conflictingPendingRequests.map((req) => {
                  const isSwapReq = req.requestType === 'swap' && Boolean(req.swapTarget);
                  return (
                    <li
                      key={req.id}
                      className="rounded-lg bg-white/85 px-2.5 py-2 text-slate-800 ring-1 ring-amber-200/80"
                    >
                      {isSwapReq && req.swapTarget ? (
                        <div className="space-y-0.5">
                          <div className="font-semibold text-violet-900">
                            แลกเวร: {formatThaiDateShort(req.dateKey)} ⇄{' '}
                            {formatThaiDateShort(req.swapTarget.dateKey)}
                          </div>
                          <div className="text-[11px] text-slate-700">
                            {req.previousDoctor} ⇄ {req.requestedDoctor}
                          </div>
                        </div>
                      ) : (
                        <div className="font-semibold text-slate-900">
                          {formatThaiDateShort(req.dateKey)}: {req.previousDoctor} →{' '}
                          {req.requestedDoctor}
                        </div>
                      )}
                      <div className="mt-0.5 text-[11px] text-slate-600">
                        แจ้งโดย {req.editorName} (ว.{req.medicalLicense}) •{' '}
                        {formatBangkokTimestamp(req.createdAt)}
                      </div>
                      {req.note && (
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          หมายเหตุ: {req.note}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {isMaster ? (
                <button
                  type="button"
                  onClick={onOpenPendingTab}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 active:scale-[0.99]"
                >
                  ไปตรวจสอบ / อนุมัติคำขอในแท็บ &ldquo;รออนุมัติ&rdquo;
                </button>
              ) : (
                <div className="space-y-2 rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-800 ring-1 ring-rose-200">
                  <p>
                    ไม่สามารถส่งคำขอซ้ำในวันที่กำลังรออนุมัติได้ กรุณาแจ้ง Master เพื่ออนุมัติหรือปฏิเสธคำขอเดิมก่อน
                  </p>
                  <button
                    type="button"
                    onClick={onOpenPendingTab}
                    className="inline-flex min-h-[38px] w-full items-center justify-center rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    ดูรายละเอียดในแท็บ &ldquo;รออนุมัติ&rdquo;
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Live concurrent update warning */}
          {(liveDoctorChanged || liveSwapPartnerChanged) && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-100/80 px-3.5 py-2.5 text-xs font-medium text-amber-950 ring-1 ring-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="space-y-0.5">
                {liveDoctorChanged && (
                  <p>
                    เวรวันที่ {formatThaiDateShort(row.dateKey)} เพิ่งถูกอัปเดตเป็น{' '}
                    <strong>{row.currentDoctor}</strong> ขณะที่คุณเปิดหน้าต่างนี้
                  </p>
                )}
                {liveSwapPartnerChanged && selectedSwapRow && (
                  <p>
                    เวรวันที่ {formatThaiDateShort(selectedSwapRow.dateKey)} เพิ่งถูกอัปเดตเป็น{' '}
                    <strong>{selectedSwapRow.currentDoctor}</strong> กรุณาตรวจสอบก่อนบันทึก
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Context summary */}
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 text-sm ring-1 ring-slate-200/70">
            <div>
              <span className="block text-xs font-medium text-slate-500">
                ตาราง Fix เดิม (Wk {row.occurrence})
              </span>
              <span className="mt-0.5 block font-semibold text-slate-800">
                {row.fixedDoctor}
              </span>
            </div>
            <div>
              <span className="block text-xs font-medium text-slate-500">
                แพทย์ปัจจุบันในตาราง
              </span>
              <span className="mt-0.5 block font-semibold text-blue-700">
                {row.currentDoctor}
              </span>
            </div>
          </div>

          {/* Step 1A: Replace Mode */}
          {mode === 'replace' ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="new-doctor-input"
                  className="block text-sm font-semibold text-slate-800"
                >
                  แพทย์ผู้อยู่เวรคนใหม่ <span className="text-rose-500">*</span>
                </label>
                {row.currentDoctor !== row.fixedDoctor && (
                  <button
                    type="button"
                    onClick={() => setNewDoctor(row.fixedDoctor)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    คืนค่าเป็น {row.fixedDoctor}
                  </button>
                )}
              </div>
              <input
                id="new-doctor-input"
                type="text"
                maxLength={80}
                value={newDoctor}
                onChange={(e) => {
                  setNewDoctor(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="แตะเลือกชื่อด้านล่าง หรือพิมพ์ชื่อแพทย์คนใหม่"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-medium text-slate-900 shadow-2xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:text-sm"
              />

              <DoctorChipPicker
                value={newDoctor}
                onSelect={(name) => {
                  setNewDoctor(name);
                  if (error) setError(null);
                }}
                regularDoctors={regularDoctors}
                partTimeDoctors={partTimeDoctors}
                currentDoctor={row.currentDoctor}
                partTimeHint="แพทย์ Part-time (หรือพิมพ์ชื่อใหม่ในช่องด้านบนได้)"
              />
            </div>
          ) : (
            /* Step 1B: Swap Mode */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-800">
                  เลือกวันที่ต้องการแลกเวรด้วย <span className="text-rose-500">*</span>
                </span>
                {/* Month switcher for cross-month swaps */}
                <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => handleStepSwapMonth(-1)}
                    disabled={!canStepPrevSwap}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    aria-label="เดือนก่อนหน้า"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-28 text-center text-xs font-semibold text-slate-800">
                    {formatThaiMonthYear(swapYear, swapMonthIndex0)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStepSwapMonth(1)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                    aria-label="เดือนถัดไป"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Quick filter by partner doctor */}
              <div className="no-scrollbar -mx-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-1 pb-0.5 sm:flex-wrap sm:overflow-visible">
                <button
                  type="button"
                  onClick={() => setSwapDoctorFilter('ALL')}
                  className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    swapDoctorFilter === 'ALL'
                      ? 'bg-violet-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  ทุกแพทย์ ({eligibleSwapRows.length})
                </button>
                {swapFilterDoctors.map((docName) => (
                  <button
                    key={docName}
                    type="button"
                    onClick={() => setSwapDoctorFilter(docName)}
                    className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      swapDoctorFilter === docName
                        ? 'bg-violet-600 text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {docName}
                  </button>
                ))}
              </div>

              {/* Partner date list */}
              {swapMonthLoadError ? (
                <div className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-5 text-center text-xs text-rose-800">
                  <p className="font-medium">{swapMonthLoadError}</p>
                  <button
                    type="button"
                    onClick={() => setSwapRetryNonce((n) => n + 1)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    ลองโหลดใหม่
                  </button>
                </div>
              ) : loadingSwapMonth ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-8 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  กำลังโหลดตารางเดือน {formatThaiMonthYear(swapYear, swapMonthIndex0)}...
                </div>
              ) : visibleSwapRows.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-7 text-center text-xs text-slate-500">
                  ไม่พบเวรของแพทย์ท่านอื่นที่สามารถแลกได้ในเดือนนี้
                </div>
              ) : (
                <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                  {visibleSwapRows.map((candidate) => {
                    const isSelected = selectedSwapRow?.dateKey === candidate.dateKey;
                    const candidatePending =
                      (allPendingRequestsByDate[candidate.dateKey]?.length ?? 0) > 0;
                    const isCandidateLocked = !isMaster && candidatePending;
                    return (
                      <button
                        key={candidate.dateKey}
                        type="button"
                        disabled={isCandidateLocked}
                        onClick={() => {
                          if (isCandidateLocked) return;
                          setSelectedSwapDateKey(candidate.dateKey);
                          selectedSwapOpenedDoctorRef.current = candidate.currentDoctor;
                          if (error) setError(null);
                        }}
                        className={`flex min-h-[46px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                          isCandidateLocked
                            ? 'cursor-not-allowed bg-slate-50/90 opacity-60'
                            : isSelected
                            ? 'bg-violet-50 ring-1 ring-inset ring-violet-400'
                            : candidate.isHoliday
                            ? 'bg-rose-50/40 hover:bg-rose-50/80'
                            : candidate.isWeekend
                            ? 'bg-amber-50/35 hover:bg-amber-50/75'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="min-w-6 font-bold text-slate-900 tabular-nums">
                            {candidate.dayOfMonth}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                              candidate.isHoliday
                                ? 'bg-rose-100 text-rose-800'
                                : candidate.isWeekend
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {WEEKDAY_THAI_SHORT[candidate.weekdayKey]}
                          </span>
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {candidate.currentDoctor}
                          </span>
                          {candidatePending && (
                            <span
                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                              title="วันนี้มีคำขอรออนุมัติอยู่ กรุณาให้ Master พิจารณาก่อน"
                            >
                              <Clock className="h-2.5 w-2.5" />
                              รออนุมัติ
                            </span>
                          )}
                        </div>
                        {isCandidateLocked ? (
                          <span className="shrink-0 text-[10px] font-semibold text-amber-700">
                            เลือกไม่ได้
                          </span>
                        ) : isSelected ? (
                          <span className="shrink-0 rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                            เลือกแล้ว
                          </span>
                        ) : (
                          <span className="shrink-0 text-[11px] text-slate-400">
                            เลือก
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Live Swap Preview */}
              {swapPairResult?.ok && (
                <div className="space-y-2 rounded-xl bg-violet-50 p-3.5 text-xs ring-1 ring-violet-200">
                  <div className="flex items-center gap-1.5 font-bold text-violet-900">
                    <ArrowLeftRight className="h-3.5 w-3.5 text-violet-600" />
                    <span>สรุปรายการแลกเวร</span>
                  </div>
                  <div className="space-y-1.5">
                    {[swapPairResult.firstLeg, swapPairResult.secondLeg].map((leg) => (
                      <div
                        key={leg.dateKey}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-violet-200/70"
                      >
                        <span className="font-semibold text-slate-800">
                          {formatThaiDateShort(leg.dateKey)} ({WEEKDAY_THAI_SHORT[leg.weekday]})
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="text-slate-500 line-through">
                            {leg.previousDoctor}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-violet-600" />
                          <span className="font-bold text-violet-900">
                            {leg.requestedDoctor}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <hr className="border-slate-100" />

          {/* Step 2: Mandatory verification fields */}
          <div className="space-y-4 rounded-xl bg-blue-50/50 p-4 ring-1 ring-blue-100">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600" />
              ยืนยันตัวตนผู้แจ้งเปลี่ยนเวร (บันทึกลงประวัติ)
            </div>

            <div>
              <label
                htmlFor="editor-name-input"
                className="block text-sm font-medium text-slate-700"
              >
                1. ชื่อ-สกุล หรือชื่อผู้ทำรายการ (Name){' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                id="editor-name-input"
                type="text"
                maxLength={80}
                value={editorName}
                onChange={(e) => {
                  setEditorName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="แตะเลือกชื่อด้านล่าง หรือพิมพ์ชื่อผู้ทำรายการ"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
              />

              <DoctorChipPicker
                value={editorName}
                onSelect={(name) => {
                  setEditorName(name);
                  if (error) setError(null);
                }}
                regularDoctors={regularDoctors}
                partTimeDoctors={partTimeDoctors}
                partTimeHint="แพทย์ Part-time (หรือพิมพ์ชื่อเองในช่องด้านบน)"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="medical-license-input"
                  className="block text-sm font-medium text-slate-700"
                >
                  2. เลขที่ใบประกอบวิชาชีพ (5 หลัก){' '}
                  <span className="text-rose-500">*</span>
                </label>
                <span
                  className={`shrink-0 text-xs font-medium ${
                    licenseValid ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  {medicalLicense.length}/5 หลัก
                </span>
              </div>
              <div className="relative mt-1">
                <input
                  id="medical-license-input"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{5}"
                  value={medicalLicense}
                  onChange={(e) => {
                    handleLicenseChange(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="กรอกหรือวางเลข ว. 5 หลัก เช่น 54321"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base tracking-widest text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
                />
                {licenseValid && (
                  <CheckCircle2 className="pointer-events-none absolute top-1/2 right-3 h-5 w-5 -translate-y-1/2 text-emerald-500 sm:h-4 sm:w-4" />
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="shift-note-input"
                className="block text-sm font-medium text-slate-700"
              >
                หมายเหตุ (ไม่บังคับ)
              </label>
              <input
                id="shift-note-input"
                type="text"
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  mode === 'swap'
                    ? 'เช่น ตกลงแลกเวรกันเรียบร้อยแล้ว'
                    : 'เช่น ฝากอยู่เวรแทนเนื่องจากติดประชุม'
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
              />
            </div>
          </div>
        </form>

        {/* Always-visible Error, Live Drift Gate, or Inline Validation Hint above Sticky Footer */}
        {(error || hasLiveDrift || validationHint) && (
          <div className="shrink-0 space-y-2 border-t border-slate-100 bg-white px-5 pt-2.5 sm:px-6">
            {hasLiveDrift && (
              <div className="space-y-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950 ring-1 ring-amber-300">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div className="space-y-0.5">
                    {liveDoctorChanged && (
                      <p>
                        เวรวันที่ {formatThaiDateShort(row.dateKey)} เพิ่งเปลี่ยนเป็น{' '}
                        <strong>{row.currentDoctor}</strong> ขณะเปิดหน้าต่างนี้
                      </p>
                    )}
                    {liveSwapPartnerChanged && selectedSwapRow && (
                      <p>
                        เวรวันที่ {formatThaiDateShort(selectedSwapRow.dateKey)} เพิ่งเปลี่ยนเป็น{' '}
                        <strong>{selectedSwapRow.currentDoctor}</strong> ขณะเปิดหน้าต่างนี้
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAcknowledgeLiveDrift}
                  className="inline-flex min-h-[36px] w-full items-center justify-center rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 active:scale-[0.99]"
                >
                  รับทราบและใช้ข้อมูลล่าสุด
                </button>
              </div>
            )}
            {error ? (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 ring-1 ring-rose-200 sm:text-sm">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : validationHint ? (
              <p className="text-xs font-medium text-amber-700">{validationHint}</p>
            ) : null}
          </div>
        )}

        {/* Sticky Footer (Safe-area aware for iPhone home bar) */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-slate-100 bg-white px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:flex-none"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            form="edit-shift-form"
            disabled={saving || isBlockedByPending || isBlockedByPremier || hasLiveDrift}
            className={`inline-flex min-h-[44px] flex-2 items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-sm font-semibold text-white shadow-xs transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none ${
              isMaster
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : mode === 'swap'
                ? 'bg-violet-600 hover:bg-violet-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {isMaster ? (
              <UserCheck className="h-4 w-4" />
            ) : mode === 'swap' ? (
              <ArrowLeftRight className="h-4 w-4" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {saving
              ? 'กำลังส่งข้อมูล...'
              : isMaster
              ? mode === 'swap'
                ? 'บันทึกแลกเวรทันที (Master)'
                : 'บันทึกทันที (Master)'
              : mode === 'swap'
              ? 'ส่งคำขอแลกเวรให้ Master อนุมัติ'
              : 'ส่งคำขอให้ Master อนุมัติ'}
          </button>
        </div>
      </div>
    </div>
  );
}
