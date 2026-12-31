# Developing Pyramid Monitor for Orca

[日本語](README.md) · [简体中文](README.zh-CN.md) · [English](README.en.md)

[Monitor protocol](https://github.com/KMerdan/pyramid-monitor/tree/main/protocol) · [Service integration](https://github.com/KMerdan/pyramid-monitor/issues/6) · [Performance data](docs/panels.md#performance)

[Delivery board](https://github.com/users/KMerdan/projects/4/views/6) · [Ready work](https://github.com/users/KMerdan/projects/4/views/3) · [Issues](https://github.com/KMerdan/pyramid-monitor-orca/issues)

## Build

Use Node.js 22.14+ and npm. The build uses checked-in source files and development dependencies only. It can run with Orca, Pyramid and Monitor absent.

```sh
npm ci --ignore-scripts
npm run build
```

The [build script](dev/build.mjs) stages the root manifest, license, sidebar runtime, marketplace images and installation guide in `dist/`. The package includes the manifest, the worker and IPC client, the weekly report validator and renderer, the HTML, CSS and TypeScript panel, the [language helpers](plugin/src/i18n.ts), the display types, the static pyramid artwork and its license notice. CI checks the inventory, manifest, imports and forbidden markers.

## Connect a workspace

Open the registered worktree in Orca. If the sidebar shows **Unregistered worktree** or **Monitor denied access**, check the grant in Monitor and refresh. For remote workspaces or ordinary folders, switch to a registered local worktree. For **Incompatible Monitor version**, check that Monitor supports v1 snapshots and subscriptions. When the service goes offline the sidebar clears the old view and retries with backoff.

The plugin never installs a service or requests a grant. It requires only Orca's `workspace:read` capability. The trusted Node worker also checks directory metadata, reads one Monitor-owned route file and connects to one fixed Unix socket on macOS or Linux. See the [local connection contract](docs/local-connection.md) for the exact paths, permissions, recovery behavior and service requirements.

## Preview with synthetic data

```sh
npx --no-install playwright install chromium
npm run preview
npm run preview -- --light
```

The preview opens in a separate Chromium window. Use `npm run preview` for dark mode or add `-- --light` for light mode. The development host serves the packaged panel from memory and supplies [sample data](dev/sample.ts) through a simulated Orca bridge. The purple banner marks the offline preview. Close the window to exit.

The sidebar defaults to Japanese. Select **EN** in the header for English or **日本語** to switch back. The panel saves only the language code (`ja` or `en`) in browser `localStorage` under `pyramid-monitor.language`. If browser storage is unavailable, the choice lasts until the panel closes. This requires no Orca settings or storage access.

After installing Chromium, run `npm run screenshots` to regenerate all eight README screenshots. The command runs offline with sample data and writes to [docs/readme](docs/readme). For example, `monitor.png` shows the Japanese **概要** tab and `monitor.en.png` shows the English version. The Japanese and Chinese READMEs share the Japanese images.

The package excludes the development host, executable fixtures, tests and generated Orca types. There is no production fixture toggle.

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
| Host access | Workspace, owned settings and storage | Workspace read only. No Orca settings or storage access |
| Presentation | Chinese navigation, light/dark palette, geometric pyramid | Four read-only views in Japanese by default, with English available from the header |
| Data | Direct runtime reads, watchers and metering | Local [Monitor](https://github.com/KMerdan/pyramid-monitor) supplies scoped responses |
| Analytics | Computed in the sidebar | Engine-owned values. Synthetic examples exercise layout only |
| Actions | Project selection in Orca | No task mutation, test execution, model launch or hook management |

[Pyramid Task](https://github.com/KMerdan/pyramid-task) retains planning, routing, evidence, native views and acceptance. Orca owns session management. The [panel guide](docs/panels.md) covers the evidence behind each view, including the read-only weekly report implemented for [O06](https://github.com/KMerdan/pyramid-monitor-orca/issues/6).

## License

Pyramid Monitor for Orca is licensed under the [Apache License, Version 2.0](LICENSE). The static pyramid artwork in `plugin/src/art.ts` retains its [MIT notice](plugin/NOTICE). Both files ship with the plugin.

## Community catalog

The [Orca directory](https://orca.dev/plugins/add) reads the root manifest of the newest version tag. Prepare an install-only commit with the reviewed source commit as its parent. Use `dist/` from `npm run build` as the entire root of that commit. Keep the source branch intact. The listing guide becomes the package README.

Run `orca plugin validate . --json`, `orca plugin inspect . --json`, `orca plugin check . --json` and `orca plugin release-entry . --json` in a clean checkout of the package commit. Check the file list, grants and content hash against the staged folder. The tag must match the manifest (currently `v0.2.0`). Keep the `orca-plugin` topic on the public repository. Use a new version for updates and leave older tags in place.
