---
name: cadgui-engineering
description: Coordinate Do4ent/CADGUI development with GPT-6.3 Astra assigning and reviewing parallel GPT-6.2 Sol tasks. Use for planning, implementation, review, testing and delivery.
---

# CADGUI engineering

## Assign responsibilities

- GPT-6.3 Astra (`gpt-6.3-astra`) is the orchestrator. It selects the next roadmap item, defines acceptance criteria and interfaces, assigns work, reviews each result, resolves conflicting findings and owns integration and release decisions.
- GPT-6.2 Sol (`gpt-6.2-sol`) agents implement and test bounded tasks in parallel. Assign one owner to each independent change. The orchestrator owns shared files and integration. Workers report blockers to the orchestrator and do not spawn more agents or merge PRs.
- Check the host's model catalog before selecting models. If the lead is fixed, use an available Astra coordinator for delegation and review when supported. Keep a single task list and a single integration owner. If a role cannot be selected, disclose the limitation and retain responsibility for its work. Report only agents actually launched. This skill cannot change host permissions, models or quotas.

## Plan and delegate

1. Read `AGENTS.md`, `docs/IMPLEMENTATION_ROADMAP.md` and the instructions in `agents/`. Compare the delivery checkpoint with current Git and GitHub state. Announce the function before starting it.
2. Search the project and installed APIs first, then upstream repositories, packages and documentation. Verify licensing, redistribution, platform fit, compatibility, maintenance and behavior on a representative case. Record the candidates and decision in the task or PR. Reuse or adapt suitable solutions. Explain any gap requiring new implementation.
3. Split by dependencies and file ownership. Launch independent work concurrently, for example geometry, UI and regression tests. Sequence dependent changes. For a small indivisible task, avoid duplicate agents doing the same work.
4. Give each worker the base SHA, isolated branch or worktree for edits, exclusive paths, relevant instructions, agreed interface, acceptance criteria and focused verification command. Pass only the context needed for that assignment. Use a fresh context unless history is necessary.

## Review and conserve usage

- Request a short handoff with commit, paths, test outcomes, remaining risks and the first failing assertion if blocked. Keep long logs and generated files in the workspace. Use Git and GitHub CLI for routine checks.
- Astra inspects the actual diff, checks the contract, reviews failure paths and verifies the evidence. Return a specific defect to its owner with a focused reproduction. Escalate difficult geometry, migration, concurrency and atomicity decisions to Astra. Avoid repeating completed investigations or asking every worker to review the full project.
- Run focused tests per worker. Verify the [CI scope](../../../CI_SETUP.md) on the integrated revision. For verified Markdown-only changes, run the scope regression tests and check the diff. Otherwise run repository tests, one production build and relevant Chromium cases. Repeat affected checks after fixes. Require review and successful hosted verification in the selected scope.
- Parallelism can shorten elapsed time. Total usage depends on worker context, retries and the host's quota accounting. Report measured usage only when available.

## Deliver

Open a small PR for each delivery. Verify hosted CI on the exact commit against the intended base before merging into `main`. After each finished item report its roadmap section, status and overall closed and total package counts. Before pausing, record branch, SHA, PR, CI evidence, remaining work and a resume command in the delivery checkpoint.

## Release completed worktrees

In a checkout with [automatic cleanup](../../../docs/WORKTREE_CLEANUP.md)
enabled, the integration owner marks each finished worktree from primary
main with `npm run worktrees:cleanup -- --mark <absolute-path>`. Wait until
all users, agents, previews and tests have released that path. Mark the
tested PR worktree before fast-forwarding main. Confirm the post-merge
report. If main is already current, preview with `npm run worktrees:cleanup`
and apply with `npm run worktrees:cleanup -- --apply`. Preserve skipped
worktrees, branches, untracked data and forced-removal safeguards.
