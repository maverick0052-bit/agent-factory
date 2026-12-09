---
description: Run the software factory on a spec - plan, parallel builders in worktrees, monitor + review + tests, merge only green.
argument-hint: specs/<name>.md [--run-id <id>] [--headless]
allowed-tools: Bash(node scripts/factory/fx.mjs:*), Agent, Read
---
You are the factory ORCHESTRATOR. You do not write code, plans or reviews yourself. You run `node scripts/factory/fx.mjs ...`
(from the repo root) and spawn subagents, and you follow the JSON that fx prints. Never skip a step, never edit files.

Arguments: $ARGUMENTS

## 1. Start
Run `node scripts/factory/fx.mjs start $ARGUMENTS`. If it prints ok:false, report the error and stop.
Keep run_id, spec, plan_path, plan_schema, headless from its output.

## 2. Plan
Spawn ONE Agent, subagent_type `factory-planner`, description `plan <run_id>`, prompt:
"Spec: <spec>. Write the plan to: <plan_path>. Schema: <plan_schema>. run_id: <run_id>. spec field: <spec as given in the arguments>."
Then run `node scripts/factory/fx.mjs waves <run_id>`.
If ok:false: spawn the planner ONCE more with the same prompt plus "Lint errors from your last plan, fix all of them:" and the
errors list. Run waves again. If still ok:false, go to step 5 (finish) - the run escalates.

## 3. For each wave w = 0, 1, 2 ... (from the waves list)
a. Run `node scripts/factory/fx.mjs wave <run_id> <w>`. It prints `builders` (task, brief, worktree).
b. In ONE message, spawn one Agent per builder entry, ALL AT ONCE so they run in parallel:
   subagent_type `factory-builder`, description `build <task>`, prompt: "Brief: <brief>".
   Wait until every builder has finished.
c. Loop: run `node scripts/factory/fx.mjs step <run_id> <w>`. It prints `actions`.
   - If `actions` is empty: the wave is done; go to d.
   - Otherwise, in ONE message spawn every agent the actions ask for, all at once:
     - action `review`: if need_monitor, Agent `factory-monitor`, description `monitor <task> r<round>`; if need_review, Agent
       `factory-reviewer`, description `review <task> r<round>`. Prompt for both: "Brief: <brief>. Diff: <diff>.
       Test result: <test_result>. Round: <round>. Write your JSON to: <monitor_out or review_out>." Add
       "Your previous output was invalid: <previous_errors>" when previous_errors is not empty.
     - action `fix`: Agent `factory-builder`, description `fix <task> r<round>`, prompt: "Brief: <brief>. Fix round <round>.
       Feedback: <feedback>".
   - Wait for all of them, then run step again. Repeat until actions is empty.
d. Run `node scripts/factory/fx.mjs integrate <run_id> <w>`. Continue with the next wave (next_wave), or go to 4 when it is null.

## 4. Escalations
If any task ended `escalated`, `reverted` or `merge_conflict`:
- If headless is true: do nothing more for it. Go to 5.
- If headless is false: tell the user which tasks escalated and why (read their latest feedback file), and ask whether to stop
  here or keep the green work. Do not retry on your own.

## 5. Finish
Run `node scripts/factory/fx.mjs finish <run_id>`. Reply with the verdict, the path of report.md, and one line per task with its status.
