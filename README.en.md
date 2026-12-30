# ![Pyramid Monitor for Orca](docs/readme/cover.en.svg)

[日本語](README.md) · [简体中文](README.zh-CN.md) · **English** · [![Sidebar](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml) · 0.2.0 · Orca 1.4.323+ · [Apache-2.0](LICENSE)

**Pyramid Monitor for Orca is a read-only sidebar for the project you have open.** See which task is blocking progress, check the latest test results and track AI usage without leaving Orca. Pick a week to copy a Markdown report.

[Screenshots](#four-views) · [Preview](#try-it-locally) · [Install](#install-in-orca) · [Architecture](#architecture) · [Troubleshooting](#if-the-sidebar-has-no-data)

## Four views

The interface is in Simplified Chinese. These screenshots use sample data from the local preview. Select an image to enlarge it.

<p align="center">
<a href="docs/readme/monitor.png"><img src="docs/readme/monitor.png" width="24%" alt="Monitor. API-202 must finish before CHECK-203 can start."></a> <a href="docs/readme/quality.png"><img src="docs/readme/quality.png" width="24%" alt="Quality. Changed-line coverage is 88%, below the 90% threshold."></a> <a href="docs/readme/performance.png"><img src="docs/readme/performance.png" width="24%" alt="Performance. 25 of 150 measured tokens remain unattributed."></a> <a href="docs/readme/report.png"><img src="docs/readme/report.png" width="24%" alt="Weekly report. Two tasks were delivered in the selected week."></a>
</p>

| Tab | What the example shows |
| --- | --- |
| 监控 · Monitor | `CHECK-203` is waiting for `API-202` to finish. |
| 质量 · Quality | Tests covered 44 of the 50 changed lines. At 88%, coverage falls short of the 90% threshold. |
| 效能 · Performance | Of 150 measured tokens, 125 belong to Pyramid work and 25 remain unattributed. Estimates appear separately. |
| 周报 · Weekly report | Two tasks were delivered during the selected week. You can choose a start date and time zone. |

## Try it locally

You'll need Git, Node.js 22.14 or later and npm. The preview runs in Chromium and works without Orca or Monitor.

```sh
git clone https://github.com/KMerdan/pyramid-monitor-orca.git
cd pyramid-monitor-orca
npm ci --ignore-scripts
npm run build
npx --no-install playwright install chromium
npm run preview -- --light
```

The purple banner marks simulated data. Run `npm run preview` for dark mode. Close the window to exit.

## Install in Orca

Use macOS or Linux with Orca 1.4.323 or later and the Orca CLI.

1. Register a local Git worktree in [Pyramid Monitor](https://github.com/KMerdan/pyramid-monitor). Start `monitord` on the same machine, under the same user account as Orca.
2. In the Monitor repository, run `bin/monitor snapshot -worktree "$id"` with `id` set to the ID returned at registration. Look for `current`.
3. Back in this repository, review the contents and permissions of the `dist/` directory you built above.

```sh
orca plugin validate ./dist
orca plugin inspect ./dist
```

Install only a build you trust. If Orca asks for approval, review the plugin and requested access before following the instructions it displays.

```sh
orca plugin install ./dist
```

Open the registered worktree in Orca. Select **Pyramid Monitor** in the sidebar, then check the plan ID and observation time.

## Architecture

![Orca supplies the current workspace. A local Node worker subscribes to Monitor and passes the results to four read-only views.](docs/readme/architecture.en.svg)

- **Orca** provides the current workspace. The plugin requests one Orca capability, `workspace:read`.
- **The trusted Node worker** checks local directory metadata against Monitor's route file. It subscribes to worktree updates over a Unix socket.
- **The sidebar** clears the previous view when you switch workspaces. Monitor keeps collecting when you close the sidebar.

## If the sidebar has no data

| Message | What to check |
| --- | --- |
| 工作树尚未注册 · Unregistered | Open the registered directory and check that its parent is readable. |
| Monitor 未连接 · Disconnected | Check the service and access permissions. The sidebar retries automatically. |
| 历史快照 · Historical snapshot | Check the observation time and wait for a fresh reading. |

Enable [session history](https://github.com/KMerdan/pyramid-monitor/tree/main/adapter/history) in Monitor for usage data. Testing and acceptance stay with [Pyramid Task](https://github.com/KMerdan/pyramid-task).

[Panel guide](docs/panels.md) · [Local access](docs/local-connection.md) · [Development and migration](DEVELOPMENT.md) · [Native Orca testing](https://github.com/KMerdan/pyramid-monitor-orca/issues/7) · [Artwork license](plugin/NOTICE)
