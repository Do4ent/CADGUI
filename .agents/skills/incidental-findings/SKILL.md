---
name: incidental-findings
description: Handle incidental findings as soon as they arise during any task. Verify and fix authorized issues, check the result, and report each outcome.
---

# Incidental findings

Use this skill alongside the primary workflow on every task. Act as soon as
you notice a defect, mistake, unnecessary cost, unclear wording, missing
capability or improvement opportunity. Apply the same rule to findings
from parallel workers.

## Act immediately

1. Check the evidence. Reproduce a bug or verify the relevant behavior.
   For an idea, assess its value, cost and fit with the user's goal.
   Distinguish confirmed problems from hypotheses. Combine duplicates.
2. Fix confirmed issues and implement useful, safe improvements within
   the authorized scope immediately. Do not wait for the final report,
   ask for routine confirmation or require another “Go”.
3. Keep the primary task moving. Workers handle fixes in their assigned
   files and promptly send cross-cutting findings to the orchestrator.
   The orchestrator assigns one owner and starts independent work in
   parallel when possible. Isolate unrelated edits in separate worktrees
   or PRs. Sequence changes to shared files.
4. Verify each change with appropriate checks. Add regression coverage
   for defects where practical. Follow the project's review, build and
   CI rules. If verification fails, investigate and correct the cause.
5. If a fix is blocked, do all safe preparatory work now. Record the
   evidence, what you tried, the blocker and the next concrete action
   in the checkpoint. Ask one focused question only when a necessary
   decision or authorization is missing. Continue independent work.

Respect explicit instructions, safety limits and permissions. Do not
expand a bounded task into an unrelated audit. Avoid destructive actions
or irreversible external changes without the required authorization.

## Report outcomes

End the final answer with a short findings section in the user's chat
language. Use one single-line bullet per distinct finding. Pair the
observation with the action taken and verification result, or the specific
blocker and next action. Label unverified work accurately. Omit the
section if there are no findings. Never include secrets or private data.

Example in Russian

### Попутные находки

- При смене единиц оставалась старая подпись. Исправил её и проверил переключение в браузере.
- Два диалога имели одинаковое имя. Уточнил подписи и добавил тест доступности.
