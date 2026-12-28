# Pyramid Monitor for Orca

A read-only Orca sidebar for a registered local Git worktree. The worker follows Monitor's [v1 snapshot and subscription protocol](https://github.com/KMerdan/pyramid-monitor/tree/main/protocol). Monitor shows the next outcome, workflow and blockers. Quality separates current evidence from audit history. Performance keeps measured, estimated and unassigned tokens distinct across stages, roles and sessions. Weekly report reads historical calendar intervals through `monitor.report`, keeping interval activity separate from live status and letting the user copy a sanitized Markdown summary. Live use depends on the [Monitor service and route publisher](https://github.com/KMerdan/pyramid-monitor/issues/6). The packaged worker has been exercised with a local daemon and synthetic records. [Performance](docs/panels.md#performance) separates worktree usage from Pyramid attribution and lists the selected data sources. Enable [ordinary session history](https://github.com/KMerdan/pyramid-monitor/tree/main/adapter/history) in Monitor for these measurements.

[Delivery board](https://github.com/users/KMerdan/projects/4/views/6) · [Ready work](https://github.com/users/KMerdan/projects/4/views/3) · [Issues](https://github.com/KMerdan/pyramid-monitor-orca/issues)

## Build

Use Node.js 22.14+ and npm. The build uses checked-in source files and development dependencies only. It can run with Orca, Pyramid and Monitor absent.

```sh
npm ci --ignore-scripts
npm run build
```

Only `dist/` is the distributable plugin. The build copies the root `LICENSE` and twenty-one reviewed files from `plugin/`. The package includes the manifest, the worker and IPC client, the weekly report validator and renderer, the HTML, CSS and TypeScript panel, the display types, the static pyramid artwork and its license notice. CI checks the inventory, manifest, imports and forbidden markers.

## Connect a workspace

Open the registered worktree in Orca. If the sidebar reports a missing registration or a denied scope, check the grant in Monitor and refresh. For remote workspaces or ordinary folders, switch to a registered local worktree. For a version error, check that Monitor supports v1 snapshots and subscriptions. When the service goes offline the sidebar clears the old view and retries with backoff.

The plugin never installs a service or requests a grant. It requires only Orca's `workspace:read` capability. The trusted Node worker also checks directory metadata, reads one Monitor-owned route file and connects to one fixed Unix socket on macOS or Linux. See the [local connection contract](docs/local-connection.md) for the exact paths, permissions, recovery behavior and service requirements.

## Preview with synthetic data

```sh
npx --no-install playwright install chromium
npm run preview
npm run preview -- --light
```

The preview opens a separate Chromium window. It intercepts a reserved browser origin in memory and supplies hand-written display values through a stand-in frame bridge. The purple banner identifies the simulation. Close the preview window to exit. The development host, example data, tests and generated Orca types are excluded from the package. There is no production fixture toggle.

## Verify

```sh
npm test
npm run test:orca
```

- `npm test` runs the portable type check, package and capability tests, local socket integration tests and browser checks. The socket tests create a disposable home directory and synthetic worktrees. On a headless Linux runner, install the browser with `npx --no-install playwright install --with-deps chromium`. Set `SCREENSHOTS` to a disposable directory to capture the simulated HTML frames, including error states and the worker-backed view.
- `npm run test:orca` requires the Orca CLI. It regenerates ignored SDK declarations, checks the packaged source against them, runs validate and inspect, tests the built worker with Orca's mock host and runs check. The HTML panel is tested in Chromium. The CLI's component render check does not cover HTML panels.
- Neither command enables or installs a plugin. Native sidebar, service connection, reconnect and upgrade tests are tracked by [O07](https://github.com/KMerdan/pyramid-monitor-orca/issues/7).

## Migrating from the development sidebar

Keep the previous development folder available while evaluating this client. To avoid conflicting registrations, stop the old development watch before switching to a newly approved build. Do not point Orca at the repository root. Inspect `dist/` and review its permissions before any manual loading. The new worker ignores prior interpreter settings and stored worktree fingerprints. It does not copy or delete them or change account hooks. To roll back, stop the new development session and restore the previous trusted folder.

| Area | Prototype | This repository |
| --- | --- | --- |
| Identity | Plugin `pyramid-task`, panel `plan` | Same IDs, display name Pyramid Monitor, version 0.2.0 |
| Host access | Workspace, owned settings and storage | Workspace read only. No settings or storage access |
| Presentation | Chinese navigation, light/dark palette, geometric pyramid | Shared visual language and four read-only page layouts |
| Data | Direct runtime reads, watchers and metering | Local [Monitor](https://github.com/KMerdan/pyramid-monitor) supplies scoped responses |
| Analytics | Computed in the sidebar | Engine-owned values. Synthetic examples exercise layout only |
| Actions | Project selection in Orca | No task mutation, test execution, model launch or hook management |

[Pyramid Task](https://github.com/KMerdan/pyramid-task) retains planning, routing, evidence, native views and acceptance. Orca owns session management. The [panel guide](docs/panels.md) covers the evidence behind each view, including the read-only weekly report implemented for [O06](https://github.com/KMerdan/pyramid-monitor-orca/issues/6).

## License

Pyramid Monitor for Orca is licensed under the [Apache License, Version 2.0](LICENSE). The static pyramid artwork in `plugin/src/art.ts` retains its [MIT notice](plugin/NOTICE). Both files ship with the plugin.
