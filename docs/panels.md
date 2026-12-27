# Reading the sidebar

Orca selects the current worktree. The Worker subscribes to one Monitor
snapshot for each open panel. A workspace change clears the old view.
The footer shows source freshness and the UTC observation time. A clean
stop can leave a valid empty route list with no socket. The panel retries
in that case. With the service running, a missing grant requires action in
Monitor. See the [local connection guide](local-connection.md).

## Monitor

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

## Performance

Choose 阶段, 角色 or 会话. Use Tab to reach a chart category. Arrow keys
move between categories, and Home and End jump to the ends. The 3D and
2D plots share a linear scale. 数据 shows all exact amounts in text.
A dash means unknown. Zero is a reported value. A role's success fraction
uses its own sample, with omitted attempts shown separately. An independent
check by itself cannot establish a model request.

Teal shows measured tokens. Purple shows estimates. Document size is
separate. Unassigned usage already contributes to the total. Session
numbers identify positions in this snapshot only. Up to 16 sessions can be
shown, with a count for additional sessions. See 用量来源 for shared
turns and other-plan links where Monitor has those counts.

## Reproduce the preview

Run `npm run preview` or `npm run preview -- --light`. The banner marks
synthetic data. Run `SCREENSHOTS=./screenshots npm test` to capture
the packaged frames at 320 and 420 px. The [fixture](../dev/sample.ts)
exercises combinations that a 5.3.0 project may never provide.

| Example | Expected reading |
| --- | --- |
| Workflow | OUTCOME-010. CHECK-203 waits for API-202. Seven of eight implemented, six verified. |
| Coverage | 44 of 50 changed lines covered. 88% is below the 90% target. Earlier audit passed. Joint acceptance is waiting. |
| Phase | 100 planning + 15 testing + 10 advice + 25 unassigned = 150 measured. Execution has an independent estimate of 120. Audit is unknown. |
| Role | The executor used the 100 planning tokens. The planner owns the execution estimate. A separate tester outcome example has one success in two counted attempts and one omitted. |
| Session | 115 + 35 = 150 measured. Shared turns account for 14 unassigned tokens and foreign-plan links for 11. |

The package excludes the development bridge and fixtures. CI captures
Chromium frames using a simulated host. Native sidebar acceptance is
tracked in [O07](https://github.com/KMerdan/pyramid-monitor-orca/issues/7).
