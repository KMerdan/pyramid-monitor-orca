# ![Pyramid Monitor for Orca](docs/readme/cover.zh-CN.svg)

[日本語](README.md) · **简体中文** · [English](README.en.md) · [![Sidebar](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KMerdan/pyramid-monitor-orca/actions/workflows/ci.yml) · 0.2.0 · Orca 1.4.323+ · [Apache-2.0](LICENSE)

**Pyramid Monitor for Orca 是跟随当前工作区的只读侧栏。** 在 Orca 里就能查到任务为什么卡住、测试还差什么、AI 用量花在哪里。到周末，选好日期就能复制 Markdown 周报。

[界面预览](#四个视图) · [本地试用](#本地试用) · [安装](#安装到-orca) · [系统架构](#系统架构) · [连接排查](#没有显示数据时)

## 四个视图

侧栏默认显示日文，点击顶部的 **EN** 切换到英文，点击 **日本語** 切回日文。任务标题等项目内容保留原文。复制的 Markdown 周报与 Monitor CLI 一致，始终使用英文。

以下是使用模拟数据的日文界面截图。点击图片可以放大。

<p align="center">
<a href="docs/readme/monitor.png"><img src="docs/readme/monitor.png" width="24%" alt="概览，API-202 完成后才能开始 CHECK-203"></a> <a href="docs/readme/quality.png"><img src="docs/readme/quality.png" width="24%" alt="质量，变更行覆盖率为 88%，低于 90% 的门槛"></a> <a href="docs/readme/performance.png"><img src="docs/readme/performance.png" width="24%" alt="效能，实测 150 个 Token，其中 25 个未归因"></a> <a href="docs/readme/report.png"><img src="docs/readme/report.png" width="24%" alt="周报，所选的一周内交付两项任务"></a>
</p>

| 页签（日文 / 英文） | 这个例子告诉你什么 |
| --- | --- |
| 概要 / Overview | `CHECK-203` 还得等 `API-202` 完成。 |
| 品質 / Quality | 50 行改动中有 44 行被测试覆盖。覆盖率为 88%，还差 2 个百分点达标。 |
| 効率 / Performance | 实测 150 个 Token，其中 125 个归属于当前 Pyramid 计划，另有 25 个未归因。估算值单独显示。 |
| 週報 / Weekly | 这一周交付了两项任务。可以选择一周的起始日期和显示时区。 |

## 本地试用

准备好 Git、Node.js 22.14 或更高版本和 npm。预览在 Chromium 中打开，可以先体验界面，再安装 Orca 和 Monitor。

```sh
git clone https://github.com/KMerdan/pyramid-monitor-orca.git
cd pyramid-monitor-orca
npm ci --ignore-scripts
npm run build
npx --no-install playwright install chromium
npm run preview -- --light
```

紫色横幅代表当前使用模拟数据。运行 `npm run preview` 可查看深色模式，关闭窗口即可退出。

## 安装到 Orca

打开 [Orca 市场中的 Pyramid Monitor](https://orca.dev/plugins/kmerdan/pyramid-monitor-orca)（`kmerdan.pyramid-task`）。如果已有本地副本，请先停用，核对权限后再安装。Node.js 工作进程以你的账户权限运行，使用 `workspace:read` 和本机套接字。按下方第 1、2 步连接单独部署的服务。只有本地构建需要第 3 步和后面的安装命令。

使用 macOS 或 Linux，准备好 Orca 1.4.323 或更高版本及 Orca CLI。

1. 在 [Pyramid Monitor](https://github.com/KMerdan/pyramid-monitor) 里登记一个本地 Git 工作树，用运行 Orca 的同一台机器、同一个用户启动 `monitord`。
2. 在 Monitor 仓库运行 `bin/monitor snapshot -worktree "$id"`。`id` 是登记时返回的编号。确认看到 `current` 后再继续。
3. 回到本仓库，检查刚才构建的 `dist/` 和所请求的权限。

```sh
orca plugin validate ./dist
orca plugin inspect ./dist
```

确认信任该构建后再安装。如果 Orca 要求批准，请核对插件和权限，按提示操作。

```sh
orca plugin install ./dist
```

在 Orca 中打开已登记的工作树，从侧栏选择 **Pyramid Monitor**，核对计划编号和读取时间。

## 系统架构

![Orca 提供当前目录，本地 Node.js 工作进程向 Monitor 订阅该工作树的更新，再显示到四个只读视图。](docs/readme/architecture.zh-CN.svg)

- **Orca** 提供当前工作区。插件只向 Orca 申请 `workspace:read`。
- **Node.js 工作进程** 在本机比对目录信息和 Monitor 的路由文件，通过 Unix 套接字接收该工作树的更新。
- **侧栏** 只读显示，切换工作区时清空上一份数据。关闭侧栏后，Monitor 仍能独立采集。

## 没有显示数据时

| 提示（日文 / 英文） | 如何处理 |
| --- | --- |
| 未登録の作業ツリー / Unregistered worktree | 工作树尚未登记。核对是否打开了登记时的目录，确认上级目录可读。 |
| Monitor に未接続 / Monitor is offline | 无法连接 Monitor。检查服务和访问权限。连接恢复后，侧栏会自动重读。 |
| 過去のスナップショット / Last known snapshot | 这是上一次的读数。核对读取时间，等待更新。 |

如果没有显示 Token 用量，请在效能页展开 **使用量の集計元 / Usage sources**，检查 Monitor 是否收到了请求或工作进程的用量数据。[会话历史](https://github.com/KMerdan/pyramid-monitor/tree/main/adapter/history)是可选的数据来源。

测试和验收仍在 [Pyramid Task](https://github.com/KMerdan/pyramid-task) 中进行。

[各视图说明](docs/panels.md) · [连接与权限](docs/local-connection.md) · [开发与迁移](DEVELOPMENT.md) · [Orca 桌面实测进度](https://github.com/KMerdan/pyramid-monitor-orca/issues/7) · [插图许可](plugin/NOTICE)
