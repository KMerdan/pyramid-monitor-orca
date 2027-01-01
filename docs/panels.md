# Reading the sidebar

The sidebar opens in Japanese by default. Select **EN** in the header
to use the English labels in this guide. Select **日本語** to switch back.
Task titles, acceptance criteria and other project text keep their original
language.

Orca selects the current worktree. The worker subscribes to one Monitor
snapshot for each open panel. A workspace change clears the old view.
The footer shows source freshness and the UTC observation time. A clean
stop can leave a valid empty route list with no socket. The panel retries
in that case. With the service running, a missing grant requires action in
Monitor. See the [local connection guide](local-connection.md).

<a name="monitor"></a>

## Overview

The first card names the next action and the relevant task. The progress
diagram separates implementation, verification and recorded gate results.
Open the sections below it to inspect scheduling, any saved handoff, Git
and audit records, or the five most recent events. An explicit hold can
require attention. A locked dependent alone does not interrupt active work.

A saved handoff remains historical. Resume requires a current source check,
a recorded handoff and a matching task. Pyramid Task 5.3.0 does not publish
this check. The UI leaves the recommendation unconfirmed. A Git prefix
identifies what the collector observed. It cannot prove a review applies
to that checkout.

## Quality

The ring compares supplied line coverage with the supplied threshold.
The headline follows the runtime verdict. Results returned, work implemented,
independent verification and joint acceptance have separate states.
Expand the candidate and audit sections to see evidence and gaps. A
missing version limits the latest known audit to the visible history.

Pyramid Task 5.3.0 does not establish a current line-coverage verdict.
A missing threshold, test count or joint decision remains unknown.
Only the runtime can enforce a gate. This panel never runs tests.

With the optional `measurements` capability the detail panel can also show
reports explicitly imported by `pyramid.py measure`. The latest test run
and coverage run may differ. Each retains its own time, attempt, task link
and report reference. The coverage denominator covers only files in the
LCOV report. The changed-line view further limits it to lines changed from
the displayed Git base. Expand the sample to see relative paths and lines.
Neither view supplies a formal acceptance verdict.

The historical test section shows each verified log round under its task.
A retry, a deliberately failing case or a repeated run can test the same
behavior. Never add the rounds. A task link opens its underlying details.
A stale or invalid import does not hide independent log history.

## Performance

The first number is the worktree's observed total or, when no measured
amount is available, a separately labelled estimate. With a verified
partition the card shows the measured amount linked to the current
Pyramid plan and the unassigned remainder. The two values add up to the
observed total. A linked zero means no observed tokens were matched.
Older services can omit this split. The panel never reconstructs it from
phase bars.

