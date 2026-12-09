#!/usr/bin/env node
// Headless, reproducible factory run: node scripts/run-factory.mjs specs/<name>.md [--run-id id] [--model sonnet] [--budget 15] [--cwd repo]
// Exit 0 = READY, 2 = ESCALATED, 1 = anything else.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Path rules must be Edit(...): Claude Code ignores Write(path) rules; Edit rules cover every file-writing tool.
export const FACTORY_TOOLS = ['Agent', 'Read', 'Glob', 'Grep', 'Edit(runs/**)', 'Edit(.worktrees/**)', 'Bash(node:*)', 'Bash(cd:*)'];
// Same flags for every headless run: project settings only (no user plugins/hooks), no MCP servers.
// The user-level CLAUDE.md still loads in -p mode, so neutralize instructions meant for other projects.
export const ISOLATION_NOTE = 'This is an isolated workspace for a small Node demo app. Instructions about other projects or HANDOFF.md files from the global CLAUDE.md do not apply here. Read and write files only inside the current working directory.';
export const BASE_FLAGS = ['--output-format', 'json', '--setting-sources', 'project,local', '--strict-mcp-config', '--append-system-prompt', ISOLATION_NOTE];

export function runClaude(prompt, { cwd, model, budget, tools, extra = [], timeoutMin = 90 }) {
  const args = ['-p', prompt, ...BASE_FLAGS, '--model', model, '--max-budget-usd', String(budget), '--allowedTools', ...tools, ...extra];
  const t0 = Date.now();
  const r = spawnSync('claude', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 << 20, timeout: timeoutMin * 60000 });
  let result = null;
  try { result = JSON.parse(r.stdout); } catch { /* keep raw below */ }
  return { result, raw: result ? null : (r.stdout || '').slice(-4000), stderr: (r.stderr || '').slice(-4000), code: r.status, wall_ms: Date.now() - t0, timed_out: r.error?.code === 'ETIMEDOUT' };
}

const opt = (args, k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const spec = args[0];
  if (!spec) { console.error('usage: run-factory.mjs specs/<name>.md [--run-id id] [--model m] [--budget usd] [--cwd repo]'); process.exit(1); }
  const cwd = path.resolve(opt(args, '--cwd', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')));
  const slug = path.basename(spec, '.md').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const run = opt(args, '--run-id', `${new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}-${slug}`);
  const r = runClaude(`/factory ${spec} --run-id ${run} --headless`, { cwd, model: opt(args, '--model', 'sonnet'), budget: opt(args, '--budget', '15'), tools: FACTORY_TOOLS });
  const dir = path.join(cwd, 'runs', run);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'claude-result.json'), JSON.stringify(r.result ?? { error: true, raw: r.raw, stderr: r.stderr, code: r.code, timed_out: r.timed_out }, null, 2));
  let verdict = 'FAILED';
  if (fs.existsSync(path.join(dir, 'state.json'))) {
    spawnSync('node', ['scripts/factory/fx.mjs', 'report', run], { cwd, encoding: 'utf8' });
    try { verdict = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).verdict; } catch { /* stays FAILED */ }
  }
  fs.rmSync(path.join(cwd, 'runs', 'LOCK'), { force: true }); // a crashed orchestrator must not block the next run
  console.log(JSON.stringify({ run_id: run, verdict, wall_s: Math.round(r.wall_ms / 1000), cost_usd: r.result?.total_cost_usd ?? null, report: path.join(dir, 'report.md'), claude_exit: r.code, timed_out: r.timed_out }));
  process.exit(verdict === 'READY' ? 0 : verdict === 'ESCALATED' ? 2 : 1);
}
