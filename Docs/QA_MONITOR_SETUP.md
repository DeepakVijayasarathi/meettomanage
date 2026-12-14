# QA Monitor: browser runs from the Platform console

Platform -> QA Monitor has two kinds of button.

| Button | Where it runs | Needs |
|---|---|---|
| **Run smoke now** (Smoke tab) | Inside the API: anonymous GET checks of the API and public pages | Nothing, works after deploy |
| **Run in browser** (every tab) | Jenkins job `meettomanageQA`, a real Playwright browser | The one-time setup below |

Results from either button are stored as normal test runs and appear on the page. A browser run submits its own results when it finishes (a few minutes for smoke, longer for regression and UAT).

## One-time setup

1. **Jenkins job.** New item -> Pipeline, name `meettomanageQA`. Definition: "Pipeline script from SCM", Git, the web repo, branch `main`, script path `Jenkinsfile.qa`. Do not add a build trigger: only the QA Monitor and people start it.
2. **Jenkins credentials** (Manage Jenkins -> Credentials, kind "Username with password"):
   - `m2m-qa-admin`: the email and PIN of the **test** tenant's admin. Never a customer tenant: the regression and UAT levels create `QA-TEST` data and then delete it.
   - `m2m-qa-platform`: a Platform administrator that is used only to submit results.
3. **A Jenkins API token.** Create (or reuse) a Jenkins user that can Build `meettomanageQA`, and generate an API token for it (user -> Configure -> API Token).
4. **Tell the API about Jenkins** with environment variables on the `meettomanagebackend` container (never in a committed file):

   ```
   QaRunner__JenkinsUrl=https://<your-jenkins-host>
   QaRunner__User=<jenkins user>
   QaRunner__ApiToken=<that user's API token>
   QaRunner__Job=meettomanageQA        # optional, this is the default
   ```

   Restart the container. Until these are set the buttons say browser runs are not set up.

## Behaviour

- Only one browser run at a time (the API refuses a second while one is queued or running, and the job itself does not run concurrently).
- The API reports `GET /api/platform/test-runs/browser/status` (configured, queued, running, last result) and the page polls it while a run is active.
- A failing test fails the Jenkins build as well; the per-test detail is in the QA Monitor.
- From a terminal the same suite runs with `node scripts/qa-run.mjs --only live --level <smoke|regression|uat> --submit`.
