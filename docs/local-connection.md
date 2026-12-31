# Connecting Orca to Monitor

The client uses [Monitor RPC v1](https://github.com/KMerdan/pyramid-monitor/tree/main/protocol).
This document defines the local handoff expected from
[M06](https://github.com/KMerdan/pyramid-monitor/issues/6). The v1 wire contract
has no discovery RPC. Users manage their worktree grants in Monitor.

## Local handoff for the service

Monitor owns a private directory outside source checkouts. All three entries
must belong to the local user. Use canonical paths with no symlinks. The client
accepts Unix socket addresses up to 103 UTF-8 bytes.

| Entry | Mode | Purpose |
| --- | --- | --- |
| `~/.pyramid-monitor/` | `0700` | Fixed per-user directory |
| `~/.pyramid-monitor/monitord.sock` | `0600` | Local stream endpoint |
| `~/.pyramid-monitor/orca-v1.json` | `0600` | Regular file with one link, at most 256 KiB |

Publish the route file atomically after an explicit registration and replace
it on revocation. Use a UTF-8 object with unique keys. The following example
uses synthetic values. The root is the canonical absolute path. The device and
inode are decimal strings for that directory, preserving full integer precision.
Each root and each opaque registration ID occurs once.

```json
{
  "version": 1,
  "routes": [
    { "root": "/example/worktree", "dev": "10", "ino": "812", "worktree_id": "wt_a" }
  ]
}
```

A route selects a candidate registration. **Monitor must independently authorize
the caller and verify the current repository and checkout identity** for every
read, replay and subscription. On revocation, retire the stream and reject
further access. Issue a fresh ID on re-registration. The client never creates,
edits or deletes these entries.

## Scope and presentation

1. The worker asks Orca for `workspace.readContext` and `workspace.list`. Require
   a complete listing, one matching workspace ID, a local worktree and
   consistent branch information. Ignore terminal changes within this scope.
2. Match the canonical root and directory identity against the private route.
   Recheck the binding before delivering snapshots, at heartbeats and before
   reconnecting. The client reads no project files and runs no commands.
3. Send only the protocol version, opaque scope, request and subscription IDs,
   cursor, explicit report calendar window and UTC cutoff over IPC. The HTML
   frame can request `readPanel` and `followPanel` with null input, or
   `readReport` with a validated window/zone request. The host supplies the
   calling panel ID and cancellation signal. All responses return directly to
   that panel.
4. Weekly report queries (`monitor.report`) use a dedicated short-lived socket
   connection separate from the live snapshot subscription. The worker checks
   for the advertised `report` capability, verifies the echoed worktree ID,
   calendar window, UTC cutoff instant and fixed 64-metric contract, and
   rechecks the local worktree binding before returning any report. Switching
   projects or weeks aborts the previous lookup (sending `monitor.cancel` when
   advertised) and drops stale replies. An expired snapshot (`-32003`) surfaces
   as an explicit retryable state.
5. The frame receives static recovery states, a live presentation model or a
   sanitized weekly report model. It displays the service's freshness and UTC
   observation time, plus selected worktree counts. A partial value stays
   labeled partial. Missing and unavailable counts display as unknown. A known
   zero remains zero. The worker drops unknown metrics, routing and terminal
   IDs, paths and error text. It offers v1.1 and accepts v1.0 without details. A
   current v1.1 snapshot with the negotiated `insights` capability may supply
   numbered plan and task labels, Git prefixes, five recent events and up to 16
   session positions. The worker only shows a local branch name if its symbolic
   HEAD digest matches the current reading. No branch names are sent to
   Monitor. Session numbers apply only within one reading.

## Subscription lifecycle

| Trigger | Worker and frame behavior |
| --- | --- |
| Open or refresh | Offer v1.1, accept v1.0 or v1.1, require snapshot and subscribe capabilities, read a snapshot, subscribe after its cursor and wait for acknowledgement before displaying it. |
| Change hint | Read the latest snapshot. Coalesce bursts and repeat a read invalidated while in flight. |
| Reset, overflow or expired cursor | Clear the invalidated view, discard its cursor, read a fresh snapshot and subscribe again. |
| Workspace or branch switch | Clear the dashboard immediately. Retire the old watch, cancel pending work when advertised, unsubscribe active handles and ignore every late reply. Returning to A starts a new watch. |
| Panel closure | Abort its pending request. A six-second lease releases a watch abandoned between requests. Other panels continue independently. |
| Idle worker eviction | A follow request with no watch triggers a fresh read. No bindings or measurements persist across workers. |
| Temporary outage | Clear the view. Retry after 250 ms, doubling to a four-second cap. Renegotiate and resume from the last delivered cursor only for an unchanged binding. Read a fresh snapshot even without a replay hint. |
| Initial workspace or registration mismatch | Clear old content, then recheck after 250, 500 and 1000 ms as Orca switches focus. Stop after those three retries. The panel never registers a path. |
| Revocation, malformed response, unsupported version or confirmed missing registration | Clear the view, retire the connection and wait for an explicit refresh or scope change. |

Each active panel holds one cancellable request to its worker, with a ten-second
heartbeat and a twenty-second bridge timeout. The socket uses a four-second
deadline for connection and each request. The client accepts at most one
outstanding RPC response per connection, bounds frames at 256 KiB and rejects
invalid UTF-8, duplicate keys, nested containers beyond depth 32, batches,
wrong scopes and mismatched replies.

## Upgrading Monitor for Pyramid Task 5.4

Keep the installed sidebar. Upgrade the local Monitor service to a build
that supports the project's bound Task runtime. The worker uses the same
v1 protocol with both services. A service limited to Task 5.3 can leave a
5.4 project unavailable. Keep the project's binding intact.

1. Record the current service version and the worktree grants. Stop the
   service normally, start the new build with the same grants and sources,
   and compare the first reading in the sidebar with the Monitor CLI.
2. Switch worktrees and return. Check that the plan, time and weekly report
   belong to the selected worktree, even when task IDs match.
3. To roll back, stop the new service and start the prior trusted build
   with its supported options. Expect unsupported projects to be unavailable
   again. Closing or removing the sidebar leaves Monitor and Task running.

| Symptom | What to do |
| --- | --- |
| Historical reading (`stale`) | Check the displayed time. After an interrupted model change, have the project owner recover with the bound Task runtime. A recent audit alone cannot confirm a later coverage requirement. |
| Monitor unavailable (`-32006`) | Check the daemon and access to the registered worktree. When a required handoff or head event disappears during a failed snapshot, restore it first. The same ID works after a successful full read. |
| Worktree appears unregistered | Check access to the parent directory before registering again. Restore access, then refresh the panel or reselect the workspace. |
| Confirmed scope change (`-32002`) | Check the actual checkout. A replaced or moved checkout needs fresh approval and a new registration. |
| Service cannot start | Check access to each granted root and its Git metadata. Restore access and restart the service with the saved grants. |
| A Task write waits while Monitor is suspended | Resume the daemon with SIGCONT or `fg`, then stop it normally if needed. A suspended process can hold the shared lock indefinitely. Leave `.pyramid/lock` in place. |

## Repeat the tests

Run `npm test` after installing the development dependencies and Playwright
Chromium as described in the [README](../README.md). The socket peer and the
Orca host are independent test doubles. The packaged worker and HTML frame
run against them. Set `SCREENSHOTS` to save the redacted Chromium captures.

The two-panel test checks the active registrations after every transition.
It starts with one A stream, adds a second session on A, cancels a delayed
read and retires both streams before B. It returns to A with a new subscription,
injects delayed replies from both old bindings and verifies the new counts.
Closing one panel leaves the other active. Worker eviction releases both,
and reopening creates exactly one stream. Separate tests restart the listener,
exercise both valid and expired cursors, and replace the checkout at the same
path.

`npm run test:orca` uses the installed CLI's generated types, validator,
inspector and mock host. Native sidebar behavior with a released Monitor daemon
remains an [O07 integration check](https://github.com/KMerdan/pyramid-monitor-orca/issues/7).
