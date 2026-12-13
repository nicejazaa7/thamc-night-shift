import {
  ArrowLeftRight,
  CalendarHeart,
  Clock,
  Edit3,
  History,
  Loader2,
  Lock,
} from 'lucide-react';
import { WEEKDAY_THAI_SHORT } from '../data/defaultRules';
import type { ScheduleDayRow, ShiftChangeRequest } from '../types/schedule';
import { formatThaiDateShort } from '../utils/scheduleEngine';

interface ScheduleTableProps {
  rows: ScheduleDayRow[];
  regularDoctors: string[];
  isMaster: boolean;
  isLoading: boolean;
  isPremierLocked: boolean;
  pendingRequestsByDate: Record<string, ShiftChangeRequest[]>;
  onEditRow: (row: ScheduleDayRow) => void;
  onViewDayLog: (dateKey: string) => void;
  onOpenPendingTab: () => void;
  logCountByDate: Record<string, number>;
}

export function ScheduleTable({
  rows,
  regularDoctors,
  isMaster,
  isLoading,
  isPremierLocked,
  pendingRequestsByDate,
  onEditRow,
  onViewDayLog,
  onOpenPendingTab,
  logCountByDate,
}: ScheduleTableProps) {
  const regularSet = new Set(regularDoctors);
  const modifiedCount = rows.filter((r) => r.isModified).length;
  const holidayCount = rows.filter((r) => r.isHoliday).length;
  const monthPendingIds = new Set<string>();
  for (const r of rows) {
    for (const req of pendingRequestsByDate[r.dateKey] ?? []) {
      monthPendingIds.add(req.id);
    }
  }
  const monthPendingCount = monthPendingIds.size;
  const actionLabel = isMaster ? 'เปลี่ยนเวร' : 'ขอเปลี่ยนเวร';

  const formatPendingPill = (req: ShiftChangeRequest, dateKey: string) => {
    if (req.requestType === 'swap' && req.swapTarget) {
      if (dateKey === req.dateKey) {
        return `รอแลกเวร → ${req.requestedDoctor} (คู่กับ ${formatThaiDateShort(req.swapTarget.dateKey)})`;
      }
      return `รอแลกเวร → ${req.swapTarget.requestedDoctor} (คู่กับ ${formatThaiDateShort(req.dateKey)})`;
    }
    return `รออนุมัติ → ${req.requestedDoctor} (โดย ${req.editorName})`;
  };

  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
      {/* Header & Day-Type Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-3.5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-slate-800">
            ทั้งหมด {rows.length} เวร
          </span>
          {isLoading && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              <Loader2 className="h-3 w-3 animate-spin" />
              กำลังซิงก์ข้อมูล...
            </span>
          )}
          {holidayCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
              <CalendarHeart className="h-3 w-3" />
              วันหยุดนักขัตฤกษ์ {holidayCount} วัน
            </span>
          )}
          {modifiedCount > 0 && (
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-blue-200/70">
              เปลี่ยนเวรแล้ว {modifiedCount} วัน
            </span>
          )}
          {monthPendingCount > 0 && (
            <button
              type="button"
              onClick={onOpenPendingTab}
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
            >
              <Clock className="h-3 w-3" />
              รออนุมัติ {monthPendingCount} รายการ
            </button>
          )}
        </div>

        {/* Compact Weekday / Weekend / Holiday Legend */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            Weekday
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            Weekend
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            Holiday
          </span>
        </div>
      </div>

      {/* Desktop Table */}
      <div className={`hidden overflow-x-auto sm:block ${isLoading ? 'opacity-65' : ''}`}>
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <th className="py-3 pl-5 pr-3">วันที่</th>
              <th className="px-3 py-3">วัน / ประเภทวัน</th>
              <th className="px-3 py-3 text-center">Wk</th>
              <th className="px-3 py-3">แพทย์ผู้อยู่เวร</th>
              <th className="px-3 py-3">สถานะ</th>
              <th className="py-3 pl-3 pr-5 text-right">ดำเนินการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => {
              const isPartTime = !regularSet.has(row.currentDoctor);
              const dayLogs = logCountByDate[row.dateKey] ?? 0;
              const dayPending = pendingRequestsByDate[row.dateKey] ?? [];

              const rowBg = row.isHoliday
                ? 'bg-rose-50/60 hover:bg-rose-50'
                : row.isWeekend
                ? 'bg-amber-50/45 hover:bg-amber-50/80'
                : 'bg-white hover:bg-slate-50/80';

              return (
                <tr key={row.dateKey} className={`transition-colors ${rowBg}`}>
                  <td className="py-3 pl-5 pr-3 font-semibold text-slate-800 tabular-nums">
                    {row.dayOfMonth}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                          row.isHoliday
                            ? 'bg-rose-100 text-rose-800'
                            : row.isWeekend
                            ? 'bg-amber-100/90 text-amber-900'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {row.weekdayFull} ({WEEKDAY_THAI_SHORT[row.weekdayKey]})
                      </span>

                      {row.dayType === 'holiday' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow-2xs">
                          Holiday
                        </span>
                      )}
                      {row.dayType === 'weekend' && (
                        <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                          Weekend
                        </span>
                      )}
                    </div>
                    {row.holidayName && (
                      <div className="mt-1 text-xs font-medium text-rose-700">
                        {row.holidayName}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-center text-xs font-medium text-slate-400">
                    {row.occurrence}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {row.currentDoctor}
                      </span>
                      {isPartTime && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                          Part-time
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs">
                    <div className="space-y-1">
                      {row.isModified ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 font-medium text-blue-700 ring-1 ring-blue-200/70">
                            เปลี่ยนจาก {row.fixedDoctor}
                          </span>
                          {row.override && (
                            <div className="text-[11px] text-slate-500">
                              โดย {row.override.updatedBy} (ว.{row.override.medicalLicense})
                            </div>
                          )}
                          {row.override?.note && (
                            <div className="max-w-xs truncate text-[11px] text-slate-500" title={row.override.note}>
                              หมายเหตุ: {row.override.note}
                            </div>
                          )}
                        </div>
                      ) : dayPending.length === 0 ? (
                        <span className="text-slate-400">ตาราง Fix</span>
                      ) : null}

                      {dayPending.map((req) => {
                        const isSwapReq = req.requestType === 'swap' && Boolean(req.swapTarget);
                        return (
                          <button
                            key={req.id}
                            type="button"
                            onClick={onOpenPendingTab}
                            className={`inline-flex max-w-xs items-center gap-1 rounded-md px-2 py-0.5 text-left font-medium ring-1 transition ${
                              isSwapReq
                                ? 'bg-violet-50 text-violet-900 ring-violet-200 hover:bg-violet-100'
                                : 'bg-amber-50 text-amber-900 ring-amber-200 hover:bg-amber-100'
                            }`}
                          >
                            {isSwapReq ? (
                              <ArrowLeftRight className="h-3 w-3 shrink-0 text-violet-600" />
                            ) : (
                              <Clock className="h-3 w-3 shrink-0 text-amber-600" />
                            )}
                            <span className="truncate">
                              {formatPendingPill(req, row.dateKey)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {dayLogs > 0 && (
                        <button
                          type="button"
                          onClick={() => onViewDayLog(row.dateKey)}
                          title={`ดูประวัติการแก้ไขวันนี้ (${dayLogs} รายการ)`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>{dayLogs}</span>
                        </button>
                      )}
                      {!isMaster && isPremierLocked ? (
                        <button
                          type="button"
                          disabled
                          title="Master กำลังเปิดโหมด Premier ปิดรับคำขอชั่วคราว"
                          className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 opacity-75"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          ปิดรับชั่วคราว
                        </button>
                      ) : !isMaster && dayPending.length > 0 ? (
                        <button
                          type="button"
                          onClick={onOpenPendingTab}
                          title="มีคำขอรออนุมัติอยู่แล้ว กรุณาให้ Master พิจารณาก่อน"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          รออนุมัติ
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onEditRow(row)}
                          disabled={isLoading}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-blue-700 disabled:opacity-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          {actionLabel}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Card Layout (Optimized for iPhone & Android) */}
      <div className={`divide-y divide-slate-100 sm:hidden ${isLoading ? 'opacity-65' : ''}`}>
        {rows.map((row) => {
          const isPartTime = !regularSet.has(row.currentDoctor);
          const dayLogs = logCountByDate[row.dateKey] ?? 0;
          const dayPending = pendingRequestsByDate[row.dateKey] ?? [];

          const cardBg = row.isHoliday
            ? 'bg-rose-50/70'
            : row.isWeekend
            ? 'bg-amber-50/55'
            : 'bg-white';

          return (
            <div
              key={row.dateKey}
              className={`flex items-center justify-between gap-3 px-4 py-3.5 ${cardBg}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="min-w-6 text-base font-bold text-slate-900 tabular-nums">
                    {row.dayOfMonth}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                      row.isHoliday
                        ? 'bg-rose-100 text-rose-800'
                        : row.isWeekend
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {row.weekdayThai}
                  </span>
                  {row.dayType === 'holiday' && (
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Holiday
                    </span>
                  )}
                  {row.dayType === 'weekend' && (
                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                      Weekend
                    </span>
                  )}
                </div>

                {row.holidayName && (
                  <p className="mt-1 text-xs font-medium text-rose-700">
                    {row.holidayName}
                  </p>
                )}

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[15px] font-semibold text-slate-900">
                    {row.currentDoctor}
                  </span>
                  {isPartTime && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                      Part-time
                    </span>
                  )}
                </div>

                {row.isModified && (
                  <div className="mt-0.5 space-y-0.5">
                    <p className="text-xs text-blue-700">
                      เดิม: {row.fixedDoctor}
                      {row.override ? ` • โดย ${row.override.updatedBy}` : ''}
                    </p>
                    {row.override?.note && (
                      <p className="truncate text-[11px] text-slate-500">
                        หมายเหตุ: {row.override.note}
                      </p>
                    )}
                  </div>
                )}

                {dayPending.length > 0 && (
                  <div className="mt-1.5 flex flex-col items-start gap-1">
                    {dayPending.map((req) => {
                      const isSwapReq = req.requestType === 'swap' && Boolean(req.swapTarget);
                      return (
                        <button
                          key={req.id}
                          type="button"
                          onClick={onOpenPendingTab}
                          className={`inline-flex max-w-full items-center gap-1 rounded-lg px-2 py-1 text-left text-[11px] font-semibold ring-1 active:scale-[0.98] ${
                            isSwapReq
                              ? 'bg-violet-50 text-violet-900 ring-violet-200'
                              : 'bg-amber-50 text-amber-900 ring-amber-200'
                          }`}
                        >
                          {isSwapReq ? (
                            <ArrowLeftRight className="h-3 w-3 shrink-0 text-violet-600" />
                          ) : (
                            <Clock className="h-3 w-3 shrink-0 text-amber-600" />
                          )}
                          <span className="truncate">
                            {formatPendingPill(req, row.dateKey)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {dayLogs > 0 && (
                  <button
                    type="button"
                    onClick={() => onViewDayLog(row.dateKey)}
                    className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 active:scale-95"
                    aria-label={`ดูประวัติ (${dayLogs} รายการ)`}
                  >
                    <History className="h-4 w-4" />
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                      {dayLogs}
                    </span>
                  </button>
                )}
                {!isMaster && isPremierLocked ? (
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[44px] cursor-not-allowed items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 opacity-75"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    ปิดรับชั่วคราว
                  </button>
                ) : !isMaster && dayPending.length > 0 ? (
                  <button
                    type="button"
                    onClick={onOpenPendingTab}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 active:scale-95"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    รออนุมัติ
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onEditRow(row)}
                    disabled={isLoading}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-2xs active:scale-95 active:bg-blue-700 disabled:opacity-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {actionLabel}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
