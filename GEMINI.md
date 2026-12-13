# THAMC Night Shift — Project Memory & Rules

## Overview & Deployment
- **App:** Internal Medicine night shift schedule for Thammasat Medical Center (THAMC), starting Jan 2027 (`MIN_YEAR = 2027`).
- **Stack:** Vite + React 19 + TypeScript (strict) + Tailwind CSS v4 + Firebase (Firestore + Auth) + ExcelJS (lazy-loaded).
- **Live URL:** `https://nicejazaa7.github.io/thamc-night-shift/` (GitHub Actions deploys on push to `main`).
- **Firebase Project:** `thamc-night-shift` (authorized domain includes `nicejazaa7.github.io`).
- **Commands:**
  - Test & build: `npm test` (Vitest) and `npm run build` (`tsc -b && vite build`).
  - Deploy Firestore rules: `firebase deploy --only firestore:rules` (required whenever `firestore.rules` changes).

## Security & Role Model
- **Doctors never log in:** The link is shared in a private group, but link leakage is possible. Never require doctor accounts.
- **Master-only authentication:** Master signs in via **Google (Gmail)** (primary in `MasterAuthModal.tsx`, with collapsible Email/Password fallback).
- **Server-side enforcement (`firestore.rules`):** Master privileges are checked via `exists(/databases/$(database)/documents/admins/$(request.auth.uid))`. Never hardcode Master UID or email in the repo.
- **Write permissions:**
  - Anonymous doctors can only create strictly validated `status: 'pending'` documents in `shiftRequests` (`replace` or `swap`).
  - Only Master can write `schedules/{monthKey}`, `changeLogs/{logId}`, `config/fixedRules`, or update `shiftRequests` from `pending` to `approved`/`rejected`.
- **Pending-date lock:** Once a date has a pending request (single-day or either leg of a swap), doctors cannot submit another request touching that date until Master approves or rejects the existing one (enforced in `ScheduleTable.tsx`, `EditShiftModal.tsx`, and `storageService.ts`).

## Workflow & UI Conventions
- **Wording:** Use **เปลี่ยนเวร / อยู่แทน** for single-day replacement and **แลกเวร** for paired swaps (never write `แลกเวร (2 วัน)`).
- **Swap (`แลกเวร`):** Supports both same-month and cross-month pairs, normalized earlier-date-first (`buildNormalizedSwapPair`). Both doctors and Master can swap.
- **Pending Queue (`PendingRequestsTab.tsx`):** Pending items are grouped by date and sorted chronologically `1–31` per month; reviewed items sort most-recent-first.
- **Transactional writes (`storageService.ts`):** `approveShiftRequest`, `saveShiftChange`, and `saveDirectSwap` all run inside Firestore `runTransaction` reading live `config/fixedRules` and `schedules/{monthKey}`. Stale swaps (where either leg's live doctor drifted) are blocked from approval.
- **Fixed Matrix (`FixedRulesTab.tsx`):** Read-only for doctors; Master-only edit/reset with 2-step confirmation and `normalizeFixedRules` trimming/validation.
- **Validation UX (`EditShiftModal.tsx`):** Do not show eager amber warnings for untouched fields; show bottom hints only for real blockers (pending lock or unchanged doctor) and validate missing fields on submit.

## Mobile Requirements (iOS Safari, Android Chrome, LINE WebView)
- Doctors frequently open the link inside LINE's in-app browser; Master uses Safari/Chrome for Google OAuth.
- Use `text-base` (16px) on mobile `<input>` elements to prevent iOS Safari auto-zoom.
- Keep `overflow-x: clip` (not `hidden`) on `html, body` to avoid breaking sticky headers on iOS Safari.
- Respect `env(safe-area-inset-bottom)` on page padding, modal footers, and toasts.
- Keep `URL.revokeObjectURL` deferred (10s) in `excelExport.ts` so iOS Safari completes `.xlsx` downloads.
- Gate `Export .xlsx` and `liveDoctorByDate` drift checks on `rulesLoaded` and `!isMonthLoading` so stale/unloaded snapshots never leak into exports or false stale-swap locks.
