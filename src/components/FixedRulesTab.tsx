import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_FIXED_RULES,
  WEEKDAY_KEYS,
  WEEKDAY_THAI_SHORT,
} from '../data/defaultRules';
import type { FixedRulesConfig, FixedScheduleMatrix, WeekdayKey } from '../types/schedule';
import { normalizeFixedRules } from '../utils/scheduleEngine';

interface FixedRulesTabProps {
  rules: FixedRulesConfig;
  isMaster: boolean;
  onOpenMasterLogin: () => void;
  onSaveRules: (rules: FixedRulesConfig) => Promise<void>;
}

const WEEKS: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

export function FixedRulesTab({
  rules,
  isMaster,
  onOpenMasterLogin,
  onSaveRules,
}: FixedRulesTabProps) {
  const [editing, setEditing] = useState(false);
  const [draftMatrix, setDraftMatrix] = useState<FixedScheduleMatrix>(rules.matrix);
  const [draftPartTime, setDraftPartTime] = useState<string[]>(rules.partTimeDoctors);
  const [newPartTimeName, setNewPartTimeName] = useState('');
  const [tuesdaySplitDay15, setTuesdaySplitDay15] = useState(rules.tuesdaySplitDay15);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isMaster) {
      setEditing(false);
      setConfirmingReset(false);
      setError(null);
    }
  }, [isMaster]);

  const startEdit = () => {
    setDraftMatrix(JSON.parse(JSON.stringify(rules.matrix)));
    setDraftPartTime([...rules.partTimeDoctors]);
    setTuesdaySplitDay15(rules.tuesdaySplitDay15);
    setConfirmingReset(false);
    setError(null);
    setEditing(true);
  };

  const handleCellChange = (week: 1 | 2 | 3 | 4 | 5, day: WeekdayKey, value: string) => {
    setError(null);
    setDraftMatrix((prev) => ({
      ...prev,
      [week]: {
        ...prev[week],
        [day]: value,
      },
    }));
  };

  const handleAddPartTime = () => {
    const cleaned = newPartTimeName.trim();
    if (!cleaned || draftPartTime.includes(cleaned)) return;
    setDraftPartTime((prev) => [...prev, cleaned]);
    setNewPartTimeName('');
  };

  const handleSave = async () => {
    setError(null);
    const normalized = normalizeFixedRules(
      draftMatrix,
      draftPartTime,
      tuesdaySplitDay15
    );
    if (!normalized.ok) {
      setError(normalized.error);
      return;
    }

    setSaving(true);
    try {
      await onSaveRules(normalized.rules);
      setEditing(false);
      setConfirmingReset(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกตาราง Fix ได้ กรุณาตรวจสอบสิทธิ์ Master หรือการเชื่อมต่อ'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setError(null);
    setSaving(true);
    try {
      await onSaveRules(DEFAULT_FIXED_RULES);
      setEditing(false);
      setConfirmingReset(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถคืนค่าเริ่มต้นได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setSaving(false);
    }
  };

  const isEditing = isMaster && editing;
  const activeMatrix = isEditing ? draftMatrix : rules.matrix;
  const activePartTime = isEditing ? draftPartTime : rules.partTimeDoctors;
  const activeTueRule = isEditing ? tuesdaySplitDay15 : rules.tuesdaySplitDay15;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-200 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Calendar className="h-4 w-4 text-blue-600" />
              ตารางเวรประจำ (Fixed Assignment Matrix)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              อ้างอิงจาก ThamC.Update.DEC.26 • IPD 18.00–07.00 น. (สัปดาห์ที่ 1–5 นับตามลำดับครั้งของวันนั้นในเดือน)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isMaster ? (
              <button
                type="button"
                onClick={onOpenMasterLogin}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95"
              >
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                <span>ดูได้อย่างเดียว • Master แก้ไข</span>
              </button>
            ) : isEditing ? (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(true)}
                  disabled={saving}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  คืนค่า Dec 26
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setConfirmingReset(false);
                    setError(null);
                  }}
                  disabled={saving}
                  className="min-h-[40px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'กำลังบันทึก...' : 'บันทึกตาราง Fix'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={startEdit}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95"
              >
                <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                แก้ไขตาราง Fix / รายชื่อ
              </button>
            )}
          </div>
        </div>

        {/* 2-step Reset Confirmation Banner */}
        {confirmingReset && isEditing && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl bg-rose-50 p-3.5 text-xs text-rose-900 ring-1 ring-rose-200 sm:flex-row sm:items-center">
            <p className="font-medium">
              ยืนยันการคืนค่าตาราง Fix และรายชื่อแพทย์ Part-time กลับเป็นค่าเริ่มต้น Dec 26 ใช่หรือไม่? (มีผลกับทุกคนทันที)
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                disabled={saving}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleResetDefault}
                disabled={saving}
                className="min-h-[40px] rounded-xl bg-rose-600 px-3.5 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {saving ? 'กำลังคืนค่า...' : 'ยืนยันคืนค่า'}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 ring-1 ring-rose-200 sm:text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Mobile scroll hint */}
        <p className="mt-3 text-[11px] text-slate-400 sm:hidden">
          เลื่อนซ้าย–ขวาเพื่อดูครบทุกวัน (คอลัมน์ Week ตรึงไว้ด้านซ้าย)
        </p>

        {/* Matrix table */}
        <div className="mt-2 overflow-x-auto sm:mt-4">
          <table className="w-full border-collapse text-center text-sm">
            <thead>
              <tr className="bg-slate-100 text-xs font-semibold text-slate-600">
                <th className="sticky left-0 z-10 rounded-tl-xl border-r border-slate-200 bg-slate-100 px-3 py-2.5">
                  Week
                </th>
                {WEEKDAY_KEYS.map((day, idx) => (
                  <th
                    key={day}
                    className={`whitespace-nowrap px-3 py-2.5 ${
                      idx === WEEKDAY_KEYS.length - 1 ? 'rounded-tr-xl' : ''
                    } ${day === 'Sun' || day === 'Sat' ? 'text-amber-800' : ''}`}
                  >
                    {day} ({WEEKDAY_THAI_SHORT[day]})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {WEEKS.map((wk) => (
                <tr key={wk} className="hover:bg-slate-50/60">
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-bold text-slate-600">
                    {wk}
                  </td>
                  {WEEKDAY_KEYS.map((day) => {
                    const isDerivedTue =
                      activeTueRule && day === 'Tue' && (wk === 2 || wk === 4 || wk === 5);
                    const displayedValue = isDerivedTue
                      ? wk === 2
                        ? activeMatrix[1].Tue
                        : activeMatrix[3].Tue
                      : activeMatrix[wk][day];

                    return (
                      <td key={day} className="px-2 py-2">
                        {isEditing ? (
                          isDerivedTue ? (
                            <div
                              className="min-w-24 rounded-lg border border-dashed border-blue-200 bg-blue-50/60 px-2 py-1.5 text-center text-xs text-blue-700"
                              title="กำหนดอัตโนมัติตามเงื่อนไขพิเศษวันอังคาร"
                            >
                              <div className="font-medium">{displayedValue || '-'}</div>
                              <div className="text-[10px] text-blue-500">
                                {wk === 2 ? 'ตาม Wk 1' : 'ตาม Wk 3'}
                              </div>
                            </div>
                          ) : (
                            <input
                              type="text"
                              maxLength={80}
                              value={activeMatrix[wk][day]}
                              onChange={(e) => handleCellChange(wk, day, e.target.value)}
                              className="w-full min-w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-center text-base font-medium text-slate-900 focus:border-blue-500 focus:outline-none sm:min-w-20 sm:py-1 sm:text-xs"
                            />
                          )
                        ) : (
                          <span className="whitespace-nowrap font-medium text-slate-800">
                            {displayedValue}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Tuesday <= 15 rule note */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50/70 px-4 py-3 text-xs text-blue-900 ring-1 ring-blue-100">
          <div>
            <span className="font-semibold">เงื่อนไขพิเศษวันอังคาร (Tuesday Rule):</span>{' '}
            วันที่ 1–15 → <strong>{activeMatrix[1].Tue}</strong> • หลังวันที่ 15 (16–31) →{' '}
            <strong>{activeMatrix[3].Tue}</strong>
          </div>
          {isEditing ? (
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap font-semibold">
              <input
                type="checkbox"
                checked={tuesdaySplitDay15}
                onChange={(e) => setTuesdaySplitDay15(e.target.checked)}
                className="h-4 w-4 rounded accent-blue-600"
              />
              เปิดใช้งาน
            </label>
          ) : (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-0.5 font-semibold text-blue-800">
              {activeTueRule ? 'เปิดใช้งาน' : 'ปิด'}
            </span>
          )}
        </div>
      </div>

      {/* Part-time Doctors Roster */}
      <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-200 sm:p-5">
        <h3 className="text-sm font-bold text-slate-900">
          รายชื่อแพทย์ Part-time (ตัวเลือกด่วนตอนเปลี่ยนเวร)
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          นอกเหนือจากรายชื่อนี้ แพทย์ยังคงสามารถพิมพ์ชื่อใหม่ได้เองโดยตรงในหน้าเปลี่ยนเวร
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {activePartTime.map((name) => (
            <span
              key={name}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200"
            >
              {name}
              {isEditing && (
                <button
                  type="button"
                  onClick={() =>
                    setDraftPartTime((prev) => prev.filter((item) => item !== name))
                  }
                  className="-mr-1 rounded-lg p-1.5 text-emerald-600 transition hover:bg-emerald-100 hover:text-rose-600"
                  aria-label={`ลบ ${name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </span>
          ))}
        </div>

        {isEditing && (
          <div className="mt-3 flex max-w-sm gap-2">
            <input
              type="text"
              maxLength={80}
              value={newPartTimeName}
              onChange={(e) => setNewPartTimeName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddPartTime();
                }
              }}
              placeholder="เพิ่มชื่อแพทย์ Part-time..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-base text-slate-900 focus:border-blue-500 focus:outline-none sm:py-1.5 sm:text-xs"
            />
            <button
              type="button"
              onClick={handleAddPartTime}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" />
              เพิ่ม
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