Open **Usage sources** to check which inputs Monitor uses and which
records are missing. **Input and output** includes cached reads in the
input count and reasoning in the output count. When only worker usage is
available, look for **Worker input and output for this plan**. A total can
be known even if its breakdown is incomplete. The worker has
no access to the history locations through this protocol. The detail
panel distinguishes an enabled counter directory from observed requests.
Plan receipts support attribution and cannot supply token counts alone.
Check the current worktree and the reviewed Codex hook when new requests
do not appear. Configure
[history inputs in Monitor](https://github.com/KMerdan/pyramid-monitor/tree/main/adapter/history)
separately from the temporary worker hook.

Choose **Phase**, **Role** or **Session**. When the data is available,
**Provider** groups usage by agent and **Model** by model family. If all
observed usage is unassigned, the chart defaults to **Provider**, falling
back to **Session** and then **Phase** if data is missing. Labels come
from fixed lists. Custom models appear under **Other** and missing names
under **Unknown**.

Press Tab to reach a chart category. Arrow keys move between categories.
Home and End jump to the ends. The 3D and 2D plots share a linear scale.
Choose **Data** to see exact amounts in text.
A dash means unknown. Zero is a reported value. A role's success fraction
uses its own sample, with omitted attempts shown separately. An independent
check by itself cannot establish a model request.

Teal shows measured tokens. Purple shows estimates. Document size is
separate. Unassigned usage already contributes to the total. Session
numbers identify positions in this snapshot only. Up to 16 sessions can be
shown, with a count for additional sessions. See **Usage sources** for shared
turns and other-plan links where Monitor has those counts.

With a runtime and `-activity DIR`, a compatible Monitor can also show the
measured subtotal of Codex workers for the current plan. The subtotal
includes input, cached input, output and reasoning. If request counts exist,
the panel shows worker counts separately because both sources can describe
the same turn. Otherwise the plan subtotal takes precedence over estimates.
A receipt alone provides no token count. For ordinary Codex conversations,
review the configured command in `/hooks` and wait for a new request.

A manual refresh or short reconnection keeps navigation within the same
workspace and plan. Details are read again, including the selected week
and time zone. Switching workspaces clears the previous selection.

<a name="weekly-report"></a>

## Weekly

The **Weekly** tab reads historical intervals through Monitor's v1 `monitor.report`
RPC without recomputing metrics in the sidebar. Historical interval activity
(delivery, risks, QA, audits, rework, token completeness and evidence limits)
is rendered separately from the independent status observed by the cutoff and
its 12-hex Git HEAD prefix. Historical audits never assert approval for an
observed checkout.

- Published CI tests, reports linked to the coverage gate at collection time
  and independent measurements appear separately when observed. Independent
  measurements count the last observed attempt per run in the interval and
  cannot satisfy a gate. A missing source supplies no zeros. Plan-wide worker
  totals have no weekly clock and stay out of the historical report.
- Choose **Previous week**, **Next week** or **Last active week**, or set
  a date in **Week start**. In **Time zone**, select an IANA time zone
  (never `Local`). Calendar dates follow local civil time across daylight
  saving transitions. In `America/New_York`, the week can span 167 hours in
  spring and 169 hours in autumn.
- Because Monitor v1 does not expose a dedicated latest-activity index RPC,
  **Last active week** searches backward on one connection (up to 26
  weeks), stopping as soon as `events > 0` or `history.before_start` is `known`
  with value `0`. When the per-search limit is reached without confirming no
  earlier records, the panel distinguishes confirmed earlier history from
  unknown history. Choose **Search further back** to continue or select a date.
- Switching weeks, time zones or workspaces cancels in-flight requests and
  rejects stale responses. Quiet weeks, partial evidence, unsupported peers and
  expired snapshots (`resync_required`) each have explicit recovery states.
- **Copy Markdown** copies the selected report in the same English Markdown
  format as the Monitor CLI, regardless of the sidebar language. It excludes
  worktree IDs, cursors, absolute paths, raw prompts and session identifiers.
  The sidebar never sends reports or writes them to disk. If clipboard access
  is unavailable or denied, the text appears in a read-only field with the
  report selected for manual copying.

## Reproduce the preview

Follow the [Chromium setup instructions](../DEVELOPMENT.md#preview-with-synthetic-data).
Run `npm run preview` for dark mode or `npm run preview -- --light` for
light mode. The purple banner marks the offline preview.
The [sample data](../dev/sample.ts) includes combinations that a 5.3.0
project may never provide. The preview returns the same sample report for
every date. Use a connected worktree to verify historical queries.

Run `npm run screenshots` to generate Japanese and English screenshots of
all four views in [docs/readme](readme) using offline sample data.
For additional test frames, run `SCREENSHOTS=./screenshots npm test`.
These include **Performance** at 280, 320, 420 and 620 px.

| Example | Expected reading |
| --- | --- |
| Workflow | OUTCOME-010. CHECK-203 waits for API-202. Seven of eight implemented, six verified. |
| Coverage | 44 of 50 changed lines covered. 88% is below the 90% target. Earlier audit passed. Joint acceptance is waiting. |
| Phase | 100 planning + 15 testing + 10 advice + 25 unassigned = 150 measured. Implementation has a separate estimate of 120. Audit is unknown. |
| Role | The Implementer has 100 measured tokens and the Planner has an estimate of 120. The Verifier has one success in two counted attempts and one omitted attempt. |
| Session | 115 + 35 = 150 measured. Shared turns account for 14 unassigned tokens and foreign-plan links for 11. |

For a cross-repository smoke test, build both products and run
`node --experimental-strip-types tests/daemon.mjs /absolute/path/to/monitord`.
It launches the supplied daemon with a disposable home, two worktrees and
synthetic session records. The packaged worker should see 100, then 140
after an append, unknown for the second project, and 140 again on return.
Only the Orca host methods are simulated.

The package excludes the development bridge and fixtures. CI captures
Chromium frames using a simulated host. Native sidebar acceptance is
tracked in [O07](https://github.com/KMerdan/pyramid-monitor-orca/issues/7).

## Interactive plan view

With the v1.1 `plan_details` capability the sidebar requests a local
directory over the existing worktree connection. Older services keep
the summary view. All display strings are private, untrusted text.
The sidebar never reads plan files or runs project commands.

- Click a tier or its progress button to filter pending and completed
  entries. Gates list their prerequisites. Open any task to see the
  declared criteria, evidence and relative write scopes. When available,
  `monitor.inspect` checks the evidence for that selection only.
- Quality distinguishes missing definitions, current verification, and
  historical audit decisions. Requirement tracing checks that each
  referenced requirement links to both executable work and a gate.
- Choose a portrait for planning, execution, checks, advice or readiness.
  Readiness counts tasks with defined acceptance criteria and evidence. It is
  not an agent. Each task appears under the role Pyramid Task gives its kind,
  so research belongs to advice and contracts to planning. Task links use the
  plan and audit events. They do not identify a live agent. Drag the 3D chart
  or use arrow keys to rotate it. The data view preserves exact values and
  missing measurements.
- The report opens on the most recent active week. Matching records from
  the current revision add daily activity and links back to the plan.
  These links are local. Markdown copying uses the separate sanitized
  report. Esc or the back button restores the previous view.

Workspace changes, revoked access, stale snapshots and resynchronization
clear private details. A large plan can arrive as a smaller directory
with counts. Its selected definition loads when opened.
