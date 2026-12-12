import {
  addDoc,
  collection,
  deleteField,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_FIXED_RULES } from '../data/defaultRules';
import type {
  ChangeLogEntry,
  CreateShiftRequestInput,
  FixedRulesConfig,
  SaveShiftChangeInput,
  ShiftChangeRequest,
  ShiftOverride,
} from '../types/schedule';
import { db, isFirebaseConfigured } from './firebase';

export type Unsubscribe = () => void;

export interface ShiftStorageService {
  readonly mode: 'firebase' | 'local';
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
  saveFixedRules(rules: FixedRulesConfig): Promise<void>;
}

// ---------- Firebase Firestore Implementation ----------

const firebaseStorage: ShiftStorageService = {
  mode: 'firebase',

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
    // For single-month queries, filter by monthKey and sort client-side
    // to avoid waiting on composite index provisioning.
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
    const q = query(colRef, orderBy('createdAt', 'desc'), limit(200));

    return onSnapshot(
      q,
      (snap) => {
        const items: ShiftChangeRequest[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ShiftChangeRequest, 'id'>),
        }));
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        onData(items);
      },
      (err) => onError(err)
    );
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

  async submitShiftRequest(input) {
    if (!db) throw new Error('Firestore is not initialized');
    const now = new Date().toISOString();
    const cleanedDoctor = input.requestedDoctor.trim();
    const cleanedEditor = input.editorName.trim();
    const cleanedLicense = input.medicalLicense.trim();
    const cleanedNote = input.note?.trim() || '';

    const payload: Omit<ShiftChangeRequest, 'id'> = {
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
      ...(cleanedNote ? { note: cleanedNote } : {}),
    };

    await addDoc(collection(db, 'shiftRequests'), payload);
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

      const scheduleRef = doc(firestore, 'schedules', reqData.monthKey);
      const scheduleSnap = await tx.get(scheduleRef);
      const existingOverrides = scheduleSnap.exists()
        ? ((scheduleSnap.data().overrides as Record<string, ShiftOverride>) ?? {})
        : {};
      const livePrevDoctor =
        existingOverrides[reqData.dateKey]?.doctor?.trim() || reqData.fixedDoctor;

      const cleanedDoctor = reqData.requestedDoctor.trim();
      const cleanedNote = reqData.note?.trim() || '';

      if (cleanedDoctor === reqData.fixedDoctor) {
        tx.set(
          scheduleRef,
          {
            monthKey: reqData.monthKey,
            overrides: {
              [reqData.dateKey]: deleteField(),
            },
          },
          { merge: true }
        );
      } else {
        const override: ShiftOverride = {
          doctor: cleanedDoctor,
          updatedBy: reqData.editorName,
          medicalLicense: reqData.medicalLicense,
          updatedAt: now,
          ...(cleanedNote ? { note: cleanedNote } : {}),
        };
        tx.set(
          scheduleRef,
          {
            monthKey: reqData.monthKey,
            overrides: {
              [reqData.dateKey]: override,
            },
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

      const logRef = doc(collection(firestore, 'changeLogs'));
      const logPayload: Omit<ChangeLogEntry, 'id'> = {
        monthKey: reqData.monthKey,
        dateKey: reqData.dateKey,
        weekday: reqData.weekday,
        previousDoctor: livePrevDoctor,
        newDoctor: cleanedDoctor,
        fixedDoctor: reqData.fixedDoctor,
        editorName: reqData.editorName,
        medicalLicense: reqData.medicalLicense,
        approvedBy: reviewerLabel,
        requestId,
        createdAt: now,
        ...(cleanedNote ? { note: cleanedNote } : {}),
      };
      tx.set(logRef, logPayload);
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
    const now = new Date().toISOString();
    const cleanedDoctor = input.newDoctor.trim();
    const cleanedEditor = input.editorName.trim();
    const cleanedLicense = input.medicalLicense.trim();
    const cleanedNote = input.note?.trim() || '';

    const batch = writeBatch(db);
    const scheduleRef = doc(db, 'schedules', input.monthKey);

    if (cleanedDoctor === input.fixedDoctor) {
      batch.set(
        scheduleRef,
        {
          monthKey: input.monthKey,
          overrides: {
            [input.dateKey]: deleteField(),
          },
        },
        { merge: true }
      );
    } else {
      const override: ShiftOverride = {
        doctor: cleanedDoctor,
        updatedBy: cleanedEditor,
        medicalLicense: cleanedLicense,
        updatedAt: now,
        ...(cleanedNote ? { note: cleanedNote } : {}),
      };
      batch.set(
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

    const logRef = doc(collection(db, 'changeLogs'));
    const logPayload: Omit<ChangeLogEntry, 'id'> = {
      monthKey: input.monthKey,
      dateKey: input.dateKey,
      weekday: input.weekday,
      previousDoctor: input.previousDoctor,
      newDoctor: cleanedDoctor,
      fixedDoctor: input.fixedDoctor,
      editorName: cleanedEditor,
      medicalLicense: cleanedLicense,
      createdAt: now,
      ...(cleanedNote ? { note: cleanedNote } : {}),
    };
    batch.set(logRef, logPayload);

    await batch.commit();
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

const localStorageService: ShiftStorageService = {
  mode: 'local',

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

  async submitShiftRequest(input) {
    const now = new Date().toISOString();
    const cleanedNote = input.note?.trim() || '';
    const requests = readLocalRequests();
    requests.unshift({
      id: `local-req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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

    const schedules = readLocalSchedules();
    const monthMap = { ...(schedules[req.monthKey] ?? {}) };
    const livePrevDoctor = monthMap[req.dateKey]?.doctor?.trim() || req.fixedDoctor;

    if (req.requestedDoctor === req.fixedDoctor) {
      delete monthMap[req.dateKey];
    } else {
      monthMap[req.dateKey] = {
        doctor: req.requestedDoctor,
        updatedBy: req.editorName,
        medicalLicense: req.medicalLicense,
        updatedAt: now,
        ...(req.note ? { note: req.note } : {}),
      };
    }
    schedules[req.monthKey] = monthMap;
    localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(schedules));

    requests[idx] = {
      ...req,
      status: 'approved',
      reviewedAt: now,
      reviewedBy: reviewerLabel,
      ...(reviewNote?.trim() ? { reviewNote: reviewNote.trim() } : {}),
    };
    localStorage.setItem(LOCAL_REQUESTS_KEY, JSON.stringify(requests));

    const logs = readLocalLogs();
    logs.unshift({
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      monthKey: req.monthKey,
      dateKey: req.dateKey,
      weekday: req.weekday,
      previousDoctor: livePrevDoctor,
      newDoctor: req.requestedDoctor,
      fixedDoctor: req.fixedDoctor,
      editorName: req.editorName,
      medicalLicense: req.medicalLicense,
      approvedBy: reviewerLabel,
      requestId,
      createdAt: now,
      ...(req.note ? { note: req.note } : {}),
    });
    localStorage.setItem(LOCAL_LOGS_KEY, JSON.stringify(logs));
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
    const monthMap = { ...(schedules[input.monthKey] ?? {}) };

    if (cleanedDoctor === input.fixedDoctor) {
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
      previousDoctor: input.previousDoctor,
      newDoctor: cleanedDoctor,
      fixedDoctor: input.fixedDoctor,
      editorName: cleanedEditor,
      medicalLicense: cleanedLicense,
      createdAt: now,
      ...(cleanedNote ? { note: cleanedNote } : {}),
    });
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

export const storageService: ShiftStorageService = isFirebaseConfigured
  ? firebaseStorage
  : localStorageService;
