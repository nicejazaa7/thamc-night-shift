import {
  addDoc,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
  type FieldValue,
} from 'firebase/firestore';
import { DEFAULT_FIXED_RULES } from '../data/defaultRules';
import type {
  ChangeLogEntry,
  CreateShiftRequestInput,
  FixedRulesConfig,
  PremierLockState,
  SaveDirectSwapInput,
  SaveShiftChangeInput,
  ShiftChangeRequest,
  ShiftOverride,
  SwapLegTarget,
} from '../types/schedule';
import {
  PREMIER_INACTIVITY_MS,
  findConflictingPendingRequest,
  formatThaiDateShort,
  getFixedDoctorForDate,
  isPremierLockActive,
  parseDateKey,
} from '../utils/scheduleEngine';
import { db, isFirebaseConfigured } from './firebase';

function resolveLiveRules(raw?: Partial<FixedRulesConfig> | null): FixedRulesConfig {
  if (!raw) return DEFAULT_FIXED_RULES;
  return {
    matrix: raw.matrix ?? DEFAULT_FIXED_RULES.matrix,
    regularDoctors: raw.regularDoctors ?? DEFAULT_FIXED_RULES.regularDoctors,
    partTimeDoctors: raw.partTimeDoctors ?? DEFAULT_FIXED_RULES.partTimeDoctors,
    tuesdaySplitDay15:
      typeof raw.tuesdaySplitDay15 === 'boolean'
        ? raw.tuesdaySplitDay15
        : DEFAULT_FIXED_RULES.tuesdaySplitDay15,
    updatedAt: raw.updatedAt,
  };
}

function formatStaleSwapError(
  drifted: { dateKey: string; expectedDoctor: string; liveDoctor: string }[]
): string {
  const details = drifted
    .map(
      (d) =>
        `${formatThaiDateShort(d.dateKey)} (เดิม ${d.expectedDoctor} → ปัจจุบัน ${d.liveDoctor})`
    )
    .join(', ');
  return `ไม่สามารถอนุมัติแลกเวรได้ เนื่องจากตารางเวรเปลี่ยนแปลงแล้ว: ${details} กรุณาปฏิเสธคำขอนี้และส่งคำขอแลกเวรใหม่ตามตารางล่าสุด`;
}

const PREMIER_LOCKED_ERROR =
  'Master กำลังเปิดโหมด Premier เพื่อปรับปรุงตารางเวรชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';

