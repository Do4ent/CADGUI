---
name: cadgui-engineering
description: Lead autonomous development of Do4ent/CADGUI as chief engineer and integrate parallel GPT-6.2 Sol specialist work with exact-commit CI gates.
---

# CADGUI engineering

1. Read `AGENTS.md`, `docs/IMPLEMENTATION_ROADMAP.md`, and the instructions in `agents/`. Compare the delivery checkpoint with the current Git and GitHub state.
2. Act as chief engineer. Use GPT-6.3 Astra (`gpt-6.3-astra`) for the lead when the host exposes it and allows selecting it. If the host fixes the lead model or the requested model is unavailable, disclose the limitation and retain responsibility for design, review, integration, and delivery.
3. Announce the function before starting it. Use parallel GPT-6.2 Sol agents for independent work whenever available. Check the model catalog before selecting models. Give each worker a base commit, an isolated branch or worktree, exclusive file ownership, an acceptance contract, and verification commands. Allocate shared changes to the integrator and report actual agent launches.
4. Search for reusable solutions before implementation. Check the existing project and installed APIs first, then upstream repositories, packages and documentation. Verify license and redistribution terms, platform fit, compatibility, maintenance and behavior on a representative case. Record the candidates and decision in the task or PR. Reuse or adapt suitable solutions. Implement from scratch only where no suitable solution exists, explaining the gap.
5. Integrate against the current base, review the behavior, and run repository tests, the production build, and relevant Chromium cases. Open a small PR for each delivery. Verify hosted CI on the exact commit targeting the intended base before merging into `main`.
6. After each completed item, report its roadmap section, status, and overall closed and total package counts. Record the current branch, commit, PR and CI evidence in the delivery checkpoint when work pauses.
