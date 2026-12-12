import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSearch,
  FilterX,
  History,
  Shield,
} from 'lucide-react';
import { WEEKDAY_THAI } from '../data/defaultRules';
import type { ChangeLogEntry } from '../types/schedule';
import {
  formatBangkokTimestamp,
  formatThaiDate,
  formatThaiDateShort,
} from '../utils/scheduleEngine';

interface ChangeLogPageProps {
  logs: ChangeLogEntry[];
  scope: 'MONTH' | 'ALL';
  onChangeScope: (scope: 'MONTH' | 'ALL') => void;
  monthLabel: string;
  dateFilter: string | null;
  onClearDateFilter: () => void;
}

export function ChangeLogPage({
  logs,
  scope,
  onChangeScope,
  monthLabel,
  dateFilter,
  onClearDateFilter,
}: ChangeLogPageProps) {
  const [search, setSearch] = useState('');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (dateFilter && entry.dateKey !== dateFilter) return false;
      if (!q) return true;
      return (
        entry.previousDoctor.toLowerCase().includes(q) ||
        entry.newDoctor.toLowerCase().includes(q) ||
        entry.editorName.toLowerCase().includes(q) ||
        entry.medicalLicense.includes(q) ||
        entry.dateKey.includes(q) ||
        (entry.swapWithDateKey?.includes(q) ?? false) ||
        (entry.note?.toLowerCase().includes(q) ?? false) ||
        (entry.approvedBy?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [logs, dateFilter, search]);

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onChangeScope('MONTH')}
              className={`min-h-[40px] rounded-lg px-3 py-1.5 transition ${
                scope === 'MONTH'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              เดือน {monthLabel}
            </button>
            <button
              type="button"
              onClick={() => onChangeScope('ALL')}
              className={`min-h-[40px] rounded-lg px-3 py-1.5 transition ${
                scope === 'ALL'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ทุกเดือน (ล่าสุด)
            </button>
          </div>

          {dateFilter && (
            <button
              type="button"
              onClick={onClearDateFilter}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100"
            >
              <FilterX className="h-3.5 w-3.5" />
              เฉพาะวันที่ {formatThaiDate(dateFilter)} (ล้างตัวกรอง)
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-72">
          <FileSearch className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อแพทย์, ผู้แก้ไข, เลข ว...."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-base text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
          />
        </div>
      </div>

      {/* Log List */}
      <div className="overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <History className="h-4 w-4 text-blue-600" />
            ประวัติการเปลี่ยนเวร ({filteredLogs.length} รายการ)
          </h2>
          <span className="text-xs text-slate-400">เรียงจากล่าสุดไปเก่าสุด</span>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <History className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">
              ยังไม่มีประวัติการเปลี่ยนเวรในช่วงที่เลือก
            </p>
            <p className="mt-1 text-xs text-slate-400">
              เมื่อมีการยืนยันการเปลี่ยนเวร ระบบจะบันทึกชื่อผู้แจ้ง เลขที่ใบประกอบวิชาชีพ และผู้อนุมัติที่นี่โดยอัตโนมัติ
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredLogs.map((entry) => {
              const isReset = entry.newDoctor === entry.fixedDoctor;
              return (
                <div
                  key={entry.id}
                  className="flex flex-col justify-between gap-3 px-4 py-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:px-5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                        วัน{WEEKDAY_THAI[entry.weekday]} {formatThaiDate(entry.dateKey)}
                      </span>
                      {isReset && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          คืนค่าตามตาราง Fix
                        </span>
                      )}
                      {entry.swapWithDateKey && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700 ring-1 ring-violet-200">
                          <ArrowLeftRight className="h-3 w-3" />
                          แลกเวรคู่กับ {formatThaiDateShort(entry.swapWithDateKey)}
                        </span>
                      )}
                      {entry.approvedBy && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                          <CheckCircle2 className="h-3 w-3" />
                          อนุมัติโดย {entry.approvedBy}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium text-slate-500 line-through">
                        {entry.previousDoctor}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-blue-500" />
                      <span className="font-bold text-slate-900">
                        {entry.newDoctor}
                      </span>
                      {entry.fixedDoctor !== entry.previousDoctor && (
                        <span className="text-xs text-slate-400">
                          (Fix เดิม: {entry.fixedDoctor})
                        </span>
                      )}
                    </div>

                    {entry.note && (
                      <p className="text-xs text-slate-600">
                        หมายเหตุ: {entry.note}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-start gap-1 text-xs sm:items-end">
                    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 font-medium text-blue-900 ring-1 ring-blue-100">
                      <Shield className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>{entry.editorName}</span>
                      <span className="font-mono text-blue-700">
                        (ว.{entry.medicalLicense})
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Clock className="h-3 w-3" />
                      {formatBangkokTimestamp(entry.createdAt)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