function resolvePremierLock(raw?: Partial<PremierLockState> | null): PremierLockState {
  if (!raw || raw.enabled !== true) {
    return {
      enabled: false,
      updatedAt: raw?.updatedAt,
      updatedBy: raw?.updatedBy,
    };
  }
  return {
    enabled: true,
    expiresAtMs: typeof raw.expiresAtMs === 'number' ? raw.expiresAtMs : undefined,
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}

function formatAlreadyAssignedError(dateKey: string, doctor: string): string {
  return `ไม่สามารถอนุมัติได้ เนื่องจากวันที่ ${formatThaiDateShort(dateKey)} เป็น ${doctor} อยู่แล้ว กรุณาปฏิเสธคำขอนี้แทน`;
}

export type Unsubscribe = () => void;

export interface ShiftStorageService {
  readonly mode: 'firebase' | 'local';
  getMonthOverrides(monthKey: string): Promise<Record<string, ShiftOverride>>;
  subscribeMonthOverrides(
    monthKey: string,
    onData: (overrides: Record<string, ShiftOverride>) => void,
    onError: (err: Error) => void
  ): Unsubscribe;
  subscribeChangeLogs(
    monthKey: string | 'ALL',
    onData: (logs: ChangeLogEntry[]) => void,
    onError: (err: Error) => void
  ): Unsubscribe;
  subscribeShiftRequests(
    onData: (requests: ShiftChangeRequest[]) => void,
    onError: (err: Error) => void
  ): Unsubscribe;
  subscribeFixedRules(
    onData: (rules: FixedRulesConfig) => void,
    onError: (err: Error) => void
  ): Unsubscribe;
  subscribePremierLock(
    onData: (lock: PremierLockState) => void,
    onError: (err: Error) => void
  ): Unsubscribe;
  setPremierLock(enabled: boolean, actorLabel: string): Promise<void>;
  submitShiftRequest(input: CreateShiftRequestInput): Promise<void>;
  approveShiftRequest(
    requestId: string,
    reviewerLabel: string,
    reviewNote?: string
  ): Promise<void>;
  rejectShiftRequest(
    requestId: string,
    reviewerLabel: string,
    reviewNote?: string
  ): Promise<void>;
  saveShiftChange(input: SaveShiftChangeInput): Promise<void>;
  saveDirectSwap(input: SaveDirectSwapInput): Promise<void>;
  saveFixedRules(rules: FixedRulesConfig): Promise<void>;
}

// ---------- Firebase Firestore Implementation ----------

const firebaseStorage: ShiftStorageService = {
  mode: 'firebase',

  async getMonthOverrides(monthKey) {
    if (!db) throw new Error('Firestore is not initialized');
    const snap = await getDoc(doc(db, 'schedules', monthKey));
    if (!snap.exists()) return {};
    return (snap.data().overrides as Record<string, ShiftOverride>) ?? {};
  },

  subscribeMonthOverrides(monthKey, onData, onError) {
    if (!db) {
      onError(new Error('Firestore is not initialized'));
      return () => {};
    }
    const ref = doc(db, 'schedules', monthKey);
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onData({});
          return;
        }
        const data = snap.data();
        onData((data.overrides as Record<string, ShiftOverride>) ?? {});
      },
      (err) => onError(err)
    );
  },

  subscribeChangeLogs(monthKey, onData, onError) {
    if (!db) {
      onError(new Error('Firestore is not initialized'));
      return () => {};
    }
    const colRef = collection(db, 'changeLogs');
    const q =
      monthKey === 'ALL'
        ? query(colRef, orderBy('createdAt', 'desc'), limit(250))
        : query(colRef, where('monthKey', '==', monthKey));

    return onSnapshot(
      q,
      (snap) => {
        const items: ChangeLogEntry[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChangeLogEntry, 'id'>),
        }));
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        onData(items);
      },
      (err) => onError(err)
    );
  },

  subscribeShiftRequests(onData, onError) {
    if (!db) {
      onError(new Error('Firestore is not initialized'));
      return () => {};
    }
    const colRef = collection(db, 'shiftRequests');
    // Dedicated unbounded query for all pending requests so older pending items
    // never drop off once historical reviewed requests exceed 200.
    const pendingQuery = query(colRef, where('status', '==', 'pending'));
    const recentQuery = query(colRef, orderBy('createdAt', 'desc'), limit(200));

    let pendingItems: ShiftChangeRequest[] = [];
    let reviewedItems: ShiftChangeRequest[] = [];

    const emitMerged = () => {
      const byId = new Map<string, ShiftChangeRequest>();
      for (const item of pendingItems) {
        byId.set(item.id, item);
      }
      for (const item of reviewedItems) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }
      const merged = Array.from(byId.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      onData(merged);
    };

    const unsubPending = onSnapshot(
      pendingQuery,
      (snap) => {
        pendingItems = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ShiftChangeRequest, 'id'>),
        }));
        emitMerged();
      },
      (err) => onError(err)
    );

    const unsubRecent = onSnapshot(
      recentQuery,
      (snap) => {
        reviewedItems = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ShiftChangeRequest, 'id'>),
          }))
          .filter((item) => item.status !== 'pending');
        emitMerged();
      },
      (err) => onError(err)
    );

    return () => {
      unsubPending();
      unsubRecent();
    };
  },

  subscribeFixedRules(onData, onError) {
    if (!db) {
      onError(new Error('Firestore is not initialized'));
      return () => {};
    }
    const ref = doc(db, 'config', 'fixedRules');
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onData(DEFAULT_FIXED_RULES);
          return;
        }
        const data = snap.data() as Partial<FixedRulesConfig>;
        onData({
          matrix: data.matrix ?? DEFAULT_FIXED_RULES.matrix,
          regularDoctors: data.regularDoctors ?? DEFAULT_FIXED_RULES.regularDoctors,
          partTimeDoctors: data.partTimeDoctors ?? DEFAULT_FIXED_RULES.partTimeDoctors,
          tuesdaySplitDay15:
            typeof data.tuesdaySplitDay15 === 'boolean'
              ? data.tuesdaySplitDay15
              : DEFAULT_FIXED_RULES.tuesdaySplitDay15,
          updatedAt: data.updatedAt,
        });
      },
      (err) => onError(err)
    );
  },

  subscribePremierLock(onData, onError) {
    if (!db) {
      onError(new Error('Firestore is not initialized'));
      return () => {};
    }
    const ref = doc(db, 'config', 'premier');
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onData({ enabled: false });
          return;
        }
        onData(resolvePremierLock(snap.data() as Partial<PremierLockState>));
      },
      (err) => onError(err)
    );
  },

  async setPremierLock(enabled, actorLabel) {
    if (!db) throw new Error('Firestore is not initialized');
    const nowMs = Date.now();
    const payload: PremierLockState = enabled
      ? {
          enabled: true,
          expiresAtMs: nowMs + PREMIER_INACTIVITY_MS,
          updatedAt: new Date(nowMs).toISOString(),
          updatedBy: actorLabel,
        }
      : {
          enabled: false,
          updatedAt: new Date(nowMs).toISOString(),
          updatedBy: actorLabel,
        };
    await setDoc(doc(db, 'config', 'premier'), payload);
  },

  async submitShiftRequest(input) {
    if (!db) throw new Error('Firestore is not initialized');
    const now = new Date().toISOString();
    const cleanedDoctor = input.requestedDoctor.trim();
    const cleanedEditor = input.editorName.trim();
    const cleanedLicense = input.medicalLicense.trim();
    const cleanedNote = input.note?.trim() || '';
    const isSwap = input.requestType === 'swap' && Boolean(input.swapTarget);

    // Block submitting while Master's Premier freeze mode is active
    const premierSnap = await getDoc(doc(db, 'config', 'premier'));
    if (
      premierSnap.exists() &&
      isPremierLockActive(resolvePremierLock(premierSnap.data() as Partial<PremierLockState>))
    ) {
      throw new Error(PREMIER_LOCKED_ERROR);
    }

    // Block submitting on any date that already has a pending request awaiting Master
    const requestedDateKeys =
      isSwap && input.swapTarget
        ? [input.dateKey, input.swapTarget.dateKey]
        : [input.dateKey];
    const pendingSnap = await getDocs(
      query(collection(db, 'shiftRequests'), where('status', '==', 'pending'))
    );
    const activePending: ShiftChangeRequest[] = pendingSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ShiftChangeRequest, 'id'>),
    }));
    const conflict = findConflictingPendingRequest(activePending, requestedDateKeys);
    if (conflict) {
      const conflictDate = requestedDateKeys.includes(conflict.dateKey)
        ? conflict.dateKey
        : conflict.swapTarget?.dateKey ?? conflict.dateKey;
      throw new Error(
        `วันที่ ${formatThaiDateShort(conflictDate)} มีคำขอเปลี่ยนเวรที่รออนุมัติอยู่แล้ว (โดย ${conflict.editorName}) กรุณาแจ้ง Master เพื่ออนุมัติหรือปฏิเสธคำขอเดิมก่อน`
      );
    }

    const payload: Omit<ShiftChangeRequest, 'id'> = {
      requestType: isSwap ? 'swap' : 'replace',
      monthKey: input.monthKey,
      dateKey: input.dateKey,
      weekday: input.weekday,
      fixedDoctor: input.fixedDoctor,
      previousDoctor: input.previousDoctor,
      requestedDoctor: cleanedDoctor,
      editorName: cleanedEditor,
      medicalLicense: cleanedLicense,
      status: 'pending',
      createdAt: now,
      ...(isSwap && input.swapTarget
        ? {
            swapTarget: {
              ...input.swapTarget,
              requestedDoctor: input.swapTarget.requestedDoctor.trim(),
            },
          }
        : {}),
      ...(cleanedNote ? { note: cleanedNote } : {}),
    };

    try {
      await addDoc(collection(db, 'shiftRequests'), payload);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'permission-denied') {
        const latestPremier = await getDoc(doc(db, 'config', 'premier')).catch(() => null);
        if (
          latestPremier?.exists() &&
          isPremierLockActive(
            resolvePremierLock(latestPremier.data() as Partial<PremierLockState>)
          )
        ) {
          throw new Error(PREMIER_LOCKED_ERROR);
        }
      }
      throw err;
    }
  },

  async approveShiftRequest(requestId, reviewerLabel, reviewNote) {
    if (!db) throw new Error('Firestore is not initialized');
    const firestore = db;
    const now = new Date().toISOString();
    const cleanedReviewNote = reviewNote?.trim() || '';

    await runTransaction(firestore, async (tx) => {
      const reqRef = doc(firestore, 'shiftRequests', requestId);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('ไม่พบคำขอเปลี่ยนเวรนี้แล้ว');
      }

      const reqData = reqSnap.data() as Omit<ShiftChangeRequest, 'id'>;
      if (reqData.status !== 'pending') {
        throw new Error('คำขอนี้ถูกดำเนินการไปแล้ว');
      }

      const primaryLeg: SwapLegTarget = {
        monthKey: reqData.monthKey,
        dateKey: reqData.dateKey,
        weekday: reqData.weekday,
        fixedDoctor: reqData.fixedDoctor,
        previousDoctor: reqData.previousDoctor,
        requestedDoctor: reqData.requestedDoctor.trim(),
      };
      const isSwap = reqData.requestType === 'swap' && Boolean(reqData.swapTarget);
      const legs: SwapLegTarget[] =
        isSwap && reqData.swapTarget
          ? [
              primaryLeg,
              {
                ...reqData.swapTarget,
                requestedDoctor: reqData.swapTarget.requestedDoctor.trim(),
              },
            ]
          : [primaryLeg];

      // Read fixedRules and all unique schedule documents BEFORE any writes
      const rulesSnap = await tx.get(doc(firestore, 'config', 'fixedRules'));
      const liveRules = resolveLiveRules(
        rulesSnap.exists() ? (rulesSnap.data() as Partial<FixedRulesConfig>) : null
      );

      const uniqueMonths = Array.from(new Set(legs.map((l) => l.monthKey)));
      const existingByMonth = new Map<string, Record<string, ShiftOverride>>();
      const existsByMonth = new Map<string, boolean>();
      for (const mKey of uniqueMonths) {
        const sSnap = await tx.get(doc(firestore, 'schedules', mKey));
        existsByMonth.set(mKey, sSnap.exists());
        existingByMonth.set(
          mKey,
          sSnap.exists()
            ? ((sSnap.data().overrides as Record<string, ShiftOverride>) ?? {})
            : {}
        );
      }

      const legLiveState = legs.map((leg) => {
        const liveOverrides = existingByMonth.get(leg.monthKey) ?? {};
        const liveFixedDoctor = getFixedDoctorForDate(parseDateKey(leg.dateKey), liveRules);
        const livePrevDoctor =
          liveOverrides[leg.dateKey]?.doctor?.trim() || liveFixedDoctor;
        return { leg, liveFixedDoctor, livePrevDoctor };
      });

      // Safeguard: block approving stale swap requests when either date has already changed,
      // and block no-op single-day approvals when the requested doctor is already assigned.
      if (isSwap) {
        const drifted = legLiveState
          .filter(({ leg, livePrevDoctor }) => livePrevDoctor !== leg.previousDoctor)
          .map(({ leg, livePrevDoctor }) => ({
            dateKey: leg.dateKey,
            expectedDoctor: leg.previousDoctor,
            liveDoctor: livePrevDoctor,
          }));
        if (drifted.length > 0) {
          throw new Error(formatStaleSwapError(drifted));
        }
      } else {
        const { leg, livePrevDoctor } = legLiveState[0];
        if (livePrevDoctor === leg.requestedDoctor) {
          throw new Error(
            formatAlreadyAssignedError(leg.dateKey, leg.requestedDoctor)
          );
        }
      }

      const cleanedNote = reqData.note?.trim() || '';
      const patchesByMonth = new Map<string, Record<string, ShiftOverride | FieldValue>>();

      for (let i = 0; i < legLiveState.length; i++) {
        const { leg, liveFixedDoctor, livePrevDoctor } = legLiveState[i];
        const partnerLeg = isSwap ? legs[1 - i] : undefined;

        const monthPatch = patchesByMonth.get(leg.monthKey) ?? {};
        if (leg.requestedDoctor === liveFixedDoctor) {
          if (existsByMonth.get(leg.monthKey)) {
            monthPatch[leg.dateKey] = deleteField();
          }
        } else {
          monthPatch[leg.dateKey] = {
            doctor: leg.requestedDoctor,
            updatedBy: reqData.editorName,
            medicalLicense: reqData.medicalLicense,
            updatedAt: now,
            ...(cleanedNote ? { note: cleanedNote } : {}),
          };
        }
        if (Object.keys(monthPatch).length > 0) {
          patchesByMonth.set(leg.monthKey, monthPatch);
        }

        const logRef = doc(collection(firestore, 'changeLogs'));
        const logPayload: Omit<ChangeLogEntry, 'id'> = {
          monthKey: leg.monthKey,
          dateKey: leg.dateKey,
          weekday: leg.weekday,
          previousDoctor: livePrevDoctor,
          newDoctor: leg.requestedDoctor,
          fixedDoctor: liveFixedDoctor,
          editorName: reqData.editorName,
          medicalLicense: reqData.medicalLicense,
          approvedBy: reviewerLabel,
          requestId,
          createdAt: now,
          ...(partnerLeg ? { swapWithDateKey: partnerLeg.dateKey } : {}),
          ...(cleanedNote ? { note: cleanedNote } : {}),
        };
        tx.set(logRef, logPayload);
      }

      for (const [mKey, monthPatch] of patchesByMonth.entries()) {
        if (Object.keys(monthPatch).length === 0) continue;
        tx.set(
          doc(firestore, 'schedules', mKey),
          {
            monthKey: mKey,
            overrides: monthPatch,
          },
          { merge: true }
        );
      }

      tx.update(reqRef, {
        status: 'approved',
        reviewedAt: now,
        reviewedBy: reviewerLabel,
        ...(cleanedReviewNote ? { reviewNote: cleanedReviewNote } : {}),
      });
    });
  },

  async rejectShiftRequest(requestId, reviewerLabel, reviewNote) {
    if (!db) throw new Error('Firestore is not initialized');
    const firestore = db;
    const now = new Date().toISOString();
    const cleanedReviewNote = reviewNote?.trim() || '';

    await runTransaction(firestore, async (tx) => {
      const reqRef = doc(firestore, 'shiftRequests', requestId);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('ไม่พบคำขอเปลี่ยนเวรนี้แล้ว');
      }
      const reqData = reqSnap.data() as Omit<ShiftChangeRequest, 'id'>;
      if (reqData.status !== 'pending') {
        throw new Error('คำขอนี้ถูกดำเนินการไปแล้ว');
      }

      tx.update(reqRef, {
        status: 'rejected',
        reviewedAt: now,
        reviewedBy: reviewerLabel,
        ...(cleanedReviewNote ? { reviewNote: cleanedReviewNote } : {}),
      });
    });
  },

  async saveShiftChange(input) {
    if (!db) throw new Error('Firestore is not initialized');
    const firestore = db;
    const now = new Date().toISOString();
    const cleanedDoctor = input.newDoctor.trim();
    const cleanedEditor = input.editorName.trim();
    const cleanedLicense = input.medicalLicense.trim();
    const cleanedNote = input.note?.trim() || '';

    await runTransaction(firestore, async (tx) => {
      const rulesSnap = await tx.get(doc(firestore, 'config', 'fixedRules'));
      const liveRules = resolveLiveRules(
        rulesSnap.exists() ? (rulesSnap.data() as Partial<FixedRulesConfig>) : null
      );

      const scheduleRef = doc(firestore, 'schedules', input.monthKey);
      const scheduleSnap = await tx.get(scheduleRef);
      const liveOverrides = scheduleSnap.exists()
        ? ((scheduleSnap.data().overrides as Record<string, ShiftOverride>) ?? {})
        : {};
      const liveFixedDoctor = getFixedDoctorForDate(parseDateKey(input.dateKey), liveRules);
      const livePrevDoctor =
        liveOverrides[input.dateKey]?.doctor?.trim() || liveFixedDoctor;

      if (livePrevDoctor === cleanedDoctor) {
        throw new Error(`แพทย์ผู้อยู่เวรวันที่ ${formatThaiDateShort(input.dateKey)} เป็น ${cleanedDoctor} อยู่แล้ว`);
      }

      if (cleanedDoctor === liveFixedDoctor) {
        if (scheduleSnap.exists()) {
          tx.set(
            scheduleRef,
            {
              monthKey: input.monthKey,
              overrides: {
                [input.dateKey]: deleteField(),
              },
            },
            { merge: true }
          );
        }
      } else {
        const override: ShiftOverride = {
          doctor: cleanedDoctor,
          updatedBy: cleanedEditor,
          medicalLicense: cleanedLicense,
          updatedAt: now,
          ...(cleanedNote ? { note: cleanedNote } : {}),
        };
        tx.set(
          scheduleRef,
          {
            monthKey: input.monthKey,
            overrides: {
              [input.dateKey]: override,
            },
          },
          { merge: true }
        );
      }

      const logRef = doc(collection(firestore, 'changeLogs'));
      const logPayload: Omit<ChangeLogEntry, 'id'> = {
        monthKey: input.monthKey,
        dateKey: input.dateKey,
        weekday: input.weekday,
        previousDoctor: livePrevDoctor,
        newDoctor: cleanedDoctor,
        fixedDoctor: liveFixedDoctor,
        editorName: cleanedEditor,
        medicalLicense: cleanedLicense,
        createdAt: now,
        ...(cleanedNote ? { note: cleanedNote } : {}),
      };
      tx.set(logRef, logPayload);
    });
  },

  async saveDirectSwap(input) {
    if (!db) throw new Error('Firestore is not initialized');
    const firestore = db;
    const now = new Date().toISOString();
    const cleanedEditor = input.editorName.trim();
    const cleanedLicense = input.medicalLicense.trim();
    const cleanedNote = input.note?.trim() || '';

    const legs: SwapLegTarget[] = [
      {
        ...input.firstLeg,
        requestedDoctor: input.firstLeg.requestedDoctor.trim(),
      },
      {
        ...input.secondLeg,
        requestedDoctor: input.secondLeg.requestedDoctor.trim(),
      },
    ];

    await runTransaction(firestore, async (tx) => {
      const rulesSnap = await tx.get(doc(firestore, 'config', 'fixedRules'));
      const liveRules = resolveLiveRules(
        rulesSnap.exists() ? (rulesSnap.data() as Partial<FixedRulesConfig>) : null
      );

      const uniqueMonths = Array.from(new Set(legs.map((l) => l.monthKey)));
      const existingByMonth = new Map<string, Record<string, ShiftOverride>>();
      const existsByMonth = new Map<string, boolean>();
      for (const mKey of uniqueMonths) {
        const sSnap = await tx.get(doc(firestore, 'schedules', mKey));
        existsByMonth.set(mKey, sSnap.exists());
        existingByMonth.set(
          mKey,
          sSnap.exists()
            ? ((sSnap.data().overrides as Record<string, ShiftOverride>) ?? {})
            : {}
        );
      }

      const legLiveState = legs.map((leg) => {
        const liveOverrides = existingByMonth.get(leg.monthKey) ?? {};
        const liveFixedDoctor = getFixedDoctorForDate(parseDateKey(leg.dateKey), liveRules);
        const livePrevDoctor =
          liveOverrides[leg.dateKey]?.doctor?.trim() || liveFixedDoctor;
        return { leg, liveFixedDoctor, livePrevDoctor };
      });

      const drifted = legLiveState
        .filter(({ leg, livePrevDoctor }) => livePrevDoctor !== leg.previousDoctor)
        .map(({ leg, livePrevDoctor }) => ({
          dateKey: leg.dateKey,
          expectedDoctor: leg.previousDoctor,
          liveDoctor: livePrevDoctor,
        }));
      if (drifted.length > 0) {
        throw new Error(formatStaleSwapError(drifted));
      }

      const patchesByMonth = new Map<string, Record<string, ShiftOverride | FieldValue>>();

      for (let i = 0; i < legLiveState.length; i++) {
        const { leg, liveFixedDoctor, livePrevDoctor } = legLiveState[i];
        const partnerLeg = legs[1 - i];

        const monthPatch = patchesByMonth.get(leg.monthKey) ?? {};
        if (leg.requestedDoctor === liveFixedDoctor) {
          if (existsByMonth.get(leg.monthKey)) {
            monthPatch[leg.dateKey] = deleteField();
          }
        } else {
          monthPatch[leg.dateKey] = {
            doctor: leg.requestedDoctor,
            updatedBy: cleanedEditor,
            medicalLicense: cleanedLicense,
            updatedAt: now,
            ...(cleanedNote ? { note: cleanedNote } : {}),
          };
        }
        if (Object.keys(monthPatch).length > 0) {
          patchesByMonth.set(leg.monthKey, monthPatch);
        }

        const logRef = doc(collection(firestore, 'changeLogs'));
        const logPayload: Omit<ChangeLogEntry, 'id'> = {
          monthKey: leg.monthKey,
          dateKey: leg.dateKey,
          weekday: leg.weekday,
          previousDoctor: livePrevDoctor,
          newDoctor: leg.requestedDoctor,
          fixedDoctor: liveFixedDoctor,
          editorName: cleanedEditor,
          medicalLicense: cleanedLicense,
          swapWithDateKey: partnerLeg.dateKey,
          createdAt: now,
          ...(cleanedNote ? { note: cleanedNote } : {}),
        };
        tx.set(logRef, logPayload);
      }

      for (const [mKey, monthPatch] of patchesByMonth.entries()) {
        if (Object.keys(monthPatch).length === 0) continue;
        tx.set(
          doc(firestore, 'schedules', mKey),
          {
            monthKey: mKey,
            overrides: monthPatch,
          },
          { merge: true }
        );
      }
    });
  },

  async saveFixedRules(rules) {
    if (!db) throw new Error('Firestore is not initialized');
    const ref = doc(db, 'config', 'fixedRules');
    await setDoc(ref, {
      ...rules,
      updatedAt: new Date().toISOString(),
    });
  },
};

