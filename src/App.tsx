import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  HardDrive,
  History,
  Inbox,
  KeyRound,
  Lock,
  LockOpen,
  Settings2,
  ShieldCheck,
  Stethoscope,
  TimerReset,
} from 'lucide-react';
import { DEFAULT_FIXED_RULES, THAI_MONTH_SHORT } from './data/defaultRules';
import type {
  ChangeLogEntry,
  FixedRulesConfig,
  MasterProfile,
  PremierLockState,
  ShiftChangeRequest,
  ShiftOverride,
  SwapLegTarget,
} from './types/schedule';
import {
  buildMonthRows,
  formatEnMonthYear,
  formatMonthKey,
  formatThaiDateShort,
  formatThaiMonthYear,
  getAllKnownDoctors,
  getDefaultTargetMonth,
  getPendingMonthKeys,
  getPremierRemainingMinutes,
  getUpfrontMonths,
  indexPendingRequestsByDate,
  isBeforeMinMonth,
  isPremierLockActive,
  parseMonthKey,
  shiftMonth,
} from './utils/scheduleEngine';
import { authService } from './services/authService';
import { storageService } from './services/storageService';
import { ScheduleTable } from './components/ScheduleTable';
import { EditShiftModal } from './components/EditShiftModal';
import { ChangeLogPage } from './components/ChangeLogPage';
import { FixedRulesTab } from './components/FixedRulesTab';
import { PendingRequestsTab } from './components/PendingRequestsTab';
import { MasterAuthModal } from './components/MasterAuthModal';

type TabKey = 'schedule' | 'requests' | 'logs' | 'rules';

interface ToastState {
  message: string;
  variant: 'success' | 'error';
}

