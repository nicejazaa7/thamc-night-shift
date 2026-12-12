import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RotateCcw,
  Send,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  MasterProfile,
  ScheduleDayRow,
  ShiftChangeRequest,
} from '../types/schedule';
import {
  extractMedicalLicenseDigits,
  formatBangkokTimestamp,
  formatThaiDate,
  isValidMedicalLicense,
} from '../utils/scheduleEngine';

interface EditShiftModalProps {
  row: ScheduleDayRow | null;
  isMaster: boolean;
  masterProfile: MasterProfile | null;
  pendingRequests: ShiftChangeRequest[];
  regularDoctors: string[];
  partTimeDoctors: string[];
  onClose: () => void;
  onOpenPendingTab: () => void;
  onSave: (payload: {
    newDoctor: string;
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
  isMaster,
  masterProfile,
  pendingRequests,
  regularDoctors,
  partTimeDoctors,
  onClose,
  onOpenPendingTab,
  onSave,
}: EditShiftModalProps) {
  const [newDoctor, setNewDoctor] = useState('');
  const [editorName, setEditorName] = useState('');
  const [medicalLicense, setMedicalLicense] = useState('');
  const [note, setNote] = useState('');
  const [acknowledgedConflict, setAcknowledgedConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openedDoctorRef = useRef<string | null>(null);
  const rowDateKey = row?.dateKey ?? null;
  const pendingCount = pendingRequests.length;

  // Reset form only when opening a different date (not on live Firestore updates to the same row)
  useEffect(() => {
    if (rowDateKey && row) {
      openedDoctorRef.current = row.currentDoctor;
      setNewDoctor('');
      setEditorName(isMaster && masterProfile?.name ? masterProfile.name : '');
      setMedicalLicense(
        isMaster && masterProfile?.medicalLicense ? masterProfile.medicalLicense : ''
      );
      setNote('');
      setAcknowledgedConflict(false);
      setError(null);
      setSaving(false);
    } else {
      openedDoctorRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowDateKey, isMaster]);

  // If a new pending request arrives while modal is open, require fresh acknowledgement
  useEffect(() => {
    setAcknowledgedConflict(false);
  }, [pendingCount]);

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
  const hasPendingConflict = pendingRequests.length > 0;
  const liveDoctorChanged =
    openedDoctorRef.current !== null &&
    openedDoctorRef.current !== row.currentDoctor;

  const handleLicenseChange = (val: string) => {
    setMedicalLicense(extractMedicalLicenseDigits(val));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!trimmedDoctor) {
      setError('กรุณาระบุชื่อแพทย์ผู้อยู่เวรคนใหม่');
      return;
    }
    if (isUnchanged) {
      setError('ชื่อแพทย์ยังเหมือนเดิมในตาราง กรุณาเลือกหรือพิมพ์ชื่อแพทย์คนใหม่');
      return;
    }
    if (!editorName.trim()) {
      setError('กรุณาระบุชื่อผู้ทำรายการ');
      return;
    }
    if (!licenseValid) {
      setError('กรุณาระบุเลขที่ใบประกอบวิชาชีพเวชกรรมเป็นตัวเลข 5 หลัก');
      return;
    }
    if (!isMaster && hasPendingConflict && !acknowledgedConflict) {
      setError('กรุณาติ๊กยืนยันรับทราบว่าวันนี้มีคำขอที่รออนุมัติอยู่แล้วก่อนส่งคำขอ');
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

  const validationHint = !trimmedDoctor
    ? null
    : isUnchanged
    ? 'ชื่อแพทย์นี้ตรงกับแพทย์ปัจจุบันในตารางแล้ว'
    : !editorName.trim()
    ? 'กรุณาระบุชื่อผู้ทำรายการด้านล่าง'
    : !licenseValid
    ? `กรุณากรอกเลขที่ใบประกอบวิชาชีพให้ครบ 5 หลัก (${medicalLicense.length}/5)`
    : !isMaster && hasPendingConflict && !acknowledgedConflict
    ? 'กรุณาติ๊กยืนยันรับทราบคำขอที่รออนุมัติอยู่ด้านบนก่อนส่งคำขอ'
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
                {isMaster ? 'เปลี่ยนเวรแพทย์ (Master)' : 'ส่งคำขอเปลี่ยนเวร'}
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
          {/* Role Mode Info Banner */}
          {isMaster ? (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 ring-1 ring-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>สิทธิ์ Master: การเปลี่ยนเวรจะมีผลกับตารางและบันทึกลงประวัติทันที</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
              <Clock className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                คำขอจะแสดงสถานะ <strong>รออนุมัติ</strong> บนตาราง และจะมีผลเมื่อ Master กดยืนยัน
              </span>
            </div>
          )}

          {/* Existing Pending Request Conflict Warning */}
          {hasPendingConflict && (
            <div className="space-y-2.5 rounded-xl bg-amber-50 p-3.5 text-xs text-amber-950 ring-1 ring-amber-300">
              <div className="flex items-start gap-2 font-semibold text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  วันนี้มีคำขอเปลี่ยนเวรรออนุมัติอยู่แล้ว ({pendingRequests.length} รายการ)
                </span>
              </div>

              <ul className="space-y-1.5 pl-6">
                {pendingRequests.map((req) => (
                  <li
                    key={req.id}
                    className="rounded-lg bg-white/85 px-2.5 py-2 text-slate-800 ring-1 ring-amber-200/80"
                  >
                    <div className="font-semibold text-slate-900">
                      {req.previousDoctor} → {req.requestedDoctor}
                    </div>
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
                ))}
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
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-amber-100/70 p-2.5 text-xs font-medium text-amber-950 ring-1 ring-amber-300/80">
                  <input
                    type="checkbox"
                    checked={acknowledgedConflict}
                    onChange={(e) => {
                      setAcknowledgedConflict(e.target.checked);
                      if (error) setError(null);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-amber-700"
                  />
                  <span>
                    รับทราบว่าวันนี้มีคำขอที่รออนุมัติอยู่แล้ว และต้องการส่งคำขอเพิ่มให้ Master พิจารณา
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Live concurrent update warning */}
          {liveDoctorChanged && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-100/80 px-3.5 py-2.5 text-xs font-medium text-amber-950 ring-1 ring-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                เวรวันนี้เพิ่งถูกอัปเดตเป็น <strong>{row.currentDoctor}</strong>{' '}
                ขณะที่คุณเปิดหน้าต่างนี้ กรุณาตรวจสอบก่อนบันทึก
              </span>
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

          {/* Step 1: Select or type new doctor */}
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
                placeholder="เช่น แลกเวรกับ อ.กัญจน์"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
              />
            </div>
          </div>
        </form>

        {/* Always-visible Error or Inline Validation Hint above Sticky Footer */}
        {(error || validationHint) && (
          <div className="shrink-0 border-t border-slate-100 bg-white px-5 pt-2.5 sm:px-6">
            {error ? (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 ring-1 ring-rose-200 sm:text-sm">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : (
              <p className="text-xs font-medium text-amber-700">{validationHint}</p>
            )}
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
            disabled={saving}
            className={`inline-flex min-h-[44px] flex-2 items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-sm font-semibold text-white shadow-xs transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none ${
              isMaster
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {isMaster ? (
              <UserCheck className="h-4 w-4" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {saving
              ? 'กำลังส่งข้อมูล...'
              : isMaster
              ? 'บันทึกทันที (Master)'
              : 'ส่งคำขอให้ Master อนุมัติ'}
          </button>
        </div>
      </div>
    </div>
  );
}
