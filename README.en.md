# ![Pyramid Monitor for Orca](docs/readme/cover.en.svg)

[日本語](README.md) · [简体中文](README.zh-CN.md) · **English** · [![Sidebar](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml) · 0.2.1 · Orca 1.4.323+ · [Apache-2.0](LICENSE)

**Pyramid Monitor for Orca is a read-only sidebar for the project you have open.** See which task is blocking progress, check the latest test results and track AI usage without leaving Orca. Pick a week to copy a Markdown report.

[Screenshots](#four-views) · [Preview](#try-it-locally) · [Install](#install-in-orca) · [Architecture](#architecture) · [Troubleshooting](#if-the-sidebar-has-no-data)

## Four views

The sidebar opens in Japanese by default. Select **EN** at the top to switch to English, or **日本語** to switch back. Task titles and other project text stay in their original language. Copied weekly reports use the same English Markdown format as the Monitor CLI.

These screenshots show the English interface with sample data from the local preview. Select an image to enlarge it.

<p align="center">
<a href="docs/readme/monitor.en.png"><img src="docs/readme/monitor.en.png" width="24%" alt="Overview. API-202 must finish before CHECK-203 can start."></a> <a href="docs/readme/quality.en.png"><img src="docs/readme/quality.en.png" width="24%" alt="Quality. Changed-line coverage is 88%, below the 90% threshold."></a> <a href="docs/readme/performance.en.png"><img src="docs/readme/performance.en.png" width="24%" alt="Performance. 25 of 150 measured tokens remain unassigned."></a> <a href="docs/readme/report.en.png"><img src="docs/readme/report.en.png" width="24%" alt="Weekly. Two tasks were delivered in the selected week."></a>
</p>

| Tab | What the example shows |
| --- | --- |
| Overview | `CHECK-203` is waiting for `API-202` to finish. |
| Quality | Tests covered 44 of the 50 changed lines. At 88%, coverage falls short of the 90% threshold. |
| Performance | Of 150 measured tokens, 125 are linked to the current Pyramid plan and 25 remain unassigned. Estimates appear separately. |
| Weekly | Two tasks were delivered during the selected week. You can choose a start date and time zone. |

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

Open [Pyramid Monitor on Orca](https://orca.dev/plugins/kmerdan/pyramid-monitor-orca) (`kmerdan.pyramid-task`). Disable any older local copy. Review access before installing. The trusted Node.js worker runs with your account’s permissions and uses `workspace:read` and a local socket. Follow steps 1 and 2 to connect the separate service. Only local builds need step 3 and the CLI installation commands.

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
| Unregistered worktree | Open the registered directory and check that its parent is readable. |
| Monitor is offline | Check the service and access permissions. The sidebar retries automatically. |
| Last known snapshot | Check the observation time and wait for a fresh reading. |

If token counts are missing, open **Usage sources** under **Performance** to check whether Monitor is receiving request or worker usage data. [Session history](https://github.com/KMerdan/pyramid-monitor/tree/main/adapter/history) is optional.

Testing and acceptance stay with [Pyramid Task](https://github.com/KMerdan/pyramid-task).

[Panel guide](docs/panels.md) · [Local access](docs/local-connection.md) · [Development and migration](DEVELOPMENT.md) · [Native Orca testing](https://github.com/KMerdan/pyramid-monitor-orca/issues/7) · [Artwork license](plugin/NOTICE)
