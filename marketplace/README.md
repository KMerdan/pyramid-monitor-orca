# Pyramid Monitor

[日本語](https://github.com/KMerdan/pyramid-monitor-orca/blob/main/README.md) · [English](https://github.com/KMerdan/pyramid-monitor-orca/blob/main/README.en.md) · [简体中文](https://github.com/KMerdan/pyramid-monitor-orca/blob/main/README.zh-CN.md)

On macOS or Linux, register a local Git worktree with [Pyramid Monitor](https://github.com/KMerdan/pyramid-monitor) and start `monitord` under the same user account as Orca. Open that worktree in Orca 1.4.323 or later and choose **Pyramid Monitor** in the sidebar. Select **EN** to switch from Japanese.

The read-only sidebar displays progress, tests, coverage, usage and weekly reports when the service has those records. The trusted Node.js worker runs with your account's permissions. It uses `workspace:read`, reads the [local route file](https://github.com/KMerdan/pyramid-monitor-orca/blob/main/docs/local-connection.md) and connects to a local Unix socket. Service installation and authorization are separate.

[Source and tests](https://github.com/KMerdan/pyramid-monitor-orca) · [Apache-2.0](LICENSE) · [Artwork notice](plugin/NOTICE)