export function App() {
  const initialTarget = useMemo(() => getDefaultTargetMonth(), []);
  const upfrontMonths = useMemo(() => getUpfrontMonths(), []);

  const [year, setYear] = useState(initialTarget.year);
  const [monthIndex0, setMonthIndex0] = useState(initialTarget.monthIndex0);
  const [activeTab, setActiveTab] = useState<TabKey>('schedule');

  const [masterProfile, setMasterProfile] = useState<MasterProfile | null>(null);
  const [masterModalOpen, setMasterModalOpen] = useState(false);

  const [rules, setRules] = useState<FixedRulesConfig>(DEFAULT_FIXED_RULES);
  const [rulesLoaded, setRulesLoaded] = useState(false);
  const [premierLock, setPremierLock] = useState<PremierLockState>({ enabled: false });
  const [premierLoaded, setPremierLoaded] = useState(false);
  const [premierBusy, setPremierBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [overrides, setOverrides] = useState<Record<string, ShiftOverride>>({});
  const [extraMonthOverrides, setExtraMonthOverrides] = useState<
    Record<string, Record<string, ShiftOverride>>
  >({});
  const [loadedOverridesMonthKey, setLoadedOverridesMonthKey] = useState<string | null>(
    null
  );
  const [shiftRequests, setShiftRequests] = useState<ShiftChangeRequest[]>([]);
  const [monthLogs, setMonthLogs] = useState<ChangeLogEntry[]>([]);
  const [allLogs, setAllLogs] = useState<ChangeLogEntry[]>([]);
  const [logScope, setLogScope] = useState<'MONTH' | 'ALL'>('MONTH');
  const [logDateFilter, setLogDateFilter] = useState<string | null>(null);

  const [editingDateKey, setEditingDateKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const isMaster = Boolean(masterProfile);
  const monthKey = useMemo(() => formatMonthKey(year, monthIndex0), [year, monthIndex0]);
  const isMonthLoading = loadedOverridesMonthKey !== monthKey;
  const isScheduleLoading = !rulesLoaded || isMonthLoading;
  const isPremierActive = isPremierLockActive(premierLock, nowMs);
  const premierRemainingMinutes = getPremierRemainingMinutes(premierLock, nowMs);
  const isDoctorPremierLocked = !isMaster && isPremierActive;

  const showToast = useCallback(
    (message: string, variant: 'success' | 'error' = 'success') => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ message, variant });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3800);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Subscribe to Master Auth
  useEffect(() => {
    return authService.subscribeMasterAuth((profile) => {
      setMasterProfile(profile);
    });
  }, []);

  // Subscribe to Fixed Rules
  useEffect(() => {
    const unsub = storageService.subscribeFixedRules(
      (data) => {
        setRules(data);
        setRulesLoaded(true);
        setSyncError(null);
      },
      (err) => setSyncError(err.message)
    );
    return unsub;
  }, []);

  // Subscribe to Premier Freeze Lock
  useEffect(() => {
    const unsub = storageService.subscribePremierLock(
      (data) => {
        setPremierLock(data);
        setPremierLoaded(true);
        setNowMs(Date.now());
      },
      (err) => setSyncError(err.message)
    );
    return unsub;
  }, []);

  // Tick every 15s only while Premier is enabled so countdown & 30-min auto-unlock update live
  useEffect(() => {
    if (!premierLock.enabled) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(id);
  }, [premierLock.enabled, premierLock.expiresAtMs]);

  // Subscribe to Shift Change Requests
  useEffect(() => {
    const unsub = storageService.subscribeShiftRequests(
      (data) => setShiftRequests(data),
      (err) => setSyncError(err.message)
    );
    return unsub;
  }, []);

  // Subscribe to current month's overrides
  useEffect(() => {
    let active = true;
    const unsub = storageService.subscribeMonthOverrides(
      monthKey,
      (data) => {
        if (!active) return;
        setOverrides(data);
        setLoadedOverridesMonthKey(monthKey);
        setSyncError(null);
      },
      (err) => {
        if (!active) return;
        setSyncError(err.message);
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [monthKey]);

  // Subscribe to current month's change logs (clear stale previous-month logs immediately)
  useEffect(() => {
    let active = true;
    setMonthLogs([]);
    const unsub = storageService.subscribeChangeLogs(
      monthKey,
      (data) => {
        if (!active) return;
        setMonthLogs(data);
      },
      (err) => {
        if (!active) return;
        setSyncError(err.message);
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [monthKey]);

  // Subscribe to all logs only when viewing "ALL" in the Change Log tab
  useEffect(() => {
    if (activeTab !== 'logs' || logScope !== 'ALL') return;
    const unsub = storageService.subscribeChangeLogs(
      'ALL',
      (data) => setAllLogs(data),
      (err) => setSyncError(err.message)
    );
    return unsub;
  }, [activeTab, logScope]);

  const rows = useMemo(
    () => buildMonthRows(year, monthIndex0, rules, overrides),
    [year, monthIndex0, rules, overrides]
  );

  const editingRow = useMemo(
    () => (editingDateKey ? rows.find((r) => r.dateKey === editingDateKey) ?? null : null),
    [rows, editingDateKey]
  );

  const knownDoctors = useMemo(
    () => getAllKnownDoctors(rules, rows),
    [rules, rows]
  );

  const logCountByDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of monthLogs) {
      map[entry.dateKey] = (map[entry.dateKey] ?? 0) + 1;
    }
    return map;
  }, [monthLogs]);

  const pendingRequests = useMemo(
    () => shiftRequests.filter((r) => r.status === 'pending'),
    [shiftRequests]
  );

  const extraPendingMonthKeysKey = useMemo(
    () =>
      getPendingMonthKeys(pendingRequests)
        .filter((mKey) => mKey !== monthKey)
        .join(','),
    [pendingRequests, monthKey]
  );

  // Subscribe to any other months referenced by pending requests (e.g., cross-month swaps)
  // so live drift detection stays accurate for every leg regardless of active month.
  useEffect(() => {
    const keys = extraPendingMonthKeysKey
      ? extraPendingMonthKeysKey.split(',')
      : [];
    if (keys.length === 0) {
      setExtraMonthOverrides({});
      return;
    }

    let active = true;
    const keySet = new Set(keys);
    setExtraMonthOverrides((prev) => {
      const next: Record<string, Record<string, ShiftOverride>> = {};
      for (const k of Object.keys(prev)) {
        if (keySet.has(k)) next[k] = prev[k];
      }
      return next;
    });

    const unsubs = keys.map((mKey) =>
      storageService.subscribeMonthOverrides(
        mKey,
        (data) => {
          if (!active) return;
          setExtraMonthOverrides((prev) => ({ ...prev, [mKey]: data }));
        },
        (err) => {
          if (!active) return;
          setSyncError(err.message);
        }
      )
    );

    return () => {
      active = false;
      unsubs.forEach((unsub) => unsub());
    };
  }, [extraPendingMonthKeysKey]);

  const pendingRequestsByDate = useMemo(
    () => indexPendingRequestsByDate(pendingRequests),
    [pendingRequests]
  );

  const liveDoctorByDate = useMemo(() => {
    const map: Record<string, string> = {};
    if (!rulesLoaded) return map;
    if (!isMonthLoading) {
      for (const row of rows) {
        map[row.dateKey] = row.currentDoctor;
      }
    }
    for (const [mKey, monthOverrides] of Object.entries(extraMonthOverrides)) {
      if (mKey === monthKey) continue;
      const { year: y, monthIndex0: m0 } = parseMonthKey(mKey);
      for (const row of buildMonthRows(y, m0, rules, monthOverrides)) {
        map[row.dateKey] = row.currentDoctor;
      }
    }
    return map;
  }, [rows, extraMonthOverrides, monthKey, rules, rulesLoaded, isMonthLoading]);

  const selectMonth = (targetYear: number, targetMonthIndex0: number) => {
    setYear(targetYear);
    setMonthIndex0(targetMonthIndex0);
    setLogDateFilter(null);
    setEditingDateKey(null);
  };

  const prevMonthTarget = shiftMonth(year, monthIndex0, -1);
  const canStepPrev = !isBeforeMinMonth(
    prevMonthTarget.year,
    prevMonthTarget.monthIndex0
  );

  const handleStepMonth = (delta: number) => {
    const next = shiftMonth(year, monthIndex0, delta);
    if (isBeforeMinMonth(next.year, next.monthIndex0)) return;
    selectMonth(next.year, next.monthIndex0);
  };

  const reviewerLabel =
    masterProfile?.name || masterProfile?.email || 'Master';

  const refreshPremierActivity = useCallback(() => {
    if (!isMaster || !isPremierActive) return;
    void storageService.setPremierLock(true, reviewerLabel).catch(() => {});
  }, [isMaster, isPremierActive, reviewerLabel]);

  const handleSetPremier = async (enabled: boolean, isExtend = false) => {
    if (!isMaster || premierBusy) return;
    try {
      setPremierBusy(true);
      await storageService.setPremierLock(enabled, reviewerLabel);
      setNowMs(Date.now());
      if (enabled) {
        showToast(
          isExtend
            ? 'ต่อเวลาโหมด Premier อีก 30 นาทีเรียบร้อย'
            : 'เปิดโหมด Premier แล้ว — ล็อกคำขอจากแพทย์ชั่วคราว (ปลดล็อกอัตโนมัติใน 30 นาที)'
        );
      } else {
        showToast('ปิดโหมด Premier แล้ว — แพทย์สามารถส่งคำขอเปลี่ยนเวรได้ตามปกติ');
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? `ไม่สามารถเปลี่ยนสถานะ Premier ได้: ${err.message}`
          : 'ไม่สามารถเปลี่ยนสถานะ Premier ได้',
        'error'
      );
    } finally {
      setPremierBusy(false);
    }
  };

  const handleSaveShift = async (payload: {
    newDoctor: string;
    editorName: string;
    medicalLicense: string;
    note?: string;
  }) => {
    if (!editingRow) return;

    if (isMaster) {
      await storageService.saveShiftChange({
        monthKey,
        dateKey: editingRow.dateKey,
        weekday: editingRow.weekdayKey,
        fixedDoctor: editingRow.fixedDoctor,
        previousDoctor: editingRow.currentDoctor,
        newDoctor: payload.newDoctor,
        editorName: payload.editorName,
        medicalLicense: payload.medicalLicense,
        note: payload.note,
      });
      refreshPremierActivity();
      showToast(
        `บันทึกการเปลี่ยนเวรวันที่ ${editingRow.dayOfMonth} เป็น ${payload.newDoctor} เรียบร้อย`
      );
    } else {
      await storageService.submitShiftRequest({
        monthKey,
        dateKey: editingRow.dateKey,
        weekday: editingRow.weekdayKey,
        fixedDoctor: editingRow.fixedDoctor,
        previousDoctor: editingRow.currentDoctor,
        requestedDoctor: payload.newDoctor,
        editorName: payload.editorName,
        medicalLicense: payload.medicalLicense,
        note: payload.note,
      });
      showToast(
        `ส่งคำขอเปลี่ยนเวรวันที่ ${editingRow.dayOfMonth} เป็น ${payload.newDoctor} แล้ว (รอ Master อนุมัติ)`
      );
    }
  };

  const handleSaveSwap = async (payload: {
    firstLeg: SwapLegTarget;
    secondLeg: SwapLegTarget;
    editorName: string;
    medicalLicense: string;
    note?: string;
  }) => {
    const pairLabel = `${formatThaiDateShort(payload.firstLeg.dateKey)} ⇄ ${formatThaiDateShort(payload.secondLeg.dateKey)}`;

    if (isMaster) {
      await storageService.saveDirectSwap({
        firstLeg: payload.firstLeg,
        secondLeg: payload.secondLeg,
        editorName: payload.editorName,
        medicalLicense: payload.medicalLicense,
        note: payload.note,
      });
      refreshPremierActivity();
      showToast(`บันทึกแลกเวร ${pairLabel} เรียบร้อย`);
    } else {
      await storageService.submitShiftRequest({
        requestType: 'swap',
        monthKey: payload.firstLeg.monthKey,
        dateKey: payload.firstLeg.dateKey,
        weekday: payload.firstLeg.weekday,
        fixedDoctor: payload.firstLeg.fixedDoctor,
        previousDoctor: payload.firstLeg.previousDoctor,
        requestedDoctor: payload.firstLeg.requestedDoctor,
        swapTarget: payload.secondLeg,
        editorName: payload.editorName,
        medicalLicense: payload.medicalLicense,
        note: payload.note,
      });
      showToast(`ส่งคำขอแลกเวร ${pairLabel} แล้ว (รอ Master อนุมัติ)`);
    }
  };

  const handleApproveRequest = async (req: ShiftChangeRequest) => {
    await storageService.approveShiftRequest(req.id, reviewerLabel);
    refreshPremierActivity();
    if (req.requestType === 'swap' && req.swapTarget) {
      showToast(
        `อนุมัติแลกเวร ${formatThaiDateShort(req.dateKey)} ⇄ ${formatThaiDateShort(req.swapTarget.dateKey)} เรียบร้อย`
      );
    } else {
      showToast(
        `อนุมัติเปลี่ยนเวรวันที่ ${formatThaiDateShort(req.dateKey)} เป็น ${req.requestedDoctor} เรียบร้อย`
      );
    }
  };

  const handleRejectRequest = async (req: ShiftChangeRequest, reason?: string) => {
    await storageService.rejectShiftRequest(req.id, reviewerLabel, reason);
    refreshPremierActivity();
    if (req.requestType === 'swap' && req.swapTarget) {
      showToast(
        `ปฏิเสธคำขอแลกเวร ${formatThaiDateShort(req.dateKey)} ⇄ ${formatThaiDateShort(req.swapTarget.dateKey)} แล้ว`
      );
    } else {
      showToast(`ปฏิเสธคำขอเปลี่ยนเวรวันที่ ${formatThaiDateShort(req.dateKey)} แล้ว`);
    }
  };

  const handleExportExcel = async () => {
    if (isScheduleLoading) {
      showToast('กรุณารอข้อมูลตารางเวรโหลดเสร็จก่อนส่งออกไฟล์', 'error');
      return;
    }
    try {
      setExporting(true);
      const { downloadScheduleExcel } = await import('./utils/excelExport');
      const filename = await downloadScheduleExcel({ year, monthIndex0, rows });
      showToast(`ส่งออกไฟล์ ${filename} เรียบร้อย`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? `ส่งออกไฟล์ไม่สำเร็จ: ${err.message}`
          : 'ไม่สามารถส่งออกไฟล์ Excel ได้ กรุณาลองใหม่อีกครั้ง',
        'error'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleViewDayLog = (dateKey: string) => {
    setLogScope('MONTH');
    setLogDateFilter(dateKey);
    setActiveTab('logs');
  };

  const thaiMonthLabel = formatThaiMonthYear(year, monthIndex0);
  const enMonthLabel = formatEnMonthYear(year, monthIndex0);
  const showMonthBar =
    activeTab === 'schedule' || (activeTab === 'logs' && logScope === 'MONTH');

  return (
    <div className="min-h-screen bg-slate-50 pb-[max(3.5rem,env(safe-area-inset-bottom))]">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="h-1 w-full bg-gradient-to-r from-[#1B365D] via-[#B91C1C] to-[#D97706]" />
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1B365D] text-white shadow-xs sm:h-10 sm:w-10">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-slate-900 sm:text-lg">
                THAMC Night Shift
              </h1>
              <p className="truncate text-[11px] text-slate-500 sm:hidden">
                IPD 18.00–07.00 น.
              </p>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                ตารางเวรแพทย์อายุรกรรม ศูนย์การแพทย์ธรรมศาสตร์ (IPD 18.00–07.00 น.)
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Sync Status Pill */}
            <span
              title={storageService.mode === 'firebase' ? 'Live Firestore Sync' : 'Local Storage Mode'}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium sm:px-3 sm:text-xs ${
                storageService.mode === 'firebase'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
              }`}
            >
              {storageService.mode === 'firebase' ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Live Sync</span>
                </>
              ) : (
                <>
                  <HardDrive className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Local</span>
                </>
              )}
            </span>

            {/* Master Premier Freeze Toggle */}
            {isMaster && (
              <button
                type="button"
                onClick={() => void handleSetPremier(!isPremierActive)}
                disabled={premierBusy || !premierLoaded}
                title={
                  isPremierActive
                    ? 'ปิดโหมด Premier เพื่อเปิดรับคำขอจากแพทย์'
                    : 'เปิดโหมด Premier เพื่อล็อกคำขอจากแพทย์ชั่วคราว (30 นาที)'
                }
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition active:scale-95 disabled:opacity-60 sm:min-h-[40px] sm:px-3 ${
                  isPremierActive
                    ? 'bg-amber-500 text-white shadow-xs hover:bg-amber-600'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isPremierActive ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <LockOpen className="h-3.5 w-3.5 text-slate-500" />
                )}
                <span>Premier</span>
              </button>
            )}

            {/* Master Auth Button */}
            <button
              type="button"
              onClick={() => setMasterModalOpen(true)}
              aria-label={isMaster ? 'จัดการบัญชี Master' : 'เข้าสู่ระบบ Master'}
              className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition active:scale-95 sm:min-h-[40px] sm:px-3 ${
                isMaster
                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isMaster ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span className="hidden sm:inline">Master</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Master</span>
                </>
              )}
            </button>

            {/* Export Button */}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || isScheduleLoading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-60 sm:min-h-[40px] sm:px-3.5 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              <span className="sm:hidden">{exporting ? '...' : '.xlsx'}</span>
              <span className="hidden sm:inline">
                {exporting ? 'กำลังสร้างไฟล์...' : 'Export .xlsx'}
              </span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-5xl items-center px-1.5 sm:gap-1 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('schedule')}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-2.5 text-[11px] font-semibold transition sm:flex-none sm:gap-1.5 sm:px-3.5 sm:text-sm ${
              activeTab === 'schedule'
                ? 'border-[#1B365D] text-[#1B365D]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <CalendarDays className="h-4 w-4 shrink-0" />
            <span>ตารางเวร</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-2.5 text-[11px] font-semibold transition sm:flex-none sm:gap-1.5 sm:px-3.5 sm:text-sm ${
              activeTab === 'requests'
                ? 'border-[#1B365D] text-[#1B365D]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Inbox className="h-4 w-4 shrink-0" />
            <span>รออนุมัติ</span>
            {pendingRequests.length > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 sm:text-[11px]">
                {pendingRequests.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setLogDateFilter(null);
              setActiveTab('logs');
            }}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-2.5 text-[11px] font-semibold transition sm:flex-none sm:gap-1.5 sm:px-3.5 sm:text-sm ${
              activeTab === 'logs'
                ? 'border-[#1B365D] text-[#1B365D]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="h-4 w-4 shrink-0" />
            <span className="sm:hidden">ประวัติ</span>
            <span className="hidden sm:inline">ประวัติแก้ไข</span>
            {monthLogs.length > 0 && (
              <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 sm:text-[11px]">
                {monthLogs.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-2.5 text-[11px] font-semibold transition sm:flex-none sm:gap-1.5 sm:px-3.5 sm:text-sm ${
              activeTab === 'rules'
                ? 'border-[#1B365D] text-[#1B365D]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Settings2 className="h-4 w-4 shrink-0" />
            <span>ตาราง Fix</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl space-y-4 px-3.5 pt-4 sm:space-y-5 sm:px-6 sm:pt-6">
        {syncError && (
          <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">ไม่สามารถเชื่อมต่อฐานข้อมูล Firebase Firestore ได้</p>
              <p className="mt-0.5 text-xs text-amber-800">{syncError}</p>
            </div>
          </div>
        )}

        {/* Prominent Premier Freeze Mode Banner */}
        {isPremierActive && (
          isMaster ? (
            <div className="flex flex-col justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3.5 text-sm text-amber-950 shadow-xs ring-2 ring-amber-400 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold text-amber-950">
                    โหมด Premier กำลังเปิดใช้งาน — ล็อกไม่ให้แพทย์ส่งคำขอชั่วคราว
                  </p>
                  <p className="mt-0.5 text-xs text-amber-800">
                    {premierRemainingMinutes > 0
                      ? `ปลดล็อกอัตโนมัติในอีก ${premierRemainingMinutes} นาที (รีเซ็ตอัตโนมัติเมื่อ Master แก้ไขหรืออนุมัติเวร)`
                      : 'กรุณากดปิดโหมด Premier เมื่อปรับปรุงตารางเวรเสร็จ'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSetPremier(true, true)}
                  disabled={premierBusy}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
                >
                  <TimerReset className="h-3.5 w-3.5" />
                  +30 นาที
                </button>
                <button
                  type="button"
                  onClick={() => void handleSetPremier(false)}
                  disabled={premierBusy}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-amber-700 disabled:opacity-50"
                >
                  <LockOpen className="h-3.5 w-3.5" />
                  ปิดโหมด Premier
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-3.5 text-sm text-amber-950 shadow-xs ring-1 ring-amber-300">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold text-amber-950">
                  Master กำลังปรับปรุงตารางเวร (โหมด Premier)
                </p>
                <p className="mt-0.5 text-xs text-amber-800">
                  ปิดรับคำขอเปลี่ยนเวร/แลกเวรชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง
                  {premierRemainingMinutes > 0
                    ? ` (เปิดรับอัตโนมัติภายใน ${premierRemainingMinutes} นาที)`
                    : ''}
                </p>
              </div>
            </div>
          )
        )}

        {/* Month Selector Bar */}
        {showMonthBar && (
          <div className="space-y-3 rounded-2xl bg-white px-3.5 py-3 shadow-xs ring-1 ring-slate-200 sm:px-4 sm:py-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center justify-between gap-2 sm:justify-start">
                <button
                  type="button"
                  onClick={() => handleStepMonth(-1)}
                  disabled={!canStepPrev}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 sm:h-10 sm:w-10"
                  aria-label="เดือนก่อนหน้า"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-40 text-center sm:min-w-52">
                  <div className="text-base font-bold text-slate-900 sm:text-lg">
                    {thaiMonthLabel}
                  </div>
                  <div className="text-xs text-slate-500">{enMonthLabel}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleStepMonth(1)}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100 active:scale-95 sm:h-10 sm:w-10"
                  aria-label="เดือนถัดไป"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              {/* Quick Month Jump Pills (horizontal scroll on mobile) */}
              <div className="no-scrollbar -mx-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-1 pb-0.5 sm:flex-wrap sm:overflow-visible">
                {upfrontMonths.map((m) => {
                  const isActive = m.year === year && m.monthIndex0 === monthIndex0;
                  const shortThaiYear = String(m.year + 543).slice(-2);
                  return (
                    <button
                      key={`${m.year}-${m.monthIndex0}`}
                      type="button"
                      onClick={() => selectMonth(m.year, m.monthIndex0)}
                      className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                        isActive
                          ? 'bg-[#1B365D] text-white shadow-xs'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {THAI_MONTH_SHORT[m.monthIndex0]} {shortThaiYear}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Active View */}
        {activeTab === 'schedule' && (
          <ScheduleTable
            rows={rows}
            regularDoctors={rules.regularDoctors}
            isMaster={isMaster}
            isLoading={isScheduleLoading || !premierLoaded}
            isPremierLocked={isDoctorPremierLocked}
            pendingRequestsByDate={pendingRequestsByDate}
            onEditRow={(row) => setEditingDateKey(row.dateKey)}
            onViewDayLog={handleViewDayLog}
            onOpenPendingTab={() => setActiveTab('requests')}
            logCountByDate={logCountByDate}
          />
        )}

        {activeTab === 'requests' && (
          <PendingRequestsTab
            requests={shiftRequests}
            isMaster={isMaster}
            liveDoctorByDate={liveDoctorByDate}
            onOpenMasterLogin={() => setMasterModalOpen(true)}
            onApprove={handleApproveRequest}
            onReject={handleRejectRequest}
          />
        )}

        {activeTab === 'logs' && (
          <ChangeLogPage
            logs={logScope === 'ALL' ? allLogs : monthLogs}
            scope={logScope}
            onChangeScope={(s) => {
              setLogScope(s);
              if (s === 'ALL') setLogDateFilter(null);
            }}
            monthLabel={thaiMonthLabel}
            dateFilter={logDateFilter}
            onClearDateFilter={() => setLogDateFilter(null)}
          />
        )}

        {activeTab === 'rules' && (
          <FixedRulesTab
            rules={rules}
            isMaster={isMaster}
            onOpenMasterLogin={() => setMasterModalOpen(true)}
            onSaveRules={async (updated) => {
              await storageService.saveFixedRules(updated);
              refreshPremierActivity();
              showToast('บันทึกตาราง Fix และรายชื่อแพทย์เรียบร้อย');
            }}
          />
        )}
      </main>

      {/* Edit / Request Shift Modal */}
      <EditShiftModal
        row={editingRow}
        currentYear={year}
        currentMonthIndex0={monthIndex0}
        currentMonthRows={rows}
        rules={rules}
        isMaster={isMaster}
        isPremierLocked={isDoctorPremierLocked}
        masterProfile={masterProfile}
        allPendingRequestsByDate={pendingRequestsByDate}
        regularDoctors={knownDoctors.regular}
        partTimeDoctors={knownDoctors.partTime}
        onClose={() => setEditingDateKey(null)}
        onOpenPendingTab={() => {
          setEditingDateKey(null);
          setActiveTab('requests');
        }}
        onSaveReplace={handleSaveShift}
        onSaveSwap={handleSaveSwap}
      />

      {/* Master Authentication Modal */}
      <MasterAuthModal
        open={masterModalOpen}
        master={masterProfile}
        onClose={() => setMasterModalOpen(false)}
        onSuccess={(msg) => showToast(msg)}
      />

      {/* Safe-Area Mobile Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl sm:right-4 sm:left-auto sm:max-w-md ${
            toast.variant === 'error' ? 'bg-rose-700' : 'bg-slate-900'
          }`}
        >
          {toast.variant === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-200" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
