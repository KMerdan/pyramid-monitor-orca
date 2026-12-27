# Pyramid Monitor for Orca

A lightweight, read-only Orca sidebar for the active worktree. The client will show what is happening, what requires attention and what the available evidence supports.

**Status** · Independent client planned. This repository does not contain an installable Orca plugin yet.

[Delivery board](https://github.com/users/KMerdan/projects/4/views/6) · [Ready work](https://github.com/users/KMerdan/projects/4/views/3) · [Issues](https://github.com/KMerdan/pyramid-monitor-orca/issues)

## Product boundaries

Orca owns workspaces, sessions, permissions and navigation. The TypeScript worker binds the current worktree, connects to [Pyramid Monitor](https://github.com/KMerdan/pyramid-monitor) and forwards scoped data to a themed HTML panel. Switching worktrees cancels the previous subscription and clears old content.

| Surface | Primary question |
| --- | --- |
| Monitor | What is the next outcome, and what needs intervention? |
| Quality | What passed, what is blocked and how current is the evidence? |
| Performance | How do roles, retries and token usage compare, and how complete are the measurements? |
| Weekly report | What changed during the selected week? |

[Pyramid Task](https://github.com/KMerdan/pyramid-task) owns task execution and audit decisions. All analytics and source adapters belong to Monitor. The client has no direct task-store access, model hooks, background collector, approval or dispatch actions.

## Verification

Exercise workspace switches, stale replies, reconnects and a missing service with protocol fixtures. Validate the packaged panel in Orca at narrow widths, with both themes and keyboard operation. Record the exact builds, commands, screenshots and observed data scope. Keep host configuration, project data and executable paths out of this repository.
