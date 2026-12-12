import { useEffect, useMemo, useState } from 'react';
import { X, RotateCcw, CheckCircle2, AlertCircle, UserCheck, ShieldCheck } from 'lucide-react';
import type { ScheduleDayRow } from '../types/schedule';
import { formatThaiDate, isValidMedicalLicense } from '../utils/scheduleEngine';

interface EditShiftModalProps {
  row: ScheduleDayRow | null;
  regularDoctors: string[];
  partTimeDoctors: string[];
  onClose: () => void;
  onSave: (payload: {
    newDoctor: string;
    editorName: string;
    medicalLicense: string;
    note?: string;
  }) => Promise<void>;
}

export function EditShiftModal({
  row,
  regularDoctors,
  partTimeDoctors,
  onClose,
  onSave,
}: EditShiftModalProps) {
  const [newDoctor, setNewDoctor] = useState('');
  const [editorName, setEditorName] = useState('');
  const [medicalLicense, setMedicalLicense] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (row) {
      setNewDoctor('');
      setEditorName('');
      setMedicalLicense('');
      setNote('');
      setError(null);
      setSaving(false);
    }
  }, [row]);

  const query = newDoctor.trim().toLowerCase();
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

  if (!row) return null;

  const trimmedDoctor = newDoctor.trim();
  const isUnchanged = trimmedDoctor === row.currentDoctor;
  const licenseValid = isValidMedicalLicense(medicalLicense);

  const handleLicenseChange = (val: string) => {
    const digitsOnly = val.replace(/\D/g, '').slice(0, 5);
    setMedicalLicense(digitsOnly);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!trimmedDoctor) {
      setError('กรุณาระบุชื่อแพทย์ผู้อยู่เวรคนใหม่');
      return;
    }
    if (isUnchanged) {
      setError('ชื่อแพทย์ยังเหมือนเดิม กรุณาเลือกหรือพิมพ์ชื่อแพทย์คนใหม่');
      return;
    }
    if (!editorName.trim()) {
      setError('กรุณาระบุชื่อผู้ทำรายการ (Editor Name)');
      return;
    }
    if (!licenseValid) {
      setError('กรุณาระบุเลขที่ใบประกอบวิชาชีพเวชกรรมเป็นตัวเลข 5 หลัก');
      return;
    }

    try {
      setSaving(true);
      await onSave({
        newDoctor: trimmedDoctor,
        editorName: editorName.trim(),
        medicalLicense: medicalLicense.trim(),
        note: note.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-shift-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4">
          <div>
            <h2 id="edit-shift-title" className="text-lg font-bold text-slate-900">
              เปลี่ยนเวรแพทย์ (Edit Shift)
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              วัน{row.weekdayThai} ({row.weekdayFull}) • {formatThaiDate(row.dateKey)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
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

          {/* Step 1: Select or type new doctor */}
          <div>
            <div className="flex items-center justify-between">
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
              value={newDoctor}
              onChange={(e) => setNewDoctor(e.target.value)}
              placeholder="เลือกจากรายชื่อด้านล่าง หรือพิมพ์ชื่อแพทย์ Part-time ได้ทันที"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-900 shadow-2xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              autoFocus
            />

            {/* Quick pick chips */}
            <div className="mt-3 space-y-2.5">
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-500">
                  แพทย์ประจำ (Regular)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {filteredRegular.map((docName) => {
                    const selected = trimmedDoctor === docName;
                    return (
                      <button
                        key={docName}
                        type="button"
                        onClick={() => setNewDoctor(docName)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          selected
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {docName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-500">
                  แพทย์ Part-time (หรือพิมพ์ชื่อใหม่ในช่องด้านบนได้)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {filteredPartTime.map((docName) => {
                    const selected = trimmedDoctor === docName;
                    return (
                      <button
                        key={docName}
                        type="button"
                        onClick={() => setNewDoctor(docName)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          selected
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        {docName}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Step 2: Mandatory verification fields */}
          <div className="space-y-3.5 rounded-xl bg-blue-50/50 p-4 ring-1 ring-blue-100">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-900">
              <ShieldCheck className="h-4 w-4 text-blue-600" />
              ยืนยันตัวตนก่อนบันทึก (บันทึกลงประวัติการเปลี่ยนเวร)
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
                value={editorName}
                onChange={(e) => setEditorName(e.target.value)}
                placeholder="เช่น นพ.อัศนี หรือ อัศนี"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="medical-license-input"
                  className="block text-sm font-medium text-slate-700"
                >
                  2. เลขที่ใบประกอบวิชาชีพ (Medical License 5 หลัก){' '}
                  <span className="text-rose-500">*</span>
                </label>
                <span
                  className={`text-xs font-medium ${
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
                  maxLength={5}
                  value={medicalLicense}
                  onChange={(e) => handleLicenseChange(e.target.value)}
                  placeholder="กรอกตัวเลข 5 หลัก เช่น 54321"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tracking-widest text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                  required
                />
                {licenseValid && (
                  <CheckCircle2 className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-emerald-500" />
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
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น แลกเวรกับ อ.กัญจน์"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving || isUnchanged || !trimmedDoctor || !editorName.trim() || !licenseValid}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <UserCheck className="h-4 w-4" />
              {saving ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนเวร'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
