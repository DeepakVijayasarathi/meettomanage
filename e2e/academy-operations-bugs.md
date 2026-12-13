# Academy operations browser audit

The reproduction steps were run in the Chromium E2E suite against the local web app with controlled API responses. The regression checks are in [academy-operations.spec.ts](academy-operations.spec.ts).

## QA-001 · Staff monitor drops the tenant URL

- **Reproduce:** Open the academy's **Admin → Sessions** page and click **Join** beside a session with a valid meeting room.
- **Observed:** The new tab opens at `/staff/live/<session-id>`.
- **Expected:** The new tab keeps the academy prefix and opens at `/t/<tenant>/staff/live/<session-id>`.
- **Impact:** A tenant-specific action opens the unscoped route. The URL regression is reproduced. Whether a deployed environment recovers the tenant from its stored session was outside this check.
- **Code:** [Admin Sessions](../src/features/admin/Sessions.tsx). The same unscoped URL construction appears in the admin calendar, coordinator calendar, and sub-admin sessions.

## QA-002 · A late student is counted differently in the same attendance screen

- **Reproduce:** Open **Teacher → Attendance & Records** for a completed class where the only student has attendance status `Late`. Open **View summary**.
- **Observed:** The table shows **0/1 present**. The summary shows **Present** with the note **Joined late**.
- **Expected:** The table and detail use the same counting rule. Under the detail's current rule, the table should show **1/1 present**.
- **Impact:** Teachers see conflicting attendance results for the same student. The average attendance card uses the same present-only rule as the table.
- **Code:** [Teacher Attendance](../src/features/teacher/Attendance.tsx).

The local suite verifies form validation, submitted requests, redirects, and displayed results using fixtures. Actual tenant database provisioning, media, persisted attendance, payout calculation, and usage metering require an isolated staging environment with real services and seeded test records.
