import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_FIXED_RULES } from '../data/defaultRules';
import type { ShiftChangeRequest } from '../types/schedule';
import { buildMonthRows, buildNormalizedSwapPair } from '../utils/scheduleEngine';
import { localStorageService } from './storageService';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('storageService stale-swap safeguards', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('blocks submitting overlapping requests until Master approves or rejects the pending one', async () => {
    // Jan 2027 initial fixed schedule:
    // 2027-01-06 (Wed Wk1) = อัศนี
    // 2027-01-12 (Tue <=15) = กัญจน์
    // 2027-01-13 (Wed Wk2) = สรวิศ
    const janRows = buildMonthRows(2027, 0, DEFAULT_FIXED_RULES, {});
    const jan6 = janRows[5];
    const jan12 = janRows[11];
    const jan13 = janRows[12];
    expect(jan6.currentDoctor).toBe('อัศนี');
    expect(jan12.currentDoctor).toBe('กัญจน์');
    expect(jan13.currentDoctor).toBe('สรวิศ');

    const pair1 = buildNormalizedSwapPair(jan6, jan13);
    const pair2 = buildNormalizedSwapPair(jan12, jan13);
    expect(pair1.ok).toBe(true);
    expect(pair2.ok).toBe(true);
    if (!pair1.ok || !pair2.ok) return;

    // Swap #1 (6th ⇄ 13th) submitted and waiting for Master
    await localStorageService.submitShiftRequest({
      requestType: 'swap',
      ...pair1.firstLeg,
      swapTarget: pair1.secondLeg,
      editorName: 'อัศนี',
      medicalLicense: '11111',
    });

    // Submitting Swap #2 touching 13th MUST be blocked while Swap #1 is pending
    await expect(
      localStorageService.submitShiftRequest({
        requestType: 'swap',
        ...pair2.firstLeg,
        swapTarget: pair2.secondLeg,
        editorName: 'กัญจน์',
        medicalLicense: '22222',
      })
    ).rejects.toThrow('มีคำขอเปลี่ยนเวรที่รออนุมัติอยู่แล้ว');

    // Submitting a single-day replace on 6th MUST also be blocked
    await expect(
      localStorageService.submitShiftRequest({
        requestType: 'replace',
        monthKey: '2027-01',
        dateKey: '2027-01-06',
        weekday: 'Wed',
        fixedDoctor: 'อัศนี',
        previousDoctor: 'อัศนี',
        requestedDoctor: 'วิทวัส',
        editorName: 'วิทวัส',
        medicalLicense: '33333',
      })
    ).rejects.toThrow('มีคำขอเปลี่ยนเวรที่รออนุมัติอยู่แล้ว');

    let allRequests: ShiftChangeRequest[] = [];
    const unsub = localStorageService.subscribeShiftRequests(
      (list) => {
        allRequests = list;
      },
      () => {}
    );
    unsub();

    const swap1 = allRequests.find((r) => r.dateKey === '2027-01-06')!;

    // Master approves Swap #1 -> 6th becomes สรวิศ, 13th becomes อัศนี
    await localStorageService.approveShiftRequest(swap1.id, 'Master');
    const overridesAfter1 = await localStorageService.getMonthOverrides('2027-01');
    expect(overridesAfter1['2027-01-06']?.doctor).toBe('สรวิศ');
    expect(overridesAfter1['2027-01-13']?.doctor).toBe('อัศนี');

    // Now กัญจน์ can submit a fresh swap (12th กัญจน์ ⇄ 13th อัศนี) against the updated schedule
    const updatedRows = buildMonthRows(2027, 0, DEFAULT_FIXED_RULES, overridesAfter1);
    const freshPair = buildNormalizedSwapPair(updatedRows[11], updatedRows[12]);
    expect(freshPair.ok).toBe(true);
    if (!freshPair.ok) return;
    expect(freshPair.secondLeg.previousDoctor).toBe('อัศนี');

    await localStorageService.submitShiftRequest({
      requestType: 'swap',
      ...freshPair.firstLeg,
      swapTarget: freshPair.secondLeg,
      editorName: 'กัญจน์',
      medicalLicense: '22222',
    });
  });

  it('blocks approving a pending swap if Master direct-edited one of its dates in the meantime', async () => {
    const janRows = buildMonthRows(2027, 0, DEFAULT_FIXED_RULES, {});
    const pair1 = buildNormalizedSwapPair(janRows[5], janRows[12]); // 6th & 13th
    expect(pair1.ok).toBe(true);
    if (!pair1.ok) return;

    await localStorageService.submitShiftRequest({
      requestType: 'swap',
      ...pair1.firstLeg,
      swapTarget: pair1.secondLeg,
      editorName: 'อัศนี',
      medicalLicense: '11111',
    });

    // Master direct-edits 13th before reviewing the pending swap
    await localStorageService.saveShiftChange({
      monthKey: '2027-01',
      dateKey: '2027-01-13',
      weekday: 'Wed',
      fixedDoctor: 'สรวิศ',
      previousDoctor: 'สรวิศ',
      newDoctor: 'พิชญุตม์พงศ์',
      editorName: 'Master',
      medicalLicense: '99999',
    });

    let allRequests: ShiftChangeRequest[] = [];
    const unsub = localStorageService.subscribeShiftRequests(
      (list) => {
        allRequests = list;
      },
      () => {}
    );
    unsub();

    await expect(
      localStorageService.approveShiftRequest(allRequests[0].id, 'Master')
    ).rejects.toThrow('ไม่สามารถอนุมัติแลกเวรได้');
  });

  it('blocks stale Master direct swap if one leg changed before saving', async () => {
    const janRows = buildMonthRows(2027, 0, DEFAULT_FIXED_RULES, {});
    const pair = buildNormalizedSwapPair(janRows[5], janRows[12]); // 6th & 13th
    expect(pair.ok).toBe(true);
    if (!pair.ok) return;

    // Another edit changes 13th to พิชญุตม์พงศ์ first
    await localStorageService.saveShiftChange({
      monthKey: '2027-01',
      dateKey: '2027-01-13',
      weekday: 'Wed',
      fixedDoctor: 'สรวิศ',
      previousDoctor: 'สรวิศ',
      newDoctor: 'พิชญุตม์พงศ์',
      editorName: 'Master',
      medicalLicense: '99999',
    });

    await expect(
      localStorageService.saveDirectSwap({
        firstLeg: pair.firstLeg,
        secondLeg: pair.secondLeg,
        editorName: 'Master',
        medicalLicense: '99999',
      })
    ).rejects.toThrow('ไม่สามารถอนุมัติแลกเวรได้');
  });

  it('uses live previousDoctor and blocks no-op direct single-day edits in saveShiftChange', async () => {
    // First Master changes Jan 13 from สรวิศ -> พิชญุตม์พงศ์
    await localStorageService.saveShiftChange({
      monthKey: '2027-01',
      dateKey: '2027-01-13',
      weekday: 'Wed',
      fixedDoctor: 'สรวิศ',
      previousDoctor: 'สรวิศ',
      newDoctor: 'พิชญุตม์พงศ์',
      editorName: 'Master A',
      medicalLicense: '99999',
    });

    // Stale second save to the same doctor is rejected
    await expect(
      localStorageService.saveShiftChange({
        monthKey: '2027-01',
        dateKey: '2027-01-13',
        weekday: 'Wed',
        fixedDoctor: 'สรวิศ',
        previousDoctor: 'สรวิศ',
        newDoctor: 'พิชญุตม์พงศ์',
        editorName: 'Master B',
        medicalLicense: '88888',
      })
    ).rejects.toThrow('อยู่แล้ว');

    // Second save to a different doctor records live previousDoctor (พิชญุตม์พงศ์, not stale สรวิศ)
    await localStorageService.saveShiftChange({
      monthKey: '2027-01',
      dateKey: '2027-01-13',
      weekday: 'Wed',
      fixedDoctor: 'สรวิศ',
      previousDoctor: 'สรวิศ',
      newDoctor: 'เสฏฐวุฒิ',
      editorName: 'Master B',
      medicalLicense: '88888',
    });

    let latestLogs: { previousDoctor: string; newDoctor: string }[] = [];
    const unsub = localStorageService.subscribeChangeLogs(
      '2027-01',
      (logs) => {
        latestLogs = logs;
      },
      () => {}
    );
    unsub();

    expect(latestLogs[0]?.previousDoctor).toBe('พิชญุตม์พงศ์');
    expect(latestLogs[0]?.newDoctor).toBe('เสฏฐวุฒิ');
  });

  it('blocks approving a drifted single-day replace request when live doctor already matches requestedDoctor', async () => {
    // Doctor submits Jan 13: สรวิศ -> พิชญุตม์พงศ์
    await localStorageService.submitShiftRequest({
      requestType: 'replace',
      monthKey: '2027-01',
      dateKey: '2027-01-13',
      weekday: 'Wed',
      fixedDoctor: 'สรวิศ',
      previousDoctor: 'สรวิศ',
      requestedDoctor: 'พิชญุตม์พงศ์',
      editorName: 'สรวิศ',
      medicalLicense: '11111',
      note: 'ขออยู่แทน',
    });

    // Master independently edits Jan 13 to พิชญุตม์พงศ์ first
    await localStorageService.saveShiftChange({
      monthKey: '2027-01',
      dateKey: '2027-01-13',
      weekday: 'Wed',
      fixedDoctor: 'สรวิศ',
      previousDoctor: 'สรวิศ',
      newDoctor: 'พิชญุตม์พงศ์',
      editorName: 'Master',
      medicalLicense: '99999',
      note: 'แก้โดยตรง',
    });

    let allRequests: ShiftChangeRequest[] = [];
    const unsubReq = localStorageService.subscribeShiftRequests(
      (list) => {
        allRequests = list;
      },
      () => {}
    );
    unsubReq();

    // Approving the outdated replace request must fail instead of logging พิชญุตม์พงศ์ -> พิชญุตม์พงศ์
    await expect(
      localStorageService.approveShiftRequest(allRequests[0].id, 'Master')
    ).rejects.toThrow('อยู่แล้ว');

    let latestLogs: { previousDoctor: string; newDoctor: string }[] = [];
    const unsubLogs = localStorageService.subscribeChangeLogs(
      '2027-01',
      (logs) => {
        latestLogs = logs;
      },
      () => {}
    );
    unsubLogs();
    expect(latestLogs).toHaveLength(1);
    expect(latestLogs[0]).toMatchObject({
      previousDoctor: 'สรวิศ',
      newDoctor: 'พิชญุตม์พงศ์',
    });
  });

  it('blocks doctor submissions while Premier freeze mode is active and unlocks when disabled or expired', async () => {
    await localStorageService.setPremierLock(true, 'Master');

    await expect(
      localStorageService.submitShiftRequest({
        requestType: 'replace',
        monthKey: '2027-01',
        dateKey: '2027-01-13',
        weekday: 'Wed',
        fixedDoctor: 'สรวิศ',
        previousDoctor: 'สรวิศ',
        requestedDoctor: 'พิชญุตม์พงศ์',
        editorName: 'สรวิศ',
        medicalLicense: '11111',
      })
    ).rejects.toThrow('โหมด Premier');

    // Simulate expired Premier lock (30-min inactivity auto-unlock)
    localStorage.setItem(
      'thamc_shift_premier_v1',
      JSON.stringify({ enabled: true, expiresAtMs: Date.now() - 1000 })
    );

    await localStorageService.submitShiftRequest({
      requestType: 'replace',
      monthKey: '2027-01',
      dateKey: '2027-01-13',
      weekday: 'Wed',
      fixedDoctor: 'สรวิศ',
      previousDoctor: 'สรวิศ',
      requestedDoctor: 'พิชญุตม์พงศ์',
      editorName: 'สรวิศ',
      medicalLicense: '11111',
    });

    // Turning Premier OFF explicitly also allows submission on another date
    await localStorageService.setPremierLock(true, 'Master');
    await localStorageService.setPremierLock(false, 'Master');

    await localStorageService.submitShiftRequest({
      requestType: 'replace',
      monthKey: '2027-01',
      dateKey: '2027-01-06',
      weekday: 'Wed',
      fixedDoctor: 'อัศนี',
      previousDoctor: 'อัศนี',
      requestedDoctor: 'กัญจน์',
      editorName: 'อัศนี',
      medicalLicense: '22222',
    });
  });
});
