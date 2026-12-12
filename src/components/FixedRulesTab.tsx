import { useState } from 'react';
import { Calendar, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  DEFAULT_FIXED_RULES,
  WEEKDAY_KEYS,
  WEEKDAY_THAI_SHORT,
} from '../data/defaultRules';
import type { FixedRulesConfig, FixedScheduleMatrix, WeekdayKey } from '../types/schedule';

interface FixedRulesTabProps {
  rules: FixedRulesConfig;
  onSaveRules: (rules: FixedRulesConfig) => Promise<void>;
}

const WEEKS: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

export function FixedRulesTab({ rules, onSaveRules }: FixedRulesTabProps) {
  const [editing, setEditing] = useState(false);
  const [draftMatrix, setDraftMatrix] = useState<FixedScheduleMatrix>(rules.matrix);
  const [draftPartTime, setDraftPartTime] = useState<string[]>(rules.partTimeDoctors);
  const [newPartTimeName, setNewPartTimeName] = useState('');
  const [tuesdaySplitDay15, setTuesdaySplitDay15] = useState(rules.tuesdaySplitDay15);
  const [saving, setSaving] = useState(false);

  const startEdit = () => {
    setDraftMatrix(JSON.parse(JSON.stringify(rules.matrix)));
    setDraftPartTime([...rules.partTimeDoctors]);
    setTuesdaySplitDay15(rules.tuesdaySplitDay15);
    setEditing(true);
  };

  const handleCellChange = (week: 1 | 2 | 3 | 4 | 5, day: WeekdayKey, value: string) => {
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
    setSaving(true);
    try {
      // Collect regular doctors from the updated matrix
      const matrixDocs = new Set<string>();
      for (const w of WEEKS) {
        for (const d of WEEKDAY_KEYS) {
          const v = draftMatrix[w][d].trim();
          if (v) matrixDocs.add(v);
        }
      }
      await onSaveRules({
        matrix: draftMatrix,
        regularDoctors: Array.from(matrixDocs),
        partTimeDoctors: draftPartTime,
        tuesdaySplitDay15,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setSaving(true);
    try {
      await onSaveRules(DEFAULT_FIXED_RULES);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const activeMatrix = editing ? draftMatrix : rules.matrix;
  const activePartTime = editing ? draftPartTime : rules.partTimeDoctors;
  const activeTueRule = editing ? tuesdaySplitDay15 : rules.tuesdaySplitDay15;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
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

          <div className="flex items-center gap-2">
            {editing ? (
              <>
                <button
                  type="button"
                  onClick={handleResetDefault}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  คืนค่า Dec 26
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  disabled={saving}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'กำลังบันทึก...' : 'บันทึกตาราง Fix'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={startEdit}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                แก้ไขตาราง Fix / รายชื่อ
              </button>
            )}
          </div>
        </div>

        {/* Matrix table */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-center text-sm">
            <thead>
              <tr className="bg-slate-100 text-xs font-semibold text-slate-600">
                <th className="rounded-tl-xl px-3 py-2.5">Week</th>
                {WEEKDAY_KEYS.map((day, idx) => (
                  <th
                    key={day}
                    className={`px-3 py-2.5 ${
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
                  <td className="bg-slate-50/70 px-3 py-2.5 font-bold text-slate-600">
                    {wk}
                  </td>
                  {WEEKDAY_KEYS.map((day) => (
                    <td key={day} className="px-2 py-2">
                      {editing ? (
                        <input
                          type="text"
                          value={activeMatrix[wk][day]}
                          onChange={(e) => handleCellChange(wk, day, e.target.value)}
                          className="w-full min-w-20 rounded-lg border border-slate-300 px-2 py-1 text-center text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      ) : (
                        <span className="font-medium text-slate-800">
                          {activeMatrix[wk][day]}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Tuesday <= 15 rule note */}
        <div className="mt-4 flex items-center justify-between rounded-xl bg-blue-50/70 px-4 py-3 text-xs text-blue-900 ring-1 ring-blue-100">
          <div>
            <span className="font-semibold">เงื่อนไขพิเศษวันอังคาร (Tuesday Rule):</span>{' '}
            วันที่ 1–15 → <strong>{activeMatrix[1].Tue}</strong> • หลังวันที่ 15 (16–31) →{' '}
            <strong>{activeMatrix[3].Tue}</strong>
          </div>
          {editing && (
            <label className="ml-3 inline-flex cursor-pointer items-center gap-1.5 font-semibold">
              <input
                type="checkbox"
                checked={tuesdaySplitDay15}
                onChange={(e) => setTuesdaySplitDay15(e.target.checked)}
                className="h-4 w-4 rounded accent-blue-600"
              />
              เปิดใช้งาน
            </label>
          )}
          {!editing && (
            <span className="ml-3 shrink-0 whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-0.5 font-semibold text-blue-800">
              {activeTueRule ? 'เปิดใช้งาน' : 'ปิด'}
            </span>
          )}
        </div>
      </div>

      {/* Part-time Doctors Roster */}
      <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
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
              {editing && (
                <button
                  type="button"
                  onClick={() =>
                    setDraftPartTime((prev) => prev.filter((item) => item !== name))
                  }
                  className="text-emerald-600 hover:text-rose-600"
                  aria-label={`Remove ${name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </span>
          ))}
        </div>

        {editing && (
          <div className="mt-3 flex max-w-sm gap-2">
            <input
              type="text"
              value={newPartTimeName}
              onChange={(e) => setNewPartTimeName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddPartTime();
                }
              }}
              placeholder="เพิ่มชื่อแพทย์ Part-time..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddPartTime}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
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
