# Assignment 4 progress

The teacher’s excerpt defines the RFI workflow, chainage rules, and approval-only progress. The PDF defines the MERN stack, module sequence, API details and assumptions for details the excerpt leaves open.

| Stage | Modules | Checkpoint | Status |
| --- | --- | --- | --- |
| 1 | M01–M02 | Four roles can log in and the admin can set up packages | Passed |
| 2 | M03–M04 | Draft submission checks prerequisite gaps, overlap, and concurrent submissions | Passed |
| 3 | M05–M06 | Inspection decisions and revision history work end to end | Passed |
| 4 | M07–M08 | Monthly targets and approval-derived progress match test data | Passed |
| 5 | M09 | Nine role-based screens and the progress dashboard connect to the API | Passed |
| 6 | M10 | Acceptance suite and clean local setup verified | Passed |

## Checkpoint evidence

| Modules | Main files | Verification |
| --- | --- | --- |
| M01–M02 | `backend/src/routes/accounts.js`, `backend/src/routes/packages.js`, `backend/src/seed.js`, `frontend/src/pages/admin.jsx` | Seed ran twice. API verified login, role checks, user management, fixed boundaries and layer-order locking. Browser verified the four seeded logins and PKG1 configuration. |
| M03–M04 | `backend/src/routes/rfis.js`, `backend/src/services/rfi.js`, `backend/src/utils/intervals.js` | API verified exact prerequisite gaps, adjacent approvals, package isolation, overlap rejection and one winner for two competing submissions. Browser showed the missing Embankment stretch and retained the Subgrade draft. |
| M05–M06 | `backend/src/services/rfi.js`, `frontend/src/pages/rfi.jsx` | API verified schedule, inspection, all three decisions, immutable outcomes and sequential revisions. Browser completed a partial approval and an approved revision of the remaining stretch. |
| M07–M08 | `backend/src/routes/reports.js`, `backend/src/utils/reporting.js` | Tests verified the monthly plan cap, Kolkata month boundary, partial approval totals and exact blocked stretches. A 500 m target with 400 m approved yielded −100 m variance, 2% completion and 80% achievement. |
| M09 | `frontend/src/main.jsx`, `frontend/src/pages/`, `frontend/src/style.css` | The production build passed. Browser verification covered all nine screens, the plan-versus-actual chart and the GSB chainage details. Subgrade actual increased from 400 m to 1,000 m after the revision. |
| M10 | `backend/test/`, package lockfiles, `README.md` | Clean-copy installs succeeded for both packages. All seven tests passed against local MongoDB and the frontend built from the clean copy. |

## Decisions from the project plan

- Chainages are package-local integer metres. Adjacent half-open ranges may touch.
- Drafts reserve no chainage. A partial decision reserves only the approved portions and each revision covers one contiguous rejected stretch.
- Plans are incremental and reports follow the Asia/Kolkata calendar.
- Users have one role each. Contractor RFIs are private to their owner, and engineers can view all RFIs.

## Implementation choices

- Report totals follow the selected month. The status counts and chainage map show current site conditions.
- An original draft receives a new number if it changes package or layer before submission. Revisions keep the source package, layer and rejected stretch.

