---
name: incidental-findings
description: Capture incidental issues and improvement ideas during any task and list each observation with a concrete proposal at the end of the user-facing answer.
---

# Incidental findings

Use this skill alongside the task's primary workflow. As you work, keep a short
list of anything you happen to notice that could be fixed, improved or added.
Include bugs, mistakes, unnecessary costs or work, confusing wording, missing
capabilities and ideas. Include observations from parallel workers.

- Keep the original task moving. Do not start a separate audit or make unrelated
  changes solely to populate this list.
- Distinguish observed behavior from hypotheses and ideas. Note evidence or a
  location when it helps the reader act. Never include secrets or private data.
- Consolidate duplicates while retaining every distinct finding. Mark completed
  fixes clearly. For an open item, propose a specific next action.
- End the final response with a short findings section in the user's chat
  language. Use one bullet per item on one line, pairing what you noticed
  with what you suggest or already fixed. Put this section after the main
  result, links, progress and next steps.
- If nothing came up, omit the section. Do not invent findings.

Example in Russian

### Попутные находки

- При смене единиц поле сохраняет прежнюю подпись. Предлагаю обновлять её вместе со значением.
- Два диалога имели одинаковое имя. Исправил подписи и добавил проверку доступности.
