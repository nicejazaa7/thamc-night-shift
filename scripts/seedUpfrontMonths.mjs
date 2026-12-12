import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { initializeApp } from 'firebase/app';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';

function loadEnvLocal() {
  const raw = readFileSync(resolve(process.cwd(), '.env.local'), 'utf-8');
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

const WEEKDAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const DEFAULT_MATRIX = {
  1: { Sun: 'อัศนี', Mon: 'ณฐอร', Tue: 'กัญจน์', Wed: 'อัศนี', Thu: 'วิทวัส', Fri: 'โชติวัฒน์', Sat: 'กีรติ' },
  2: { Sun: 'อัศนี', Mon: 'ณฐอร', Tue: 'กัญจน์', Wed: 'สรวิศ', Thu: 'กัญจน์', Fri: 'วงศธร', Sat: 'ธัญญ์รวี' },
  3: { Sun: 'อัศนี', Mon: 'ณฐอร', Tue: 'ศุภวิทย์', Wed: 'อัศนี', Thu: 'วิทวัส', Fri: 'โชติวัฒน์', Sat: 'กีรติ' },
  4: { Sun: 'อัศนี', Mon: 'ณฐอร', Tue: 'ศุภวิทย์', Wed: 'สรวิศ', Thu: 'วิทวัส', Fri: 'วงศธร', Sat: 'ธัญญ์รวี' },
  5: { Sun: 'อัศนี', Mon: 'อัศนี', Tue: 'ศุภวิทย์', Wed: 'อัศนี', Thu: 'วิทวัส', Fri: 'โชติวัฒน์', Sat: 'กีรติ' },
};

const REGULAR_DOCTORS = [
  'อัศนี', 'ณฐอร', 'กัญจน์', 'ศุภวิทย์', 'สรวิศ',
  'วิทวัส', 'โชติวัฒน์', 'วงศธร', 'กีรติ', 'ธัญญ์รวี',
];

const PART_TIME_DOCTORS = ['พิชญุตม์พงศ์', 'เสฏฐวุฒิ'];

const UPFRONT_MONTHS = [
  { year: 2027, monthIndex0: 0 }, // 2027-01
  { year: 2027, monthIndex0: 1 }, // 2027-02
  { year: 2027, monthIndex0: 2 }, // 2027-03
  { year: 2027, monthIndex0: 3 }, // 2027-04
  { year: 2027, monthIndex0: 4 }, // 2027-05
];

function buildBaseSchedule(year, monthIndex0) {
  const days = new Date(year, monthIndex0 + 1, 0).getDate();
  const base = {};
  for (let day = 1; day <= days; day++) {
    const d = new Date(year, monthIndex0, day);
    const weekday = WEEKDAY_KEYS[d.getDay()];
    const occ = Math.floor((day - 1) / 7) + 1;
    const doctor =
      weekday === 'Tue'
        ? day <= 15
          ? DEFAULT_MATRIX[1].Tue
          : DEFAULT_MATRIX[3].Tue
        : DEFAULT_MATRIX[occ][weekday];
    const mm = String(monthIndex0 + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    base[`${year}-${mm}-${dd}`] = doctor;
  }
  return base;
}

async function main() {
  const env = loadEnvLocal();
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  const db = getFirestore(app);
  const now = new Date().toISOString();

  // 1. Seed config/fixedRules if not already present
  const rulesRef = doc(db, 'config', 'fixedRules');
  const existingRules = await getDoc(rulesRef);
  if (!existingRules.exists()) {
    await setDoc(rulesRef, {
      matrix: DEFAULT_MATRIX,
      regularDoctors: REGULAR_DOCTORS,
      partTimeDoctors: PART_TIME_DOCTORS,
      tuesdaySplitDay15: true,
      updatedAt: now,
    });
    console.log('Seeded config/fixedRules');
  } else {
    console.log('config/fixedRules already exists — skipped');
  }

  // 2. Seed schedules/2026-12 through schedules/2027-05 (preserving any existing overrides)
  for (const { year, monthIndex0 } of UPFRONT_MONTHS) {
    const mm = String(monthIndex0 + 1).padStart(2, '0');
    const monthKey = `${year}-${mm}`;
    const ref = doc(db, 'schedules', monthKey);
    const snap = await getDoc(ref);
    const existingOverrides = snap.exists() ? snap.data().overrides ?? {} : {};
    const baseSchedule = buildBaseSchedule(year, monthIndex0);

    await setDoc(
      ref,
      {
        monthKey,
        overrides: existingOverrides,
        baseSchedule,
        initializedAt: snap.exists() ? snap.data().initializedAt ?? now : now,
      },
      { merge: true }
    );
    console.log(`Seeded schedules/${monthKey} (${Object.keys(baseSchedule).length} days)`);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
