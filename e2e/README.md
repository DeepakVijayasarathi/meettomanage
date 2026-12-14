# Web regression tests

From the web repository, run:

```powershell
npm ci
npx playwright install chromium
npm test -- --run
npm run test:e2e
```

Run just the classroom browser scenarios with `npm run test:e2e -- classroom.spec.ts`. Use `--headed` to see the browser. Failed local tests retain traces and screenshots in `test-results`. The web GitHub Actions workflow runs browser tests on pushes to main and pull requests, and publishes the Playwright report on failure.

From the backend repository, run `dotnet test iucs.meettomanage.api.sln`. Its existing GitHub Actions workflow runs the .NET tests. The backend suite exercises authentication and lockout, tenant isolation, join permissions and time windows, attendance and reconnects, class completion, and recording logic.

## Run tests from the UI

From the web repository, run `npm run test:dashboard` and open [the local test dashboard](http://127.0.0.1:9325/). Select **Classroom journey** or **All browser tests**, then click **Start tests**. Leave **Show test browser** checked to watch Chromium open and exercise the app. Watch the run output or click **Stop run** to cancel it. The latest completed report is available on the same page, and a stopped run keeps the previous report. The classroom report includes a camera preview screenshot. The dashboard runs local browser scenarios with synthetic camera and microphone devices. Use the staging command below for the live class.

Click **Download PDF** beside **Latest completed report** after a dashboard run finishes. The PDF includes totals, individual test results, durations, and failure details. Screenshots and traces remain in the HTML report.

Choose **Menu navigation** to audit all declared sidebar destinations and verify the rendered links for all 11 web roles and the operator console. The browser tests also exercise navigation through a menu for each role and confirm that the operator profile menu offers every Advanced destination.

Each **Classroom journey** case has a browser video in the HTML report, including personal rooms and guest joins. For hosted classes and demos, the tests also start the app's browser recorder, stop it, verify the uploaded bytes, then open **Teacher → Recordings** and play those same bytes within 180 seconds. The report includes the saved clip, a playback screenshot, and the measured time. Storage and conferencing are simulated for the local run. Personal rooms use server recording when configured. Their classroom report video shows the browser session itself.

From the web repository, run `npm run test:e2e:ui`. Click **Run all** at the top of the test list, or expand **classroom.spec.ts** and click the play button beside a test. Select a completed test to see its steps, assertions, and browser snapshots.

For a saved HTML report, run `npm run test:e2e` and then `npm run test:e2e:report`. The report shows the latest command-line run, including skipped tests and any failure attachments.

## Browser coverage

| Area | What is checked |
| --- | --- |
| Acquisition and access | Existing demo, payment consent, tenant login, cross-tenant session, page health and accessibility scenarios |
| Public pages and portal access | Every static marketing route registered in the app, selected standalone public pages, signed-out redirects for protected portal roots, and representative pages for teacher, parent, coordinator, admissions, management, and sub-admin |
| Admin and parent workflows | Admin department creation, search and deactivation, delegated department controls, parent access to admin pages, and parent support ticket creation and replies |
| Academy operations | Session scheduling, conflict feedback and cancellation, teacher attendance and earnings, short-class payout approval, tenant creation, self-service onboarding, and AI usage filters. Run `npm run test:e2e -- academy-operations.spec.ts classroom.spec.ts` or choose **Academy operations and classroom** in the dashboard. |
| Scheduled classroom | Teacher signs in and starts a regular class from the schedule. Browser checks cover prejoin, microphone, camera, screen sharing, reactions, chat, lobby admit and deny, mute all, roster search, layout, settings, shortcuts, activity tabs, recording options, the SignalR join call, and completion with class notes. Separate media checks exercise scheduled demos and regular classes in progress, carried forward, marked no-show within the join window, or already marked complete while still within the scheduled time. Cancelled and rescheduled entries must offer no Start action |
| Parent attendance journey | Parent signs in, joins via the class link, verifies media, raises and lowers a hand, and leaves. A separate scenario verifies that an access-denied join never opens meeting controls |
| Personal rooms and guest links | The host launches a personal room from the teacher dashboard. Guests join personal-room invitations, generic scheduled-class links, student-specific scheduled-class links, and demo links. Each case verifies the room, microphone behavior, camera frames, and incoming media |
| Live staging | Two separate sessions sign in through the real API, join the same Jitsi class, exchange chat in both directions, and verify the enrolled child's join and leave timestamps through the attendance API |

The default classroom browser tests substitute the API, SignalR, and Jitsi at their network or library boundaries. They exercise the real React routes, prejoin, native call UI and request handling. The .NET tests verify backend decisions and persistence separately. The staging test uses Chromium's synthetic camera and microphone devices.

## Live staging run

Use a dedicated staging tenant with active test teacher and parent accounts. Schedule a regular class during the join window, assign it to the teacher, and enroll the parent's child in the class batch. Configure the following environment variables in your shell or staging runner:

| Variable | Value |
| --- | --- |
| `E2E_STAGING_URL` | Staging web origin |
| `E2E_STAGING_TENANT` | Tenant slug |
| `E2E_STAGING_SESSION_ID` | Scheduled test session UUID |
| `E2E_STAGING_CHILD_ID` | UUID of the enrolled test child whose attendance will be checked |
| `E2E_TEACHER_EMAIL`, `E2E_TEACHER_PIN` | Test teacher credentials |
| `E2E_PARENT_EMAIL`, `E2E_PARENT_PIN` | Test parent credentials |

Run `npm run test:e2e -- classroom-live.spec.ts`. The run creates normal join, attendance, and chat activity in the staging session. The teacher leaves the session open. The staging scenario skips when the staging URL is unset. Use runner secrets for PINs. Screenshots, video, and traces are disabled for this scenario.

Set `E2E_STAGING_PERSONAL_RECORDING=1` to opt into the personal-room recording check on a scratch teacher account with automatic Jibri recording enabled. The test starts and leaves a personal meeting, polls **My meeting recordings** for the new recording, and requires playback within 180 seconds of leaving. This run creates an actual staging recording.

## Two-tenant isolation

Choose **Tenant isolation** in the dashboard to check browser routing and tenant-scoped requests with local fixtures. The PostgreSQL journey uses the same browser forms against the real API. It signs in to two scratch academies as admins, teachers, and parents, saves concurrently and sequentially, and checks both academies after reload. It also checks the tenant administrators' leave and support queues.

From the backend project, with PostgreSQL binaries installed and browser dependencies installed in the sibling web project:

```powershell
dotnet build iucs.meettomanage.api
python scripts/test_multitenancy.py --pg-bin 'C:/Program Files/PostgreSQL/17/bin' --temporary-postgres --browser-only
```

The harness starts a separate loopback PostgreSQL instance, provisions two temporary academies and their role accounts, runs Playwright, and removes the scratch data. From the web project, run `npm run test:e2e:report` to view the resulting HTML report.

To use an existing localhost PostgreSQL instance instead, run this from the backend project. The harness connects as `postgres`, creates uniquely named scratch databases, and removes them when it finishes.

```powershell
$dbCredential = [PSCredential]::new('postgres', (Read-Host 'Local PostgreSQL password' -AsSecureString))
$env:PGPASSWORD = $dbCredential.GetNetworkCredential().Password
try {
  python scripts/test_multitenancy.py --pg-bin 'C:/Program Files/PostgreSQL/17/bin' --pg-port 5432 --browser-only
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
```

## Other coverage gaps

See [the academy operations bug report](academy-operations-bugs.md) for issues reproduced in Chromium. The Playwright report marks their regression checks as expected failures while the defects are open.

The most important remaining classroom scenarios are the embedded Jitsi engine, whiteboard and quizzes across clients, real lobby admit and reject, recording through playback, guest and staff roles, reconnects, and browser-specific device behavior. Public page checks verify that pages render. Functional coverage for the wider portal still needs seeded journeys for enrollment, billing, reporting, and other role-specific actions. Links that require an existing record, token, or external integration need dedicated fixtures.
