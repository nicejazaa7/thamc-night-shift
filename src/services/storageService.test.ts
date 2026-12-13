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

  it('blocks approving Swap #2 after Swap #1 changes the shared date (6th/12th/13th scenario)', async () => {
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

    // Both swaps submitted while Swap #1 is still unapproved
    await localStorageService.submitShiftRequest({
      requestType: 'swap',
      ...pair1.firstLeg,
      swapTarget: pair1.secondLeg,
      editorName: 'อัศนี',
      medicalLicense: '11111',
    });
    await localStorageService.submitShiftRequest({
      requestType: 'swap',
      ...pair2.firstLeg,
      swapTarget: pair2.secondLeg,
      editorName: 'กัญจน์',
      medicalLicense: '22222',
    });

    let allRequests: ShiftChangeRequest[] = [];
    const unsub = localStorageService.subscribeShiftRequests(
      (list) => {
        allRequests = list;
      },
      () => {}
    );
    unsub();

    const swap1 = allRequests.find((r) => r.dateKey === '2027-01-06')!;
    const swap2 = allRequests.find((r) => r.dateKey === '2027-01-12')!;

    // Approving Swap #1 succeeds: 6th -> สรวิศ, 13th -> อัศนี
    await localStorageService.approveShiftRequest(swap1.id, 'Master');
    const overridesAfter1 = await localStorageService.getMonthOverrides('2027-01');
    expect(overridesAfter1['2027-01-06']?.doctor).toBe('สรวิศ');
    expect(overridesAfter1['2027-01-13']?.doctor).toBe('อัศนี');

    // Approving stale Swap #2 MUST abort so สรวิศ isn't duplicated and อัศนี isn't dropped
    await expect(
      localStorageService.approveShiftRequest(swap2.id, 'Master')
    ).rejects.toThrow('ไม่สามารถอนุมัติแลกเวรได้');

    // Verify schedule remained clean and Swap #2 is still pending (ready to reject)
    const overridesAfter2 = await localStorageService.getMonthOverrides('2027-01');
    expect(overridesAfter2['2027-01-06']?.doctor).toBe('สรวิศ');
    expect(overridesAfter2['2027-01-12']).toBeUndefined(); // still กัญจน์ (fixed)
    expect(overridesAfter2['2027-01-13']?.doctor).toBe('อัศนี');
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
});
