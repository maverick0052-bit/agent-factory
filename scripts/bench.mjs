#!/usr/bin/env node
// Benchmark: each spec x mode in a fresh workspace with no git history (so held-out tests cannot leak), then the same
// scoring for both modes: held-out tests, own suite, and one post-hoc review of the final diff by factory-reviewer.
// Usage: node scripts/bench.mjs --specs S1,S2 --modes single,factory [--rep 1] [--model sonnet] --work <dir>
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, git, sh, testCounts, readJson, writeJson, validate, loadSchema } from './factory/lib.mjs';
import { runClaude } from './run-factory.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const specs = opt('--specs', 'S1,S2,S3,S4,S5').split(',');
const modes = opt('--modes', 'single,factory').split(',');
const reps = +opt('--rep', '1');
const model = opt('--model', 'sonnet');
const work = path.resolve(opt('--work', path.join(ROOT, '..', 'agent-factory-bench')));
const RESULTS = path.join(ROOT, 'results');
const EXCLUDE = [/^bench\//, /^results\//, /^docs\//, /^(CLAUDE|HANDOFF|DECISIONS|MORNING|README|SETUP)\.md$/, /^\.claude\/settings\.local\.json$/];
const SINGLE_TOOLS = ['Read', 'Glob', 'Grep', 'Edit(demo-app/**)', 'Bash(node:*)', 'Bash(cd:*)'];
const BUDGET = { single: 6, factory: 15, review: 3 };

const specFile = id => fs.readdirSync(path.join(ROOT, 'specs')).find(f => f.startsWith(id + '-'));
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const sumUsage = mu => Object.values(mu || {}).reduce((a, u) => ({ in: a.in + (u.inputTokens || 0), out: a.out + (u.outputTokens || 0),
  cache_read: a.cache_read + (u.cacheReadInputTokens || 0), cache_create: a.cache_create + (u.cacheCreationInputTokens || 0) }), { in: 0, out: 0, cache_read: 0, cache_create: 0 });
const node = (a, cwd) => { const r = spawnSync('node', a, { cwd, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: r.stdout || '', err: r.stderr || '' }; };

function makeWorkspace(ws) {
  const files = git(['ls-files']).out.split('\n').filter(f => f && !EXCLUDE.some(rx => rx.test(f)));
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(ws, f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(ws, f)); }
  git(['init', '-q', '-b', 'main'], ws); git(['add', '-A'], ws); git(['commit', '-q', '-m', 'bench base'], ws);
  return git(['rev-parse', 'HEAD'], ws).out;
}

function runOnce(spec, mode, rep) {
  const sf = specFile(spec); if (!sf) throw new Error(`no spec file for ${spec}`);
  const id = `${stamp()}-${spec.toLowerCase()}-${mode}-${rep}`;
  const ws = path.join(work, id); fs.mkdirSync(ws, { recursive: true });
  const base = makeWorkspace(ws);
  const rec = { spec, mode, rep, run_id: id, model, workspace: ws, base_commit: base, started: new Date().toISOString() };
  const runDir = path.join(ws, 'runs', id);
  console.error(`[bench] ${id} start`);
  const t0 = Date.now();
  if (mode === 'factory') {
    const r = node(['scripts/run-factory.mjs', `specs/${sf}`, '--run-id', id, '--model', model, '--budget', String(BUDGET.factory)], ws);
    try { Object.assign(rec, { runner: JSON.parse(r.out.trim().split('\n').pop()) }); } catch { rec.runner = { raw: (r.out + r.err).slice(-2000) }; }
  } else {
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(path.join(ws, 'runs', 'CURRENT'), id);
    fs.appendFileSync(path.join(runDir, 'events.jsonl'), JSON.stringify({ ts: new Date().toISOString(), run_id: id, event: 'run.start', agent_id: null, agent_type: null, task_id: null, tool: null, data: { spec: `specs/${sf}`, mode: 'single', base_commit: base } }) + '\n');
    const r = runClaude(`Implement the spec in specs/${sf} in this repository. The app is in demo-app/. Write tests for the new behavior and make sure \`node --test demo-app/test/\` passes before you finish. Do not run git. Reply with a short summary.`,
      { cwd: ws, model, budget: BUDGET.single, tools: SINGLE_TOOLS, extra: ['--disallowedTools', 'Agent'] });
    writeJson(path.join(runDir, 'claude-result.json'), r.result ?? { error: true, raw: r.raw, stderr: r.stderr, code: r.code, timed_out: r.timed_out });
    fs.appendFileSync(path.join(runDir, 'events.jsonl'), JSON.stringify({ ts: new Date().toISOString(), run_id: id, event: 'run.end', agent_id: null, agent_type: null, task_id: null, tool: null, data: { mode: 'single' } }) + '\n');
    git(['add', '-A'], ws); git(['commit', '-q', '-m', `single: ${spec}`], ws);
  }
  rec.wall_ms = Date.now() - t0;
  fs.writeFileSync(path.join(ws, 'runs', 'CURRENT'), ''); // stop hook logging before measurement
  const cr = fs.existsSync(path.join(runDir, 'claude-result.json')) ? readJson(path.join(runDir, 'claude-result.json')) : {};
  Object.assign(rec, { cost_usd: cr.total_cost_usd ?? null, tokens: sumUsage(cr.modelUsage), turns: cr.num_turns ?? null, claude_error: cr.error || cr.is_error || false });
  if (mode === 'factory' && fs.existsSync(path.join(runDir, 'report.json'))) {
    const rep2 = readJson(path.join(runDir, 'report.json'));
    Object.assign(rec, { verdict: rep2.verdict, fix_rounds: rep2.totals.fix_rounds, internal_review: rep2.totals.review_issues, tasks: rep2.tasks.length,
      waves: rep2.waves, task_status: Object.fromEntries(rep2.tasks.map(t => [t.id, t.status])), agents: rep2.totals.agents });
  } else if (mode === 'single') Object.assign(rec, { verdict: null, fix_rounds: 0, internal_review: null });
  // Score: changed files, own suite, held-out tests.
  rec.files_changed = git(['diff', '--name-only', `${base}..HEAD`], ws).out.split('\n').filter(Boolean);
  rec.diffstat = git(['diff', '--shortstat', `${base}..HEAD`], ws).out;
  fs.writeFileSync(path.join(runDir, 'final.patch'), git(['diff', `${base}..HEAD`], ws).out + '\n');
  const own = sh('node --test demo-app/test/', ws, 240000); const oc = testCounts(own.out);
  rec.own_tests = { exit: own.code, pass: oc.pass, fail: oc.fail };
  fs.mkdirSync(path.join(ws, 'demo-app', 'test', 'heldout'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'bench', 'heldout', `${spec}.test.mjs`), path.join(ws, 'demo-app', 'test', 'heldout', `${spec}.test.mjs`));
  const ho = sh(`node --test demo-app/test/heldout/${spec}.test.mjs`, ws, 240000); const hc = testCounts(ho.out);
  rec.heldout = { exit: ho.code, pass: hc.pass, fail: hc.fail, total: hc.total, failed: [...ho.out.matchAll(/^✖ (S\d .*?) \(/gm)].map(m => m[1]).filter((v, i, a) => a.indexOf(v) === i) };
  // Post-hoc review: same reviewer, same model, for both modes. Not counted in the run's cost.
  const mout = path.join(runDir, 'measure-review.json').replace(/\\/g, '/');
  const mr = runClaude(`Brief: ${path.join(ws, 'specs', sf).replace(/\\/g, '/')} (the spec is the task). Diff: ${path.join(runDir, 'final.patch').replace(/\\/g, '/')}. Test result: none. Round: 0. Use task_id "final". Write your JSON to: ${mout}`,
    { cwd: ws, model, budget: BUDGET.review, tools: ['Read', 'Glob', 'Grep', 'Edit(runs/**)'], extra: ['--agent', 'factory-reviewer'], timeoutMin: 20 });
  let review = null; try { review = readJson(mout); } catch { /* recorded as null */ }
  const valid = review && !validate(loadSchema('review'), review).length;
  rec.posthoc_review = valid ? { verdict: review.verdict, ...['blocker', 'suggestion', 'nit'].reduce((a, s) => ({ ...a, [s]: review.issues.filter(i => i.severity === s).length }), {}) } : { error: 'no valid review', cost_usd: mr.result?.total_cost_usd ?? null };
  rec.posthoc_review_cost_usd = mr.result?.total_cost_usd ?? null;
  // Keep the evidence in the repo.
  const dest = path.join(RESULTS, 'runs', id); fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(runDir)) fs.copyFileSync(path.join(runDir, f), path.join(dest, f));
  fs.writeFileSync(path.join(dest, 'heldout-output.txt'), ho.out.slice(-20000));
  console.error(`[bench] ${id} done: heldout ${rec.heldout.pass}/${rec.heldout.total}, ${Math.round(rec.wall_ms / 1000)} s, $${rec.cost_usd}`);
  return rec;
}

export function table(rows) {
  const k = n => n == null ? '-' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(0) + 'k' : String(n);
  return ['| Spec | Mode | Held-out tests | Own suite | Verdict | Fix rounds | Internal review (blockers) | Post-hoc review B/S/N | Wall | Tokens in/out | Cache read | Cost |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map(r => `| ${r.spec} | ${r.mode} | ${r.heldout?.pass ?? '-'}/${r.heldout?.total ?? '-'} | ${r.own_tests?.pass ?? '-'} pass, ${r.own_tests?.fail ?? '-'} fail | ${r.verdict ?? '-'} | ${r.fix_rounds ?? '-'} | ${r.internal_review ? r.internal_review.blocker : '-'} | ${r.posthoc_review?.error ? 'n/a' : `${r.posthoc_review.blocker}/${r.posthoc_review.suggestion}/${r.posthoc_review.nit}`} | ${Math.round(r.wall_ms / 1000)} s | ${k(r.tokens?.in)}/${k(r.tokens?.out)} | ${k(r.tokens?.cache_read)} | ${r.cost_usd != null ? '$' + r.cost_usd.toFixed(2) : '-'} |`)].join('\n');
}

if (git(['status', '--porcelain', '--', 'demo-app', 'specs', 'scripts', '.claude', 'schemas', 'bench']).out) { console.error('commit your changes first: the workspace copies tracked files from the working tree'); process.exit(1); }
fs.mkdirSync(RESULTS, { recursive: true });
const bj = path.join(RESULTS, 'benchmark.json');
const all = fs.existsSync(bj) ? readJson(bj) : [];
for (const spec of specs) for (let rep = 1; rep <= reps; rep++) for (const mode of modes) {
  let rec; try { rec = runOnce(spec, mode, rep); } catch (e) { rec = { spec, mode, rep, error: String(e.stack || e).slice(0, 2000) }; console.error(e); }
  all.push(rec); writeJson(bj, all);
  // Keep any hand-written analysis below the marker when the table is regenerated.
  const md = path.join(RESULTS, 'benchmark.md'), MARK = '<!-- analysis -->';
  const old = fs.existsSync(md) ? fs.readFileSync(md, 'utf8') : '';
  const tail = old.includes(MARK) ? old.slice(old.indexOf(MARK)) : MARK + '\n';
  fs.writeFileSync(md, `# Benchmark results\n\nGenerated by scripts/bench.mjs. One row per run.\n\n${table(all.filter(r => !r.error))}\n\n${tail}`);
}
