# agent-factory

A software factory built only from Claude Code's own features: subagents, git worktrees, a slash command and hooks.
One agent plans. Several agents build in parallel, each in its own worktree. Agents check and review each change,
and only branches that pass tests, the plan check and the review get merged. Nothing else is installed.

![Replay of a real /factory run on spec S2: one plan rejected by lint, then three builders in parallel](docs/replay-s2.svg)

*Replay of a real run at 10x speed, generated from that run's `events.jsonl` with `scripts/replay-svg.mjs`. It is not a screen
recording. The grey bar is a single Claude agent doing the same spec.*

![Screen recording of an interactive /factory run on spec S2, 4x speed](docs/factory-run.gif)

*Screen recording of a real interactive `/factory specs/S2-link-management.md` session, 4x speed (104 s run). Planner, then three builders in parallel, monitors and reviewers, three merges, verdict READY. Evidence: [results/interactive/](results/interactive/).*

**Result, up front:** on the 5 benchmark specs the factory produced correct code every time (25/25 hidden tests), but so did one
plain Claude agent. The factory was 3.2x slower and 2.8x more expensive. Details and reasons are in [Benchmark](#benchmark).

## Quick start

Requirements: Claude Code 2.1+, Node 22.5+ (uses the built-in `node:sqlite` and `node:test`), git.

```bash
# interactive, from the repo root (merges into the current branch, so use a scratch branch)
git checkout -b try-factory
claude
> /factory specs/S2-link-management.md
# without an allowlist Claude asks before each tool call; the recorded run passed
# --allowedTools Agent Read Glob Grep "Edit(runs/**)" "Edit(.worktrees/**)" "Bash(node:*)" "Bash(cd:*)"

# headless and reproducible: exit 0 = READY, 2 = ESCALATED, 1 = FAILED
node scripts/run-factory.mjs specs/S2-link-management.md --model sonnet --budget 15

# dashboard and replay from recorded runs
node scripts/dashboard.mjs                                   # -> dashboard.html
node scripts/replay-svg.mjs results/runs/<run-id> --out docs/replay.svg

# benchmark: single agent vs factory, each run in a fresh workspace
node scripts/bench.mjs --specs S1,S2 --modes single,factory --rep 1 --work <empty dir outside the repo>

# self-tests
node --test test/factory/ demo-app/test/
```

## Pipeline

```mermaid
flowchart LR
  S[specs/name.md] --> P[Planner<br/>subagent]
  P -->|plan.json| L{fx waves<br/>schema + lint}
  L -->|rejected, 1 retry| P
  L -->|waves| W[fx wave<br/>1 worktree + branch<br/>per task]
  W --> B1[Builder 1]
  W --> B2[Builder 2]
  W --> B3[Builder N]
  B1 & B2 & B3 --> T[Tester script<br/>commit, scope check,<br/>task test + full suite]
  T -->|red| F[Feedback file]
  T -->|green| M[Plan monitor<br/>acceptance criteria]
  T -->|green| R[Reviewer<br/>Code Reviewer rules]
  M & R --> G{Gate}
  G -->|gap or blocker,<br/>round < 2| F
  F --> B1
  G -->|2 fix rounds failed| E[Escalate<br/>ask user / exit 2]
  G -->|pass| I[Integrator script<br/>merge one at a time,<br/>full suite, revert on red]
  I --> Rep[report.md + report.json]
  H[(Hooks:<br/>events.jsonl)] -.-> P & B1 & M & R
```

| Role | What it is | Persona it follows | Model | Can write to |
|---|---|---|---|---|
| Orchestrator | `.claude/commands/factory.md`, main thread | none: follows the JSON `fx.mjs` prints | session model | nothing (runs `fx`, spawns agents) |
| Planner | `.claude/agents/factory-planner.md` | Multi-Agent Systems Architect | sonnet | `runs/**` |
| Builder | `.claude/agents/factory-builder.md` | Minimal Change Engineer | sonnet | `.worktrees/**` (its brief limits it to its own worktree; the scope check enforces it) |
| Plan monitor | `.claude/agents/factory-monitor.md` | Evidence Collector | haiku | `runs/**` |
| Reviewer | `.claude/agents/factory-reviewer.md` | Code Reviewer | sonnet | `runs/**` |
| Tester, integrator, report | `scripts/factory/fx.mjs` | none: deterministic, no LLM | none | git, `runs/` |

The original persona files are in `.claude/agents/`. Each factory agent is a short wrapper (25-35 lines) that quotes the persona's
key rules and fixes its JSON output. This keeps every spawn small.

**Strict hand-offs.** Every hand-off is a file checked against a JSON schema in `schemas/`:
plan, monitor result, review, test result and report. The plan lint also rejects:
- vague words such as "appropriate", "as needed" or "etc"
- absolute paths
- dependency cycles
- a test command that does not name one of the task's test files

**Waves.** `fx waves` computes them from `depends_on` and file overlap. Tasks that write the same file never share a wave.

**The gate.** A task merges only when all of these hold:
- its own test passes with at least one test, and one of its test files changed
- the full suite passes on its branch
- it changed no files outside its scope
- the monitor marks every acceptance criterion as met
- the reviewer finds zero blockers

If it fails, a fresh builder gets the brief plus a feedback file, at most twice. After that the task escalates.

**Events.** The `SubagentStart`, `SubagentStop` and `PostToolUse` hooks (`.claude/hooks/log-event.mjs`) append one JSON line
per event to `runs/<run-id>/events.jsonl`. The scripts add test results, merges and escalations. `SubagentStop` reads the
agent's transcript to count its tokens.

## Benchmark

Each spec was run twice: once by one Claude agent given only the spec, once by the factory.

- **Same conditions for both:** model (sonnet), start commit, tool permissions, and a fresh workspace with no git history.
- **Scoring:** hidden acceptance tests (`bench/heldout/`) that neither mode saw, added only after the run.
- **Same post-hoc review:** the same reviewer agent reviewed both modes' final diffs.

There was one run per spec, on 2026-12-09.

| Spec | Size | Mode | Hidden tests | Own tests | Fix rounds | Post-hoc review B/S/N | Wall | Cost |
|---|---|---|---|---|---|---|---|---|
| S1 404 for unknown code | small fix | single | 3/3 | 7 | 0 | 0/0/0 | 13 s | $0.17 |
| | | factory | 3/3 | 7 | 0 | 0/0/0 | 70 s | $0.30 |
| S2 list, delete, update | 3 parallel features | single | 6/6 | 11 | 0 | 0/0/0 | 30 s | $0.14 |
| | | factory | 6/6 | 21 | 0 | 0/0/1 | 135 s | $0.76 |
| S3 click stats + DB migration | feature | single | 6/6 | 12 | 0 | 0/0/1 | 27 s | $0.12 |
| | | factory | 6/6 | 12 | 0 | 0/1/1 | 98 s | $0.35 |
| S4 link expiry | feature | single | 6/6 | 11 | 0 | 0/0/1 | 52 s | $0.21 |
| | | factory | 6/6 | 15 | 1 | 0/1/1 | 160 s | $0.58 |
| S5 API keys, error format, request ids | cross-cutting | single | 4/4 | 10 | 0 | 0/0/1 | 61 s | $0.24 |
| | | factory | 4/4 | 16 | 0 | 0/0/2 | 120 s | $0.44 |
| **Total** | | single | **25/25** | 51 | 0 | 0/0/3 | **182 s** | **$0.87** |
| | | factory | **25/25** | 71 | 1 | 0/2/5 | **583 s** | **$2.42** |

B/S/N = blockers, suggestions, nits. Single-agent review counts are corrected for a harness bug: a bookkeeping file got into its
diffs. Raw data is in [`results/benchmark.json`](results/benchmark.json), the full analysis in [`results/benchmark.md`](results/benchmark.md),
and the evidence for every run (events, plans, reviews, diffs, hidden-test output) in [`results/runs/`](results/runs/).

**The factory loses on these specs:**
- **The specs had already done the planner's job.** Each one states exact routes, status codes and JSON bodies. Vague plans are the failure the factory guards against, and these specs leave little to misread.
- **The changes are small.** The app is about 150 lines and the largest change about 200 lines. One agent holds it all in context. Splitting the work only adds hand-offs: each subagent re-reads the code, so cache reads were 4.6M tokens against 0.95M.
- **Parallelism has a fixed cost.** On S2 the three parallel builders took 24 s of the 130 s run. Planning took 67 s, because the first plan was rejected and redone, and the checks took 28 s.
- **The tests could not tell the modes apart.** Both scored 100%, and one run per spec cannot show a single agent that fails 1 time in 5.

**What the extra steps did catch:** the S2 plan lint rejected a plan whose three tasks had no test files, before any builder ran.
On S4, the plan monitor found that the default-clock acceptance criterion had no test and sent the builder back once. The factory also
wrote 40% more tests. No reviewer found a blocker in either mode.

**Where the factory should win (not measured):** code too large for one context, vague user-story specs, many independent
tasks with long build times, and enough repetitions to measure failure rates.

## Walkthrough: one full run (S2, `results/runs/20261209-103231-s2-factory-1/`)

Times are seconds from the start of the run.

1. **0 s, start.** `fx start` checks that the checkout is clean and no other run holds `runs/LOCK`. It records the base commit and the spec's sha256, and writes `runs/CURRENT` so the hooks know where to log.
2. **3–39 s, plan 1.** The planner reads the spec and the code, then writes `plan.json`. `fx waves` **rejects it**: `$.tasks[0..2].test_files: required`.
3. **43–70 s, plan 2.** The planner gets the lint errors and rewrites the plan. It is accepted with 3 tasks:
   - `list-links` (7 acceptance criteria, 7 edge cases)
   - `delete-link` (5 and 3)
   - `update-link` (6 and 6)

   Each task has its own route file and test file, so `fx waves` puts all three in **one wave**.
4. **74 s, worktrees.** `fx wave` creates `.worktrees/<run>/<task>` on branch `factory/<run>/<task>` for each task. It writes a brief per task: the worktree path and the task's JSON.
5. **74–98 s, three builders in parallel**, spawned in one message. None of them runs git.
6. **100–102 s, tester.** `fx step` commits each worktree, checks that only allowed files changed, and runs the task test and the full suite. Results:
   - `list-links`: 8/8 tests, full suite 14 pass
   - `delete-link`: 2/2, suite 8
   - `update-link`: 5/5, suite 11

   All green.
7. **103–126 s, monitor and reviewer.** Six agents run in parallel, one monitor and one reviewer per task. All three monitors mark every acceptance criterion met, and all three reviewers approve. The `list-links` reviewer adds one suggestion: a huge digit-only `offset` becomes an unsafe JavaScript number.
8. **129 s, merge.** `fx integrate` merges the three branches one at a time and runs the full suite after each merge.
9. **131 s, finish.** The final suite passes 21/21. `report.md` gives the verdict **READY**.
10. **Afterwards, scoring.** The hidden tests passed 6/6, and the post-hoc review found 0 blockers.

The S4 run shows the fix loop: the monitor flags a gap (!), a fix-round builder runs, and the re-check passes.

![Replay of the S4 run with one fix round](docs/replay-s4.svg)

## Dashboard

`node scripts/dashboard.mjs` writes [`dashboard.html`](dashboard.html), one static file with the data embedded. It has:
- a run picker
- stat tiles
- the timeline, one lane per task, with the builder, monitor and reviewer side by side
- test, verdict and merge markers
- the single agent's run on the same scale
- the benchmark charts and table
- an event table
- dark mode

Hover any bar for its tokens.

![Dashboard](docs/dashboard.png)

## Lessons learned

1. **Measure against a plain agent before you build the pipeline.** With precise specs and small code, one agent was as correct and 3x cheaper. A factory has to earn its overhead.
2. **Keep the deterministic parts out of the LLM.** Testing, scope checks, waves, merging and the verdict are scripts. The orchestrator only follows `fx step`'s JSON, which made runs predictable. LLM tokens go only to planning, building and judging.
3. **Strict schemas catch real failures.** The plan lint stopped a plan with no test files before any builder ran. Without it, three builders would have guessed.
4. **The plan monitor and the reviewer find different things.** The only fix round came from the monitor (an untested acceptance criterion), not from the reviewer.
5. **Verify the platform, don't assume it.** Five things only showed up on real runs:
   - `Write(path)` permission rules are ignored; only `Edit(path)` rules apply to file writes.
   - `cd <dir> && git commit` is blocked in headless mode.
   - The built-in `isolation: worktree` gives random branch names.
   - Git Bash turns `/factory` into a file path.
   - `~/.claude/CLAUDE.md` still loads with `--setting-sources project,local`.
6. **Hidden tests and the same post-hoc reviewer for both modes keep a benchmark honest.** Run each mode in a workspace with no git history, or the hidden tests leak through `git log`.
7. **Hooks see only tool calls that ran.** A denied call never reaches `PostToolUse`. The first failed run was visible only in the orchestrator's last message.

## Repository layout

```
.claude/commands/factory.md     orchestrator procedure (/factory)
.claude/agents/factory-*.md     planner, builder, monitor, reviewer (+ the 8 original personas)
.claude/hooks/log-event.mjs     events.jsonl logger
.claude/settings.json           hooks + deny rules (git merge/reset/push, rm) for agents
scripts/factory/fx.mjs          start, waves, wave, step (tester + gate), integrate, report, finish
scripts/factory/lib.mjs         schema validator, waves, plan lint, token counting, event log
scripts/run-factory.mjs         headless runner (claude -p)
scripts/bench.mjs               benchmark harness
scripts/dashboard.mjs           dashboard.html generator (+ dashboard.template.html)
scripts/replay-svg.mjs          animated replay from events.jsonl
schemas/                        plan, monitor, review, test-result, report
demo-app/                       URL shortener: node:http + node:sqlite, zero dependencies
specs/                          S1..S5 benchmark specs
bench/heldout/                  hidden acceptance tests (never copied into a run workspace)
results/                        benchmark.json, benchmark.md, runs/<run-id>/ evidence
docs/DESIGN.md                  Stage 1 design (some choices changed: see DECISIONS.md)
DECISIONS.md                    every decision taken without the owner, with how to undo it
```

## Interactive runs

Two interactive `/factory` sessions on S2, each on a scratch branch from master b5b3aa0 (model sonnet):

| Run | Wall | Builders | Fix rounds | Final suite | Verdict |
|---|---|---|---|---|---|
| [20261209-113948](results/interactive/20261209-113948-s2-link-management/report.md) | 143 s | 3 in parallel | 0 | 18 pass, 0 fail | READY |
| [20261209-120426](results/interactive/20261209-120426-s2-link-management/report.md) (recorded) | 104 s | 3 in parallel | 0 | 20 pass, 0 fail | READY |

## Known limits

- Only headless runs were benchmarked. The interactive path was run twice (S2, both READY; see above), not benchmarked.
- The SVG replays are generated from real events. The GIF is the only screen recording.
- One run per spec, one model, one small app. Treat the benchmark as an honest data point, not a general result.
- Builders may run `node`, which could run git through a script. The `settings.json` deny rules cover only direct Bash git calls.
