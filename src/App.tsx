import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  HardDrive,
  History,
  Settings2,
  Stethoscope,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { DEFAULT_FIXED_RULES } from './data/defaultRules';
import type {
  ChangeLogEntry,
  FixedRulesConfig,
  ScheduleDayRow,
  ShiftOverride,
} from './types/schedule';
import {
  buildMonthRows,
  computeDoctorCounts,
  formatEnMonthYear,
  formatMonthKey,
  formatThaiMonthYear,
  getAllKnownDoctors,
  getDefaultTargetMonth,
  shiftMonth,
} from './utils/scheduleEngine';
import { storageService } from './services/storageService';
import { ScheduleTable } from './components/ScheduleTable';
import { EditShiftModal } from './components/EditShiftModal';
import { ChangeLogPage } from './components/ChangeLogPage';
import { FixedRulesTab } from './components/FixedRulesTab';

type TabKey = 'schedule' | 'logs' | 'rules';

export function App() {
  const initialTarget = useMemo(() => getDefaultTargetMonth(), []);
  const [year, setYear] = useState(initialTarget.year);
  const [monthIndex0, setMonthIndex0] = useState(initialTarget.monthIndex0);
  const [activeTab, setActiveTab] = useState<TabKey>('schedule');

  const [rules, setRules] = useState<FixedRulesConfig>(DEFAULT_FIXED_RULES);
  const [overrides, setOverrides] = useState<Record<string, ShiftOverride>>({});
  const [monthLogs, setMonthLogs] = useState<ChangeLogEntry[]>([]);
  const [allLogs, setAllLogs] = useState<ChangeLogEntry[]>([]);
  const [logScope, setLogScope] = useState<'MONTH' | 'ALL'>('MONTH');
  const [logDateFilter, setLogDateFilter] = useState<string | null>(null);

  const [editingRow, setEditingRow] = useState<ScheduleDayRow | null>(null);
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const monthKey = useMemo(() => formatMonthKey(year, monthIndex0), [year, monthIndex0]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  };

  // Subscribe to Fixed Rules
  useEffect(() => {
    const unsub = storageService.subscribeFixedRules(
      (data) => {
        setRules(data);
        setSyncError(null);
      },
      (err) => setSyncError(err.message)
    );
    return unsub;
  }, []);

  // Subscribe to current month's overrides
  useEffect(() => {
    const unsub = storageService.subscribeMonthOverrides(
      monthKey,
      (data) => {
        setOverrides(data);
        setSyncError(null);
      },
      (err) => setSyncError(err.message)
    );
    return unsub;
  }, [monthKey]);

  // Subscribe to current month's change logs
  useEffect(() => {
    const unsub = storageService.subscribeChangeLogs(
      monthKey,
      (data) => setMonthLogs(data),
      (err) => setSyncError(err.message)
    );
    return unsub;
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

  const doctorCounts = useMemo(
    () => computeDoctorCounts(rows, rules),
    [rows, rules]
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

  const handleStepMonth = (delta: number) => {
    const next = shiftMonth(year, monthIndex0, delta);
    setYear(next.year);
    setMonthIndex0(next.monthIndex0);
    setSelectedDoctorFilter(null);
    setLogDateFilter(null);
  };

  const handleJumpNextMonth = () => {
    const now = new Date();
    const next = shiftMonth(now.getFullYear(), now.getMonth(), 1);
    setYear(next.year);
    setMonthIndex0(next.monthIndex0);
    setSelectedDoctorFilter(null);
    setLogDateFilter(null);
  };

  const handleSaveShift = async (payload: {
    newDoctor: string;
    editorName: string;
    medicalLicense: string;
    note?: string;
  }) => {
    if (!editingRow) return;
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
    showToast(
      `บันทึกการเปลี่ยนเวรวันที่ ${editingRow.dayOfMonth} เป็น ${payload.newDoctor} เรียบร้อย`
    );
  };

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      const { downloadScheduleExcel } = await import('./utils/excelExport');
      const filename = await downloadScheduleExcel({ year, monthIndex0, rows });
      showToast(`ส่งออกไฟล์ ${filename} เรียบร้อย`);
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

  return (
    <div className="min-h-screen bg-slate-50 pb-14">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="h-1 w-full bg-gradient-to-r from-[#1B365D] via-[#B91C1C] to-[#D97706]" />
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B365D] text-white shadow-xs">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                THAMC Night Shift
              </h1>
              <p className="text-xs text-slate-500">
                ตารางเวรแพทย์อายุรกรรม ศูนย์การแพทย์ธรรมศาสตร์ (IPD 18.00–07.00 น.)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Sync Status Pill */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                storageService.mode === 'firebase'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
              }`}
            >
              {storageService.mode === 'firebase' ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  Live Sync
                </>
              ) : (
                <>
                  <HardDrive className="h-3.5 w-3.5" />
                  Local Mode
                </>
              )}
            </span>

            {/* Export Button */}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              {exporting ? 'กำลังสร้างไฟล์...' : 'Export .xlsx'}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-6xl items-center gap-1 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('schedule')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
              activeTab === 'schedule'
                ? 'border-[#1B365D] text-[#1B365D]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <CalendarDays className="h-4 w-4" />
            ตารางเวร
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
              activeTab === 'logs'
                ? 'border-[#1B365D] text-[#1B365D]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="h-4 w-4" />
            ประวัติการเปลี่ยนเวร
            {monthLogs.length > 0 && (
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-700">
                {monthLogs.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
              activeTab === 'rules'
                ? 'border-[#1B365D] text-[#1B365D]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Settings2 className="h-4 w-4" />
            ตาราง Fix
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl space-y-5 px-4 pt-6 sm:px-6">
        {syncError && (
          <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">ไม่สามารถเชื่อมต่อฐานข้อมูล Firebase Firestore ได้</p>
              <p className="mt-0.5 text-xs text-amber-800">{syncError}</p>
            </div>
          </div>
        )}

        {/* Month Selector Bar (visible on schedule & logs tabs) */}
        {activeTab !== 'rules' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3.5 shadow-xs ring-1 ring-slate-200">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100"
                aria-label="เดือนก่อนหน้า"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="min-w-44 text-center sm:min-w-56">
                <div className="text-base font-bold text-slate-900 sm:text-lg">
                  {thaiMonthLabel}
                </div>
                <div className="text-xs text-slate-500">{enMonthLabel}</div>
              </div>
              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100"
                aria-label="เดือนถัดไป"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleJumpNextMonth}
              className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-200"
            >
              ไปที่เดือนถัดไป (ส่งเลขา)
            </button>
          </div>
        )}

        {/* Active View */}
        {activeTab === 'schedule' && (
          <ScheduleTable
            rows={rows}
            doctorCounts={doctorCounts}
            regularDoctors={rules.regularDoctors}
            selectedDoctorFilter={selectedDoctorFilter}
            onSelectDoctorFilter={setSelectedDoctorFilter}
            onEditRow={(row) => setEditingRow(row)}
            onViewDayLog={handleViewDayLog}
            logCountByDate={logCountByDate}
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
            onSaveRules={async (updated) => {
              await storageService.saveFixedRules(updated);
              showToast('บันทึกตาราง Fix และรายชื่อแพทย์เรียบร้อย');
            }}
          />
        )}
      </main>

      {/* Edit Modal */}
      <EditShiftModal
        row={editingRow}
        regularDoctors={knownDoctors.regular}
        partTimeDoctors={knownDoctors.partTime}
        onClose={() => setEditingRow(null)}
        onSave={handleSaveShift}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
