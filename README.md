# CampusFlow — Intelligent Campus Disruption Recovery

**Vertical:** Campus | **Challenge:** Build Smarter Ecosystems | **Developer:** Utkarsh

CampusFlow repairs an existing college timetable after unexpected faculty absence or room/laboratory closure. The target user is a timetable coordinator. The local problem is a hypothesis, not a claim about any named college's actual operations.

## Try it

The separately packaged ready-to-run preview includes compiled files. Extract it, open a terminal in the extracted folder and run `node scripts/preview.mjs` using Node.js 22 (the tested version was 22.16.0). Open http://127.0.0.1:4173/ in a browser. No package installation, external API or internet connection is needed for the preview. Do not double-click the HTML file: module and worker loading requires HTTP. This is localhost, not a publicly deployed URL.

## Source development

The project uses strict TypeScript, HTML and CSS with native browser APIs. The approved React/Vite stack could not be installed in the implementation environment because npm DNS resolution failed; the domain and application modules are framework-independent to support migration later. The only declared development dependency is TypeScript 5.8.3. Install it with `npm install` on an authorized, network-enabled development machine, or use an existing compatible TypeScript compiler. No dependency lockfile has been generated. Run:

- `npm run typecheck`
- `npm test` (builds the project and runs Node's test runner)
- `npm run build`
- `npm run preview`

For browser regression checks, use `python tests/browser_test.py` with an authorized Python Playwright and Chromium installation. Set CHROMIUM_PATH to the browser executable if needed. These tests were authored but could not run past initial navigation due to an administrator URL-blocking policy in the implementation environment. Do not interpret them as passing.

## Demo workflow

1. Default: Room 201 unavailable Monday 09:00–10:00.
2. Generate recovery plans. Inspect the returned alternatives and before/after assignments.
3. Apply the selected plan, inspect the updated timetable, then undo or reset.
4. Try Faculty 01 unavailable Monday 09:00–10:00 or Lab A unavailable Wednesday 09:00–10:00.
5. Try Lab C (unused) to see NO_IMPACT. For an infeasible example, select a faculty absence and enable room-only mode; it cannot change the absent faculty or their time. Reset to end a scenario.

The dataset is entirely synthetic: 60 sessions, 12 faculty, six groups, seven classrooms and three labs. A session may occupy more than one atomic slot. The current UI supports a single day per disruption; the domain solver supports multiple days. Up to four affected sessions per scenario. The demo keeps unaffected sessions fixed and requires explicit plan application.

## Architecture and algorithm

Client-side layered modular monolith: presentation -> application state -> independent domain engine. A Web Worker executes the solver; LocalStorage stores a bounded single-scenario state. The engine uses candidate filtering, indexed resource occupancy, minimum-candidate ordering, bounded backtracking and safe branch-and-bound pruning. It retains up to three distinct valid alternatives. Every complete candidate returned is validated against the full timetable. Apply revalidates and recomputes the cost. See docs/ARCHITECTURE.md.

Hard constraints cover resource and group conflicts, capacity, faculty qualification/authorization, availability, room type/equipment, duration, slot continuity, disruption restrictions, session identity and unaffected-session preservation. Penalty weights: time-of-day 50, day 40, faculty 30, room 10, newly introduced group gaps 5. These are heuristic weights. A lower score is preferred. Bounded search can return limited results; INFEASIBLE is only reported if no feasible plan exists within the examined frozen-session scope after a complete search (including sound pruning). No claim of unrestricted global optimality is made.

## Verification and limitations

- TypeScript typecheck and production compilation passed locally.
- 40 automated domain/state tests passed; browser E2E was blocked by the implementation environment. See docs/VERIFICATION.md.
- The target public repository is `codewithutkarsh12/CampusFlow` on `main`. Source publication and a successful hosted build must be verified separately. The source archive excludes Git metadata and build output.
- Synthetic local sandbox only, not an authenticated or synchronized institutional system. Single active scenario; reset clears scenario history. LocalStorage is not secure storage and concurrent tabs are not a transactional database. Storage events invalidate old plans, but simultaneous writes are not guaranteed atomic across tabs.
- No automated accessibility audit or rendered visual verification completed. The interface implements semantic controls, focus styles, responsive CSS and reduced-motion handling; conformance has not been certified.
- No paid services or external runtime dependencies. No secret values or real student data needed. No external design assets were copied.
- AI-assisted development: the code and documentation were generated with ChatGPT under the participant's scoped authorization. Confirm any additional organizer disclosure or tool restrictions before submission.

## Deployment (Vercel)

Use the existing CampusFlow Vercel project connected to the target repository. The repository must contain the complete source on `main`. The checked-in `vercel.json` uses the Other framework preset, `npm install`, `npm test` (which compiles the app and executes the test suite), and `dist` output. Node.js 22.x is specified in package.json. No environment variables or API keys are required.

Verify the remote build logs, all browser flows, public access without authentication, repository size and branch count before competition submission. Security headers in vercel.json are proposed release configuration and require hosted verification.

Public application URL: pending verification.
