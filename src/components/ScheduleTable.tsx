import { Edit3, History, FilterX, Users } from 'lucide-react';
import { WEEKDAY_THAI_SHORT } from '../data/defaultRules';
import type { DoctorShiftCount, ScheduleDayRow } from '../types/schedule';

interface ScheduleTableProps {
  rows: ScheduleDayRow[];
  doctorCounts: DoctorShiftCount[];
  regularDoctors: string[];
  selectedDoctorFilter: string | null;
  onSelectDoctorFilter: (doctor: string | null) => void;
  onEditRow: (row: ScheduleDayRow) => void;
  onViewDayLog: (dateKey: string) => void;
  logCountByDate: Record<string, number>;
}

export function ScheduleTable({
  rows,
  doctorCounts,
  regularDoctors,
  selectedDoctorFilter,
  onSelectDoctorFilter,
  onEditRow,
  onViewDayLog,
  logCountByDate,
}: ScheduleTableProps) {
  const regularSet = new Set(regularDoctors);
  const visibleRows = selectedDoctorFilter
    ? rows.filter((r) => r.currentDoctor === selectedDoctorFilter)
    : rows;

  const modifiedCount = rows.filter((r) => r.isModified).length;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Main Schedule Table */}
      <div className="lg:col-span-8 xl:col-span-9">
        <div className="overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <div className="flex items-center gap-2.5 text-sm">
              <span className="font-semibold text-slate-800">
                ทั้งหมด {rows.length} เวร
              </span>
              {modifiedCount > 0 && (
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-blue-200/70">
                  เปลี่ยนเวรแล้ว {modifiedCount} วัน
                </span>
              )}
            </div>

            {selectedDoctorFilter && (
              <button
                type="button"
                onClick={() => onSelectDoctorFilter(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                <FilterX className="h-3.5 w-3.5" />
                กำลังกรอง: {selectedDoctorFilter} (ล้าง)
              </button>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="py-3 pl-5 pr-3">วันที่</th>
                  <th className="px-3 py-3">วัน</th>
                  <th className="px-3 py-3 text-center">Wk</th>
                  <th className="px-3 py-3">แพทย์ผู้อยู่เวร</th>
                  <th className="px-3 py-3">สถานะ</th>
                  <th className="py-3 pl-3 pr-5 text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRows.map((row) => {
                  const isPartTime = !regularSet.has(row.currentDoctor);
                  const dayLogs = logCountByDate[row.dateKey] ?? 0;

                  return (
                    <tr
                      key={row.dateKey}
                      className={`transition-colors ${
                        row.isWeekend
                          ? 'bg-amber-50/45 hover:bg-amber-50/80'
                          : 'bg-white hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 pl-5 pr-3 font-semibold text-slate-800 tabular-nums">
                        {row.dayOfMonth}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                            row.weekdayKey === 'Sun'
                              ? 'bg-rose-100/80 text-rose-800'
                              : row.weekdayKey === 'Sat'
                              ? 'bg-amber-100/90 text-amber-900'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {row.weekdayFull} ({WEEKDAY_THAI_SHORT[row.weekdayKey]})
                        </span>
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
                          </div>
                        ) : (
                          <span className="text-slate-400">ตาราง Fix</span>
                        )}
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
                          <button
                            type="button"
                            onClick={() => onEditRow(row)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-blue-700"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            เปลี่ยนเวร
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Layout */}
          <div className="divide-y divide-slate-100 sm:hidden">
            {visibleRows.map((row) => {
              const isPartTime = !regularSet.has(row.currentDoctor);
              const dayLogs = logCountByDate[row.dateKey] ?? 0;

              return (
                <div
                  key={row.dateKey}
                  className={`flex items-center justify-between gap-3 px-4 py-3.5 ${
                    row.isWeekend ? 'bg-amber-50/50' : 'bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-slate-900 tabular-nums">
                        {row.dayOfMonth}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${
                          row.weekdayKey === 'Sun'
                            ? 'bg-rose-100 text-rose-800'
                            : row.weekdayKey === 'Sat'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {row.weekdayThai}
                      </span>
                      <span className="text-[11px] text-slate-400">Wk {row.occurrence}</span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900">
                        {row.currentDoctor}
                      </span>
                      {isPartTime && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                          Part-time
                        </span>
                      )}
                    </div>

                    {row.isModified && (
                      <p className="mt-0.5 text-[11px] text-blue-700">
                        เดิม: {row.fixedDoctor}
                        {row.override ? ` • แก้โดย ${row.override.updatedBy}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {dayLogs > 0 && (
                      <button
                        type="button"
                        onClick={() => onViewDayLog(row.dateKey)}
                        className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600"
                        aria-label="ดูประวัติ"
                      >
                        <History className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditRow(row)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      เปลี่ยน
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sidebar: Shift Summary per Doctor */}
      <aside className="lg:col-span-4 xl:col-span-3">
        <div className="sticky top-20 rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="h-4 w-4 shrink-0 text-blue-600" />
              <span>สรุปจำนวนเวรเดือนนี้</span>
            </h3>
            <span className="shrink-0 whitespace-nowrap text-xs text-slate-400">
              คลิกเพื่อกรอง
            </span>
          </div>

          <div className="mt-3.5 space-y-1.5">
            {doctorCounts.map((item) => {
              const active = selectedDoctorFilter === item.doctor;
              return (
                <button
                  key={item.doctor}
                  type="button"
                  onClick={() =>
                    onSelectDoctorFilter(active ? null : item.doctor)
                  }
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-50/80 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate font-medium">
                    <span className="truncate">{item.doctor}</span>
                    {item.isPartTime && (
                      <span
                        className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        PT
                      </span>
                    )}
                  </span>
                  <span
                    className={`ml-2 shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200'
                    }`}
                  >
                    {item.count} เวร
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
