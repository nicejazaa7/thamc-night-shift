import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Inbox,
  KeyRound,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import { WEEKDAY_THAI } from '../data/defaultRules';
import type { ShiftChangeRequest } from '../types/schedule';
import {
  findDriftedRequestLegs,
  formatBangkokTimestamp,
  formatThaiDate,
  formatThaiDateShort,
  groupPendingRequestsByDate,
  indexPendingRequestsByDate,
} from '../utils/scheduleEngine';

interface PendingRequestsTabProps {
  requests: ShiftChangeRequest[];
  isMaster: boolean;
  liveDoctorByDate: Record<string, string>;
  onOpenMasterLogin: () => void;
  onApprove: (request: ShiftChangeRequest) => Promise<void>;
  onReject: (request: ShiftChangeRequest, reason?: string) => Promise<void>;
}

export function PendingRequestsTab({
  requests,
  isMaster,
  liveDoctorByDate,
  onOpenMasterLogin,
  onApprove,
  onReject,
}: PendingRequestsTabProps) {
  const [filter, setFilter] = useState<'pending' | 'reviewed'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmingDriftId, setConfirmingDriftId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const pendingList = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests]
  );

  const pendingByAnyDate = useMemo(
    () => indexPendingRequestsByDate(pendingList),
    [pendingList]
  );

  const pendingDateGroups = useMemo(
    () => groupPendingRequestsByDate(pendingList),
    [pendingList]
  );

  const reviewedList = useMemo(
    () =>
      requests
        .filter((r) => r.status !== 'pending')
        .sort((a, b) =>
          (b.reviewedAt ?? b.createdAt).localeCompare(a.reviewedAt ?? a.createdAt)
        ),
    [requests]
  );

  const handleApproveClick = async (req: ShiftChangeRequest) => {
    setActionError(null);
    try {
      setBusyId(req.id);
      await onApprove(req);
      setConfirmingDriftId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'ไม่สามารถอนุมัติคำขอได้ กรุณาลองใหม่'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (req: ShiftChangeRequest) => {
    setActionError(null);
    try {
      setBusyId(req.id);
      await onReject(req, rejectReason.trim() || undefined);
      setRejectingId(null);
      setRejectReason('');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'ไม่สามารถปฏิเสธคำขอได้ กรุณาลองใหม่'
      );
    } finally {
      setBusyId(null);
    }
  };

  const renderRequestItem = (
    entry: ShiftChangeRequest,
    options?: {
      groupedMultiple?: boolean;
      orderInDay?: number;
      groupDateKey?: string;
    }
  ) => {
    const isThisCardBusy = busyId === entry.id;
    const isAnyBusy = busyId !== null;
    const isRejectOpen = rejectingId === entry.id;
    const isDriftConfirmOpen = confirmingDriftId === entry.id;
    const isSwap = entry.requestType === 'swap' && Boolean(entry.swapTarget);
    const groupedMultiple = options?.groupedMultiple ?? false;

    // Gate drift & approval controls until live schedule data has loaded for every leg
    const isLiveStateLoaded =
      entry.status !== 'pending' ||
      (Boolean(liveDoctorByDate[entry.dateKey]) &&
        (!isSwap ||
          !entry.swapTarget ||
          Boolean(liveDoctorByDate[entry.swapTarget.dateKey])));

    // Detect live schedule drift on either leg (across all subscribed pending months)
    const driftedLegs =
      entry.status === 'pending' && isLiveStateLoaded
        ? findDriftedRequestLegs(entry, liveDoctorByDate)
        : [];
    const hasDrifted = driftedLegs.length > 0;
    const isStaleSwap = isSwap && hasDrifted;
    const isAlreadyApplied =
      !isSwap &&
      entry.status === 'pending' &&
      isLiveStateLoaded &&
      liveDoctorByDate[entry.dateKey] === entry.requestedDoctor.trim();
    const isApproveBlocked = !isLiveStateLoaded || isStaleSwap || isAlreadyApplied;
    const driftedNotes = driftedLegs.map(
      (d) =>
        `${formatThaiDateShort(d.dateKey)} ปัจจุบันเปลี่ยนเป็น ${d.liveDoctor} แล้ว (เดิม ${d.expectedDoctor})`
    );

    // Detect cross-date pending overlaps (e.g. second leg of a swap overlaps another request)
    const crossDateOverlaps: { dateKey: string; count: number }[] = [];
    if (entry.status === 'pending') {
      const legsToCheck =
        isSwap && entry.swapTarget
          ? [entry.dateKey, entry.swapTarget.dateKey]
          : [entry.dateKey];

      for (const dKey of legsToCheck) {
        const count = pendingByAnyDate[dKey]?.length ?? 0;
        // Skip warning for primary date when already inside a multi-request group for that exact date
        const alreadyShownByGroupHeader =
          groupedMultiple && options?.groupDateKey === dKey;
        if (count > 1 && !alreadyShownByGroupHeader) {
          crossDateOverlaps.push({ dateKey: dKey, count });
        }
      }
    }

    return (
      <div
        key={entry.id}
        className={`space-y-3 ${
          groupedMultiple
            ? 'rounded-xl bg-white p-3.5 ring-1 ring-rose-200/80 sm:p-4'
            : 'px-4 py-4 sm:px-5'
        }`}
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {isSwap && entry.swapTarget ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    แลกเวร
                  </span>
                  <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                    {formatThaiDateShort(entry.dateKey)} ⇄{' '}
                    {formatThaiDateShort(entry.swapTarget.dateKey)}
                  </span>
                </>
              ) : (
                !groupedMultiple && (
                  <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                    วัน{WEEKDAY_THAI[entry.weekday]} {formatThaiDate(entry.dateKey)}
                  </span>
                )
              )}

              {groupedMultiple && options?.orderInDay !== undefined && (
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                  คำขอที่ #{options.orderInDay}
                  {options.orderInDay === 1 ? ' (ส่งก่อน)' : ''}
                </span>
              )}

              {entry.status === 'pending' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                  <Clock className="h-3 w-3" />
                  รอ Master อนุมัติ
                </span>
              )}
              {entry.status === 'approved' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  อนุมัติแล้ว
                </span>
              )}
              {entry.status === 'rejected' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
                  <XCircle className="h-3 w-3" />
                  ปฏิเสธ
                </span>
              )}
            </div>

            {/* Paired Swap Details vs Single-Day Replace Details */}
            {isSwap && entry.swapTarget ? (
              <div className="space-y-1.5 rounded-xl bg-violet-50/70 p-2.5 text-xs ring-1 ring-violet-200/80 sm:text-sm">
                {[
                  {
                    dateKey: entry.dateKey,
                    weekday: entry.weekday,
                    previousDoctor: entry.previousDoctor,
                    requestedDoctor: entry.requestedDoctor,
                  },
                  {
                    dateKey: entry.swapTarget.dateKey,
                    weekday: entry.swapTarget.weekday,
                    previousDoctor: entry.swapTarget.previousDoctor,
                    requestedDoctor: entry.swapTarget.requestedDoctor,
                  },
                ].map((leg) => (
                  <div
                    key={leg.dateKey}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 ring-1 ring-violet-100"
                  >
                    <span className="text-xs font-semibold text-slate-700">
                      วัน{WEEKDAY_THAI[leg.weekday]} {formatThaiDate(leg.dateKey)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-sm">
                      <span className="font-medium text-slate-500 line-through">
                        {leg.previousDoctor}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                      <span className="font-bold text-slate-900">
                        {leg.requestedDoctor}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-slate-500 line-through">
                  {entry.previousDoctor}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-blue-500" />
                <span className="font-bold text-slate-900">
                  {entry.requestedDoctor}
                </span>
                {entry.requestedDoctor === entry.fixedDoctor && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    คืนค่าตาราง Fix
                  </span>
                )}
              </div>
            )}

            {crossDateOverlaps.map((ov) => (
              <div
                key={ov.dateKey}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 ring-1 ring-rose-200"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                <span>
                  วันที่ {formatThaiDateShort(ov.dateKey)} มีคำขอรออนุมัติซ้ำ {ov.count}{' '}
                  รายการ กรุณาตรวจสอบก่อนอนุมัติ
                </span>
              </div>
            ))}

            {driftedNotes.length > 0 && (
              <div
                className={`flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ring-1 ${
                  isStaleSwap || isAlreadyApplied
                    ? 'bg-rose-50 text-rose-900 ring-rose-300'
                    : 'bg-amber-50 text-amber-900 ring-amber-200'
                }`}
              >
                <AlertTriangle
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    isStaleSwap || isAlreadyApplied ? 'text-rose-600' : 'text-amber-600'
                  }`}
                />
                <div className="space-y-0.5">
                  <div>{driftedNotes.join(' • ')}</div>
                  {isStaleSwap && (
                    <div className="font-semibold text-rose-800">
                      ข้อมูลเวรเปลี่ยนแล้ว กรุณาปฏิเสธและส่งคำขอแลกเวรใหม่ตามตารางล่าสุด
                    </div>
                  )}
                  {isAlreadyApplied && (
                    <div className="font-semibold text-rose-800">
                      ตารางเวรวันนี้เป็น {entry.requestedDoctor} อยู่แล้ว กรุณาปฏิเสธคำขอนี้เพื่อปิดรายการ
                    </div>
                  )}
                </div>
              </div>
            )}

            {entry.note && (
              <p className="text-xs text-slate-600">หมายเหตุ: {entry.note}</p>
            )}

            {entry.reviewNote && (
              <p className="text-xs font-medium text-slate-700">
                บันทึกจาก Master: {entry.reviewNote}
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
              ส่งคำขอ {formatBangkokTimestamp(entry.createdAt)}
            </span>
            {entry.reviewedAt && (
              <span className="text-[11px] text-slate-500">
                {entry.status === 'approved' ? 'อนุมัติ' : 'ปฏิเสธ'}เมื่อ{' '}
                {formatBangkokTimestamp(entry.reviewedAt)}
                {entry.reviewedBy ? ` โดย ${entry.reviewedBy}` : ''}
              </span>
            )}
          </div>
        </div>

        {/* Master Approve / Reject Controls */}
        {isMaster && entry.status === 'pending' && (
          <div className="space-y-2.5 border-t border-slate-100 pt-3">
            {isRejectOpen ? (
              <div className="space-y-2 rounded-xl bg-rose-50/70 p-3 ring-1 ring-rose-200">
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder={
                    isStaleSwap
                      ? 'เหตุผล เช่น ตารางเวรเปลี่ยนแล้ว กรุณาส่งคำขอแลกเวรใหม่'
                      : isAlreadyApplied
                      ? `เหตุผล เช่น วันที่นี้เป็น ${entry.requestedDoctor} อยู่แล้ว`
                      : 'เหตุผลที่ปฏิเสธ (ไม่บังคับ)'
                  }
                  className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-base text-slate-900 focus:border-rose-400 focus:outline-none sm:text-sm"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRejectingId(null);
                      setRejectReason('');
                    }}
                    disabled={isAnyBusy}
                    className="min-h-[40px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 sm:flex-none"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmReject(entry)}
                    disabled={isAnyBusy}
                    className="min-h-[40px] flex-1 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 sm:flex-none"
                  >
                    {isThisCardBusy ? 'กำลังบันทึก...' : 'ยืนยันปฏิเสธคำขอ'}
                  </button>
                </div>
              </div>
            ) : isDriftConfirmOpen && !isApproveBlocked ? (
              <div className="space-y-2.5 rounded-xl bg-amber-50 p-3 text-xs text-amber-950 ring-1 ring-amber-300">
                <p className="font-semibold">
                  ตารางเวรวันนี้ถูกเปลี่ยนไปแล้ว ({driftedNotes.join(' • ')}) ยืนยันเขียนทับเป็น{' '}
                  <strong>{entry.requestedDoctor}</strong> หรือไม่?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingDriftId(null)}
                    disabled={isAnyBusy}
                    className="min-h-[40px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 sm:flex-none"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproveClick(entry)}
                    disabled={isAnyBusy}
                    className="min-h-[40px] flex-1 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 sm:flex-none"
                  >
                    {isThisCardBusy ? 'กำลังอนุมัติ...' : 'ยืนยันเขียนทับและอนุมัติ'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isApproveBlocked || isAnyBusy) return;
                    if (hasDrifted) {
                      setRejectingId(null);
                      setConfirmingDriftId(entry.id);
                      return;
                    }
                    void handleApproveClick(entry);
                  }}
                  disabled={isAnyBusy || isApproveBlocked}
                  title={
                    !isLiveStateLoaded
                      ? 'กำลังโหลดตารางเวรล่าสุดเพื่อตรวจสอบข้อมูล'
                      : isStaleSwap
                      ? 'ข้อมูลเวรเปลี่ยนแล้ว ไม่สามารถอนุมัติแลกเวรเดิมได้'
                      : isAlreadyApplied
                      ? `ตารางเวรวันนี้เป็น ${entry.requestedDoctor} อยู่แล้ว`
                      : undefined
                  }
                  className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold shadow-xs transition active:scale-[0.99] sm:flex-none ${
                    isStaleSwap || isAlreadyApplied
                      ? 'cursor-not-allowed bg-slate-200 text-slate-500 shadow-none'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50'
                  }`}
                >
                  <Check className="h-4 w-4" />
                  {isThisCardBusy
                    ? 'กำลังอนุมัติ...'
                    : !isLiveStateLoaded
                    ? 'กำลังตรวจสอบตาราง...'
                    : isStaleSwap
                    ? 'อนุมัติไม่ได้ (ข้อมูลเวรเปลี่ยนแล้ว)'
                    : isAlreadyApplied
                    ? 'อนุมัติไม่ได้ (เป็นแพทย์ท่านนี้อยู่แล้ว)'
                    : isSwap
                    ? 'อนุมัติแลกเวร'
                    : 'อนุมัติและอัปเดตตาราง'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingDriftId(null);
                    setRejectingId(entry.id);
                    setRejectReason(
                      isStaleSwap
                        ? 'ตารางเวรเปลี่ยนแล้ว กรุณาส่งคำขอแลกเวรใหม่'
                        : isAlreadyApplied
                        ? `ตารางเวรวันนี้เป็น ${entry.requestedDoctor} อยู่แล้ว`
                        : ''
                    );
                  }}
                  disabled={isAnyBusy}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-[0.99] disabled:opacity-50 sm:flex-none"
                >
                  <X className="h-4 w-4" />
                  ปฏิเสธ
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Filter & Master Role Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-200">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setFilter('pending')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              filter === 'pending'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>รออนุมัติ</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                pendingList.length > 0
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {pendingList.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('reviewed')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              filter === 'reviewed'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>ดำเนินการแล้ว</span>
            <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">
              {reviewedList.length}
            </span>
          </button>
        </div>

        {!isMaster && (
          <button
            type="button"
            onClick={onOpenMasterLogin}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-95"
          >
            <KeyRound className="h-3.5 w-3.5" />
            เข้าสู่ระบบ Master เพื่ออนุมัติ
          </button>
        )}
      </div>

      {actionError && (
        <div className="flex items-start gap-2 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Request List */}
      <div className="overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Inbox className="h-4 w-4 text-amber-600" />
            {filter === 'pending'
              ? `คำขอเปลี่ยนเวรรออนุมัติ (${pendingList.length} รายการ)`
              : `คำขอที่ดำเนินการแล้ว (${reviewedList.length} รายการ)`}
          </h2>
          <span className="text-xs text-slate-400">
            {filter === 'pending'
              ? 'เรียงตามวันที่ 1–31 (วันเดียวกันจัดกลุ่มรวมกัน)'
              : 'เรียงจากล่าสุดไปเก่าสุด'}
          </span>
        </div>

        {filter === 'pending' ? (
          pendingDateGroups.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Inbox className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-600">
                ไม่มีคำขอเปลี่ยนเวรที่รออนุมัติ
              </p>
              <p className="mt-1 text-xs text-slate-400">
                เมื่อแพทย์ส่งคำขอเปลี่ยนเวรหรือแลกเวร รายการจะมาแสดงที่นี่ให้ Master ตรวจสอบ
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingDateGroups.map((group) => {
                if (group.requests.length === 1) {
                  return renderRequestItem(group.requests[0]);
                }

                return (
                  <div
                    key={group.dateKey}
                    className="space-y-3 bg-rose-50/45 px-4 py-4 sm:px-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                          วัน{WEEKDAY_THAI[group.weekday]} {formatThaiDate(group.dateKey)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800 ring-1 ring-rose-200">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                          มีคำขอซ้ำวันเดียวกัน {group.requests.length} รายการ
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-rose-700">
                        เรียงตามลำดับเวลาก่อน–หลัง
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {group.requests.map((req, idx) =>
                        renderRequestItem(req, {
                          groupedMultiple: true,
                          orderInDay: idx + 1,
                          groupDateKey: group.dateKey,
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : reviewedList.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Inbox className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">
              ยังไม่มีประวัติคำขอที่ดำเนินการแล้ว
            </p>
            <p className="mt-1 text-xs text-slate-400">
              คำขอที่ Master กดอนุมัติหรือปฏิเสธแล้วจะแสดงที่นี่
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {reviewedList.map((entry) => renderRequestItem(entry))}
          </div>
        )}
      </div>
    </div>
  );
}