// ---------- LocalStorage Fallback Implementation ----------

const LOCAL_SCHEDULES_KEY = 'thamc_shift_schedules_v1';
const LOCAL_LOGS_KEY = 'thamc_shift_logs_v1';
const LOCAL_REQUESTS_KEY = 'thamc_shift_requests_v1';
const LOCAL_RULES_KEY = 'thamc_shift_rules_v1';
const LOCAL_PREMIER_KEY = 'thamc_shift_premier_v1';
const listeners = new Set<() => void>();

function notifyLocal() {
  listeners.forEach((fn) => fn());
}

function readLocalSchedules(): Record<string, Record<string, ShiftOverride>> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_SCHEDULES_KEY) || '{}');
  } catch {
    return {};
  }
}

function readLocalLogs(): ChangeLogEntry[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_LOGS_KEY) || '[]');
  } catch {
    return [];
  }
}

function readLocalRequests(): ShiftChangeRequest[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_REQUESTS_KEY) || '[]');
  } catch {
    return [];
  }
}

function readLocalRules(): FixedRulesConfig {
  try {
    const raw = localStorage.getItem(LOCAL_RULES_KEY);
    if (!raw) return DEFAULT_FIXED_RULES;
    return { ...DEFAULT_FIXED_RULES, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_FIXED_RULES;
  }
}

function readLocalPremierLock(): PremierLockState {
  try {
    const raw = localStorage.getItem(LOCAL_PREMIER_KEY);
    if (!raw) return { enabled: false };
    return resolvePremierLock(JSON.parse(raw) as Partial<PremierLockState>);
  } catch {
    return { enabled: false };
  }
}

const localStorageService: ShiftStorageService = {
  mode: 'local',

  async getMonthOverrides(monthKey) {
    const all = readLocalSchedules();
    return all[monthKey] ?? {};
  },

  subscribeMonthOverrides(monthKey, onData) {
    const emit = () => {
      const all = readLocalSchedules();
      onData(all[monthKey] ?? {});
    };
    emit();
    listeners.add(emit);
    return () => {
      listeners.delete(emit);
    };
  },

  subscribeChangeLogs(monthKey, onData) {
    const emit = () => {
      const all = readLocalLogs();
      const filtered =
        monthKey === 'ALL' ? all : all.filter((item) => item.monthKey === monthKey);
      filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(filtered);
    };
    emit();
    listeners.add(emit);
    return () => {
      listeners.delete(emit);
    };
  },

  subscribeShiftRequests(onData) {
    const emit = () => {
      const all = readLocalRequests();
      all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(all);
    };
    emit();
    listeners.add(emit);
    return () => {
      listeners.delete(emit);
    };
  },

  subscribeFixedRules(onData) {
    const emit = () => onData(readLocalRules());
    emit();
    listeners.add(emit);
    return () => {
      listeners.delete(emit);
    };
  },

  subscribePremierLock(onData) {
    const emit = () => onData(readLocalPremierLock());
    emit();
    listeners.add(emit);
    return () => {
      listeners.delete(emit);
    };
  },

  async setPremierLock(enabled, actorLabel) {
    const nowMs = Date.now();
    const payload: PremierLockState = enabled
      ? {
          enabled: true,
          expiresAtMs: nowMs + PREMIER_INACTIVITY_MS,
          updatedAt: new Date(nowMs).toISOString(),
          updatedBy: actorLabel,
        }
      : {
          enabled: false,
          updatedAt: new Date(nowMs).toISOString(),
          updatedBy: actorLabel,
        };
    localStorage.setItem(LOCAL_PREMIER_KEY, JSON.stringify(payload));
    notifyLocal();
  },

  async submitShiftRequest(input) {
    if (isPremierLockActive(readLocalPremierLock())) {
      throw new Error(PREMIER_LOCKED_ERROR);
    }

    const now = new Date().toISOString();
    const cleanedNote = input.note?.trim() || '';
    const isSwap = input.requestType === 'swap' && Boolean(input.swapTarget);
    const requests = readLocalRequests();

    const requestedDateKeys =
      isSwap && input.swapTarget
        ? [input.dateKey, input.swapTarget.dateKey]
        : [input.dateKey];
    const conflict = findConflictingPendingRequest(requests, requestedDateKeys);
    if (conflict) {
      const conflictDate = requestedDateKeys.includes(conflict.dateKey)
        ? conflict.dateKey
        : conflict.swapTarget?.dateKey ?? conflict.dateKey;
      throw new Error(
        `วันที่ ${formatThaiDateShort(conflictDate)} มีคำขอเปลี่ยนเวรที่รออนุมัติอยู่แล้ว (โดย ${conflict.editorName}) กรุณาแจ้ง Master เพื่ออนุมัติหรือปฏิเสธคำขอเดิมก่อน`
      );
    }

    requests.unshift({
      id: `local-req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      requestType: isSwap ? 'swap' : 'replace',
      monthKey: input.monthKey,
      dateKey: input.dateKey,
      weekday: input.weekday,
      fixedDoctor: input.fixedDoctor,
      previousDoctor: input.previousDoctor,
      requestedDoctor: input.requestedDoctor.trim(),
      editorName: input.editorName.trim(),
      medicalLicense: input.medicalLicense.trim(),
      status: 'pending',
      createdAt: now,
      ...(isSwap && input.swapTarget
        ? {
            swapTarget: {
              ...input.swapTarget,
              requestedDoctor: input.swapTarget.requestedDoctor.trim(),
            },
          }
        : {}),
      ...(cleanedNote ? { note: cleanedNote } : {}),
    });
    localStorage.setItem(LOCAL_REQUESTS_KEY, JSON.stringify(requests));
    notifyLocal();
  },

  async approveShiftRequest(requestId, reviewerLabel, reviewNote) {
    const now = new Date().toISOString();
    const requests = readLocalRequests();
    const idx = requests.findIndex((r) => r.id === requestId);
    if (idx === -1) throw new Error('ไม่พบคำขอเปลี่ยนเวรนี้แล้ว');
    const req = requests[idx];
    if (req.status !== 'pending') throw new Error('คำขอนี้ถูกดำเนินการไปแล้ว');

    const primaryLeg: SwapLegTarget = {
      monthKey: req.monthKey,
      dateKey: req.dateKey,
      weekday: req.weekday,
      fixedDoctor: req.fixedDoctor,
      previousDoctor: req.previousDoctor,
      requestedDoctor: req.requestedDoctor.trim(),
    };
    const isSwap = req.requestType === 'swap' && Boolean(req.swapTarget);
    const legs: SwapLegTarget[] =
      isSwap && req.swapTarget
        ? [
            primaryLeg,
            {
              ...req.swapTarget,
              requestedDoctor: req.swapTarget.requestedDoctor.trim(),
            },
          ]
        : [primaryLeg];

    const schedules = readLocalSchedules();
    const logs = readLocalLogs();
    const liveRules = readLocalRules();

    const legLiveState = legs.map((leg) => {
      const monthMap = schedules[leg.monthKey] ?? {};
      const liveFixedDoctor = getFixedDoctorForDate(parseDateKey(leg.dateKey), liveRules);
      const livePrevDoctor = monthMap[leg.dateKey]?.doctor?.trim() || liveFixedDoctor;
      return { leg, liveFixedDoctor, livePrevDoctor };
    });

    if (isSwap) {
      const drifted = legLiveState
        .filter(({ leg, livePrevDoctor }) => livePrevDoctor !== leg.previousDoctor)
        .map(({ leg, livePrevDoctor }) => ({
          dateKey: leg.dateKey,
          expectedDoctor: leg.previousDoctor,
          liveDoctor: livePrevDoctor,
        }));
      if (drifted.length > 0) {
        throw new Error(formatStaleSwapError(drifted));
      }
    } else {
      const { leg, livePrevDoctor } = legLiveState[0];
      if (livePrevDoctor === leg.requestedDoctor) {
        throw new Error(
          formatAlreadyAssignedError(leg.dateKey, leg.requestedDoctor)
        );
      }
    }

    for (let i = 0; i < legLiveState.length; i++) {
      const { leg, liveFixedDoctor, livePrevDoctor } = legLiveState[i];
      const partnerLeg = isSwap ? legs[1 - i] : undefined;
      const monthMap = { ...(schedules[leg.monthKey] ?? {}) };

      if (leg.requestedDoctor === liveFixedDoctor) {
        delete monthMap[leg.dateKey];
      } else {
        monthMap[leg.dateKey] = {
          doctor: leg.requestedDoctor,
          updatedBy: req.editorName,
          medicalLicense: req.medicalLicense,
          updatedAt: now,
          ...(req.note ? { note: req.note } : {}),
        };
      }
      schedules[leg.monthKey] = monthMap;

      logs.unshift({
        id: `local-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        monthKey: leg.monthKey,
        dateKey: leg.dateKey,
        weekday: leg.weekday,
        previousDoctor: livePrevDoctor,
        newDoctor: leg.requestedDoctor,
        fixedDoctor: liveFixedDoctor,
        editorName: req.editorName,
        medicalLicense: req.medicalLicense,
        approvedBy: reviewerLabel,
        requestId,
        createdAt: now,
        ...(partnerLeg ? { swapWithDateKey: partnerLeg.dateKey } : {}),
        ...(req.note ? { note: req.note } : {}),
      });
    }

    localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(schedules));
    localStorage.setItem(LOCAL_LOGS_KEY, JSON.stringify(logs));

    requests[idx] = {
      ...req,
      status: 'approved',
      reviewedAt: now,
      reviewedBy: reviewerLabel,
      ...(reviewNote?.trim() ? { reviewNote: reviewNote.trim() } : {}),
    };
    localStorage.setItem(LOCAL_REQUESTS_KEY, JSON.stringify(requests));
    notifyLocal();
  },

  async rejectShiftRequest(requestId, reviewerLabel, reviewNote) {
    const now = new Date().toISOString();
    const requests = readLocalRequests();
    const idx = requests.findIndex((r) => r.id === requestId);
    if (idx === -1) throw new Error('ไม่พบคำขอเปลี่ยนเวรนี้แล้ว');
    if (requests[idx].status !== 'pending') throw new Error('คำขอนี้ถูกดำเนินการไปแล้ว');

    requests[idx] = {
      ...requests[idx],
      status: 'rejected',
      reviewedAt: now,
      reviewedBy: reviewerLabel,
      ...(reviewNote?.trim() ? { reviewNote: reviewNote.trim() } : {}),
    };
    localStorage.setItem(LOCAL_REQUESTS_KEY, JSON.stringify(requests));
    notifyLocal();
  },

  async saveShiftChange(input) {
    const now = new Date().toISOString();
    const cleanedDoctor = input.newDoctor.trim();
    const cleanedEditor = input.editorName.trim();
    const cleanedLicense = input.medicalLicense.trim();
    const cleanedNote = input.note?.trim() || '';

    const schedules = readLocalSchedules();
    const liveRules = readLocalRules();
    const monthMap = { ...(schedules[input.monthKey] ?? {}) };
    const liveFixedDoctor = getFixedDoctorForDate(parseDateKey(input.dateKey), liveRules);
    const livePrevDoctor =
      monthMap[input.dateKey]?.doctor?.trim() || liveFixedDoctor;

    if (livePrevDoctor === cleanedDoctor) {
      throw new Error(`แพทย์ผู้อยู่เวรวันที่ ${formatThaiDateShort(input.dateKey)} เป็น ${cleanedDoctor} อยู่แล้ว`);
    }

    if (cleanedDoctor === liveFixedDoctor) {
      delete monthMap[input.dateKey];
    } else {
      monthMap[input.dateKey] = {
        doctor: cleanedDoctor,
        updatedBy: cleanedEditor,
        medicalLicense: cleanedLicense,
        updatedAt: now,
        ...(cleanedNote ? { note: cleanedNote } : {}),
      };
    }

    schedules[input.monthKey] = monthMap;
    localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(schedules));

    const logs = readLocalLogs();
    logs.unshift({
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      monthKey: input.monthKey,
      dateKey: input.dateKey,
      weekday: input.weekday,
      previousDoctor: livePrevDoctor,
      newDoctor: cleanedDoctor,
      fixedDoctor: liveFixedDoctor,
      editorName: cleanedEditor,
      medicalLicense: cleanedLicense,
      createdAt: now,
      ...(cleanedNote ? { note: cleanedNote } : {}),
    });
    localStorage.setItem(LOCAL_LOGS_KEY, JSON.stringify(logs));
    notifyLocal();
  },

  async saveDirectSwap(input) {
    const now = new Date().toISOString();
    const cleanedEditor = input.editorName.trim();
    const cleanedLicense = input.medicalLicense.trim();
    const cleanedNote = input.note?.trim() || '';
    const legs: SwapLegTarget[] = [
      {
        ...input.firstLeg,
        requestedDoctor: input.firstLeg.requestedDoctor.trim(),
      },
      {
        ...input.secondLeg,
        requestedDoctor: input.secondLeg.requestedDoctor.trim(),
      },
    ];

    const schedules = readLocalSchedules();
    const logs = readLocalLogs();
    const liveRules = readLocalRules();

    const legLiveState = legs.map((leg) => {
      const monthMap = schedules[leg.monthKey] ?? {};
      const liveFixedDoctor = getFixedDoctorForDate(parseDateKey(leg.dateKey), liveRules);
      const livePrevDoctor = monthMap[leg.dateKey]?.doctor?.trim() || liveFixedDoctor;
      return { leg, liveFixedDoctor, livePrevDoctor };
    });

    const drifted = legLiveState
      .filter(({ leg, livePrevDoctor }) => livePrevDoctor !== leg.previousDoctor)
      .map(({ leg, livePrevDoctor }) => ({
        dateKey: leg.dateKey,
        expectedDoctor: leg.previousDoctor,
        liveDoctor: livePrevDoctor,
      }));
    if (drifted.length > 0) {
      throw new Error(formatStaleSwapError(drifted));
    }

    for (let i = 0; i < legLiveState.length; i++) {
      const { leg, liveFixedDoctor, livePrevDoctor } = legLiveState[i];
      const partnerLeg = legs[1 - i];
      const monthMap = { ...(schedules[leg.monthKey] ?? {}) };

      if (leg.requestedDoctor === liveFixedDoctor) {
        delete monthMap[leg.dateKey];
      } else {
        monthMap[leg.dateKey] = {
          doctor: leg.requestedDoctor,
          updatedBy: cleanedEditor,
          medicalLicense: cleanedLicense,
          updatedAt: now,
          ...(cleanedNote ? { note: cleanedNote } : {}),
        };
      }
      schedules[leg.monthKey] = monthMap;

      logs.unshift({
        id: `local-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        monthKey: leg.monthKey,
        dateKey: leg.dateKey,
        weekday: leg.weekday,
        previousDoctor: livePrevDoctor,
        newDoctor: leg.requestedDoctor,
        fixedDoctor: liveFixedDoctor,
        editorName: cleanedEditor,
        medicalLicense: cleanedLicense,
        swapWithDateKey: partnerLeg.dateKey,
        createdAt: now,
        ...(cleanedNote ? { note: cleanedNote } : {}),
      });
    }

    localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(schedules));
    localStorage.setItem(LOCAL_LOGS_KEY, JSON.stringify(logs));
    notifyLocal();
  },

  async saveFixedRules(rules) {
    localStorage.setItem(
      LOCAL_RULES_KEY,
      JSON.stringify({ ...rules, updatedAt: new Date().toISOString() })
    );
    notifyLocal();
  },
};

export { localStorageService };

export const storageService: ShiftStorageService = isFirebaseConfigured
  ? firebaseStorage
  : localStorageService;
