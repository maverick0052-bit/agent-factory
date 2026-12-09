#!/usr/bin/env node
// Factory CLI: the deterministic half of the pipeline. /factory (the LLM orchestrator) calls these subcommands and
// follows the JSON they print. Usage: node scripts/factory/fx.mjs <start|waves|wave|step|integrate|finish|report> ...
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ROOT, runDir, norm, readJson, writeJson, loadSchema, emit, readEvents, validate, lintPlan, computeWaves,
  overlaps, testCounts, sh, git } from './lib.mjs';

const MAX_FIX_ROUNDS = 2;
const MAX_REVIEW_ASKS = 2;
const abs = p => norm(path.resolve(ROOT, p));
const out = o => console.log(JSON.stringify(o, null, 2));
const die = (msg, extra = {}) => { out({ ok: false, error: msg, ...extra }); process.exit(1); };

const statePath = run => path.join(runDir(run), 'state.json');
const loadState = run => { if (!fs.existsSync(statePath(run))) die(`unknown run ${run}`); return readJson(statePath(run)); };
const saveState = s => writeJson(statePath(s.run_id), s);
const loadPlan = run => readJson(path.join(runDir(run), 'plan.json'));
const art = (run, name) => abs(path.join('runs', run, name));
const setStatus = (s, id, status, data = {}) => { s.tasks[id].status = status; emit(s.run_id, 'task.status', { task_id: id, data: { status, round: s.tasks[id].round, ...data } }); };

function suite(cmd, cwd) {
  const r = sh(cmd, cwd);
  const c = testCounts(r.out);
  return { exit_code: r.code, pass: c.pass, fail: c.fail, total: c.total, ms: r.ms, tail: r.out.split('\n').slice(-40).join('\n').slice(-4000) };
}

// ---------- start <spec> [--run-id id] [--headless]
function start(args) {
  const spec = args[0];
  if (!spec || !fs.existsSync(path.join(ROOT, spec))) die(`spec not found: ${spec}`);
  const lock = path.join(ROOT, 'runs', 'LOCK');
  if (fs.existsSync(lock)) die(`another run holds runs/LOCK (${fs.readFileSync(lock, 'utf8').trim()}); finish it or delete the file`);
  // settings.local.json is rewritten by Claude Code itself ("always allow"), so it does not count as dirty.
  const dirty = git(['status', '--porcelain', '--', '.', ':!.claude/settings.local.json']).out;
  if (dirty) die('main checkout has uncommitted changes; commit or stash them first', { dirty });
  const i = args.indexOf('--run-id');
  const slug = path.basename(spec, '.md').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const run = i >= 0 ? args[i + 1] : `${new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}-${slug}`;
  fs.mkdirSync(runDir(run), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'runs', 'CURRENT'), run);
  fs.writeFileSync(lock, run);
  git(['worktree', 'prune']);
  const base = git(['rev-parse', 'HEAD']).out;
  const s = {
    run_id: run, spec, spec_sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, spec))).digest('hex'),
    base_commit: base, branch: git(['rev-parse', '--abbrev-ref', 'HEAD']).out, headless: args.includes('--headless'),
    started: new Date().toISOString(), tasks: {},
  };
  saveState(s);
  const v = spawnSync('claude', ['--version'], { encoding: 'utf8' });
  emit(run, 'run.start', { data: { spec, spec_sha256: s.spec_sha256, base_commit: base, claude_version: (v.stdout || '').trim() || null, headless: s.headless } });
  out({ ok: true, run_id: run, spec: abs(spec), plan_path: art(run, 'plan.json'), plan_schema: abs('schemas/plan.schema.json'), headless: s.headless });
}

// ---------- waves <run>: validate + lint the planner's plan.json, compute waves.
function waves([run]) {
  const s = loadState(run);
  const p = path.join(runDir(run), 'plan.json');
  if (!fs.existsSync(p)) die('plan.json missing; the planner must write it');
  let plan; try { plan = readJson(p); } catch (e) { die(`plan.json is not valid JSON: ${e.message}`); }
  const errors = lintPlan(plan, loadSchema('plan'));
  if (errors.length) { emit(run, 'plan.invalid', { data: { errors: errors.slice(0, 20) } }); die('plan rejected', { errors }); }
  plan.base_commit = s.base_commit;
  plan.waves = computeWaves(plan.tasks);
  writeJson(p, plan);
  plan.waves.forEach((ids, w) => ids.forEach(id => { s.tasks[id] = { status: 'planned', wave: w, round: 0, asks: {} }; }));
  saveState(s);
  emit(run, 'plan.ok', { data: { tasks: plan.tasks.length, waves: plan.waves } });
  out({ ok: true, waves: plan.waves });
}

// ---------- wave <run> <w>: worktree + brief per task; tasks with an unmerged dependency are blocked.
function wave([run, w]) {
  const s = loadState(run); const plan = loadPlan(run); w = +w;
  const head = git(['rev-parse', 'HEAD']).out;
  const ready = [], blocked = [];
  for (const id of plan.waves[w] || []) {
    const t = plan.tasks.find(x => x.id === id);
    if (t.depends_on.some(d => s.tasks[d]?.status !== 'merged')) { setStatus(s, id, 'blocked'); blocked.push(id); continue; }
    const wt = path.join(ROOT, '.worktrees', run, id), branch = `factory/${run}/${id}`;
    if (fs.existsSync(wt)) die(`worktree exists: ${wt}`);
    const r = git(['worktree', 'add', '-q', wt, '-b', branch, head]);
    if (r.code) die(`git worktree add failed: ${r.err}`);
    Object.assign(s.tasks[id], { base: head, branch, worktree: norm(wt) });
    const brief = path.join(runDir(run), `brief-${id}.md`);
    fs.writeFileSync(brief, [
      `# Task ${id}: ${t.title}`, '',
      `Worktree: ${norm(wt)}`,
      `Every path in this task is relative to that worktree. Read, Edit and Write only under ${norm(wt)}/ using absolute paths.`,
      `Run tests from the worktree, for example: cd "${norm(wt)}" && ${t.test_command}`, '',
      '```json', JSON.stringify(t, null, 2), '```', '',
    ].join('\n'));
    setStatus(s, id, 'building', { wave: w });
    ready.push({ task: id, brief: abs(brief), worktree: norm(wt) });
  }
  saveState(s);
  emit(run, 'wave.start', { data: { wave: w, task_ids: ready.map(x => x.task), blocked } });
  out({ ok: true, wave: w, builders: ready, blocked });
}

// Tester: commit the builder's work, check scope, run the task test and the full suite. Deterministic, no LLM.
function check(s, plan, id) {
  const st = s.tasks[id], t = plan.tasks.find(x => x.id === id), r = st.round, wt = st.worktree, run = s.run_id;
  git(['add', '-A'], wt);
  if (git(['diff', '--cached', '--quiet'], wt).code) git(['commit', '-q', '-m', `factory(${id}): round ${r}`], wt);
  const commit = git(['rev-parse', 'HEAD'], wt).out;
  const changed = git(['diff', '--name-only', `${st.base}..HEAD`], wt).out.split('\n').filter(Boolean);
  fs.writeFileSync(path.join(runDir(run), `diff-${id}-r${r}.patch`), git(['diff', `${st.base}..HEAD`], wt).out + '\n');
  const allowed = [...t.files_write, ...t.test_files];
  const violations = changed.filter(f => !allowed.some(a => overlaps(a, f)) || t.forbidden.some(x => overlaps(x, f)));
  emit(run, 'scope.result', { task_id: id, data: { round: r, ok: !violations.length, violations, changed } });
  const res = { task_id: id, round: r, status: 'error', command: t.test_command, exit_code: -1, duration_ms: 0, tests_total: null, tests_pass: null,
    tests_fail: null, commit, changed_files: changed, scope_violations: violations, test_files_changed: false, suite: { exit_code: -1, pass: null, fail: null }, log_tail: '' };
  if (!changed.length) res.log_tail = 'builder made no changes';
  else {
    const tr = sh(t.test_command, wt); const c = testCounts(tr.out);
    const su = suite(plan.suite_command, wt);
    Object.assign(res, { exit_code: tr.code, duration_ms: tr.ms + su.ms, tests_total: c.total, tests_pass: c.pass, tests_fail: c.fail,
      test_files_changed: t.test_files.some(f => changed.some(x => overlaps(f, x))), suite: { exit_code: su.exit_code, pass: su.pass, fail: su.fail } });
    // green needs: task test exit 0 with >=1 test and 0 failures, its test file changed, and the full suite green on the branch.
    const taskGreen = tr.code === 0 && c.total >= 1 && c.fail === 0 && res.test_files_changed;
    res.status = c.total == null ? 'error' : taskGreen && su.exit_code === 0 ? 'green' : 'red';
    res.log_tail = (res.status === 'green' ? '' : tr.code ? tr.out : !res.test_files_changed ? 'none of test_files was changed' : su.tail)
      .split('\n').slice(-40).join('\n').slice(-4000);
  }
  writeJson(path.join(runDir(run), `test-${id}-r${r}.json`), res);
  emit(run, 'test.result', { task_id: id, data: { round: r, status: res.status, tests_pass: res.tests_pass, tests_fail: res.tests_fail, suite_pass: res.suite.pass, suite_fail: res.suite.fail } });
  return res;
}

const tryJson = (p, schema) => {
  if (!fs.existsSync(p)) return { missing: true };
  try { const v = readJson(p); const errors = validate(loadSchema(schema), v); return errors.length ? { errors } : { v }; } catch (e) { return { errors: [e.message] }; }
};

function fail(s, id, lines, actions) {
  const st = s.tasks[id], r = st.round, run = s.run_id;
  const fb = path.join(runDir(run), `feedback-${id}-r${r}.md`);
  fs.writeFileSync(fb, [`# Feedback for task ${id}, round ${r}`, 'Fix every item below. Change nothing else.', '', ...lines, ''].join('\n'));
  emit(run, 'feedback', { task_id: id, data: { round: r, items: lines.filter(l => l.startsWith('- ')).length } });
  if (r >= MAX_FIX_ROUNDS) { setStatus(s, id, 'escalated', { reason: `still failing after ${r} fix rounds`, feedback: abs(fb) }); emit(run, 'escalate', { task_id: id, data: { reason: `still failing after ${r} fix rounds` } }); return; }
  st.round = r + 1; setStatus(s, id, 'fixing');
  actions.push({ action: 'fix', task: id, round: st.round, brief: art(run, `brief-${id}.md`), feedback: abs(fb) });
}

// ---------- step <run> <w>: advance every unfinished task in the wave one step; print the agent calls to make next.
function step([run, w]) {
  const s = loadState(run); const plan = loadPlan(run); w = +w;
  const actions = [];
  for (const id of plan.waves[w] || []) {
    const st = s.tasks[id];
    if (!['building', 'fixing', 'reviewing'].includes(st.status)) continue;
    const r = st.round, tp = path.join(runDir(run), `test-${id}-r${r}.json`);
    const tr = fs.existsSync(tp) ? readJson(tp) : check(s, plan, id);
    if (tr.scope_violations.length || tr.status !== 'green') {
      const lines = [];
      if (tr.scope_violations.length) lines.push('## Scope', ...tr.scope_violations.map(f => `- You changed ${f}, which this task does not allow. Restore it to its original content.`));
      if (tr.status !== 'green') lines.push('## Tests', `- Tests are ${tr.status}. Task test: ${tr.tests_pass ?? '?'} pass, ${tr.tests_fail ?? '?'} fail. Full suite exit ${tr.suite.exit_code}.`, '```', tr.log_tail, '```');
      fail(s, id, lines, actions); continue;
    }
    const mp = path.join(runDir(run), `monitor-${id}-r${r}.json`), rp = path.join(runDir(run), `review-${id}-r${r}.json`);
    const m = tryJson(mp, 'monitor'), rv = tryJson(rp, 'review');
    if (!m.v || !rv.v) {
      const asks = st.asks[r] = (st.asks[r] || 0) + 1;
      if (asks > MAX_REVIEW_ASKS) { setStatus(s, id, 'escalated', { reason: 'monitor or reviewer gave no valid JSON' }); emit(run, 'escalate', { task_id: id, data: { reason: 'invalid review output' } }); continue; }
      st.status = 'reviewing';
      actions.push({ action: 'review', task: id, round: r, brief: art(run, `brief-${id}.md`), diff: art(run, `diff-${id}-r${r}.patch`),
        test_result: abs(tp), need_monitor: !m.v, need_review: !rv.v, monitor_out: abs(mp), review_out: abs(rp),
        previous_errors: [...(m.errors || []), ...(rv.errors || [])].slice(0, 10) });
      continue;
    }
    const blockers = rv.v.issues.filter(x => x.severity === 'blocker');
    const passM = m.v.verdict === 'pass' && m.v.criteria.every(c => c.status === 'met');
    const passR = rv.v.verdict === 'approve' && !blockers.length;
    if (passM && passR) { setStatus(s, id, 'green'); continue; }
    const lines = [];
    if (!passM) lines.push('## Plan monitor gaps', ...m.v.gaps.map(g => `- ${g.criterion_id}: ${g.instruction}`),
      ...m.v.criteria.filter(c => c.status !== 'met' && !m.v.gaps.some(g => g.criterion_id === c.id)).map(c => `- ${c.id} is ${c.status}: ${c.evidence}`));
    if (!passR) lines.push('## Review blockers', ...(blockers.length ? blockers : [{ file: '', line: null, summary: rv.v.summary, fix: 'see summary' }])
      .map(b => `- ${b.file}${b.line ? ':' + b.line : ''} ${b.summary} Fix: ${b.fix}`));
    fail(s, id, lines, actions);
  }
  saveState(s);
  const pending = (plan.waves[w] || []).filter(id => ['building', 'fixing', 'reviewing'].includes(s.tasks[id].status));
  out({ ok: true, wave: w, actions, pending, statuses: Object.fromEntries((plan.waves[w] || []).map(id => [id, s.tasks[id].status])) });
}

// ---------- integrate <run> <w>: merge green branches one at a time; full suite after each; revert on red.
function integrate([run, w]) {
  const s = loadState(run); const plan = loadPlan(run); w = +w;
  const results = [];
  for (const id of plan.waves[w] || []) {
    const st = s.tasks[id];
    if (st.status !== 'green') { results.push({ task: id, status: st.status }); continue; }
    const m = git(['merge', '--no-ff', '-q', '-m', `factory: merge ${id} (${run})`, st.branch]);
    if (m.code) {
      git(['merge', '--abort']);
      setStatus(s, id, 'merge_conflict'); emit(run, 'merge.conflict', { task_id: id, data: { err: m.err.slice(0, 500) } });
      emit(run, 'escalate', { task_id: id, data: { reason: 'merge conflict' } });
      results.push({ task: id, status: 'merge_conflict' }); continue;
    }
    const sha = git(['rev-parse', 'HEAD']).out;
    const su = suite(plan.suite_command, ROOT);
    if (su.exit_code !== 0) {
      git(['revert', '-m', '1', '--no-edit', 'HEAD']);
      setStatus(s, id, 'reverted'); emit(run, 'merge.revert', { task_id: id, data: { merge_sha: sha, suite_pass: su.pass, suite_fail: su.fail } });
      emit(run, 'escalate', { task_id: id, data: { reason: 'full suite red after merge' } });
      results.push({ task: id, status: 'reverted', log_tail: su.tail.slice(-1500) }); continue;
    }
    setStatus(s, id, 'merged'); emit(run, 'merge.ok', { task_id: id, data: { merge_sha: sha, suite_pass: su.pass, suite_fail: su.fail } });
    git(['worktree', 'remove', '--force', st.worktree]);
    results.push({ task: id, status: 'merged' });
  }
  saveState(s);
  emit(run, 'wave.end', { data: { wave: w, merged_count: results.filter(x => x.status === 'merged').length } });
  out({ ok: true, wave: w, results, next_wave: w + 1 < plan.waves.length ? w + 1 : null });
}

// ---------- report <run> [--mode single]: report.json + report.md from state, events and run artifacts.
function report([run, ...args]) {
  const s = loadState(run); const dir = runDir(run);
  const plan = fs.existsSync(path.join(dir, 'plan.json')) ? loadPlan(run) : { tasks: [], waves: [] };
  const { events, bad } = readEvents(run);
  const agentTask = {};
  for (const e of events) if (e.agent_id && e.task_id) agentTask[e.agent_id] ??= e.task_id;
  for (const e of events) if (e.event === 'agent.spawn' && e.data.spawned_agent_id && e.task_id) agentTask[e.data.spawned_agent_id] = e.task_id;
  const zero = () => ({ in: 0, out: 0, cache_read: 0, cache_create: 0 });
  const add = (a, b) => { for (const k in a) a[k] += b?.[k] || 0; return a; };
  const tokTask = {}, agents = {};
  for (const e of events) if (e.event === 'agent.stop') {
    const tid = agentTask[e.agent_id] || '_run';
    add(tokTask[tid] ??= zero(), e.data.tokens);
    (agents[tid] ??= []).push(e.agent_type);
  }
  const files = fs.readdirSync(dir);
  const issues = id => {
    const c = { blocker: 0, suggestion: 0, nit: 0 };
    for (const f of files.filter(f => f.startsWith(`review-${id}-r`) && f.endsWith('.json'))) {
      try { for (const i of readJson(path.join(dir, f)).issues) c[i.severity] = (c[i.severity] || 0) + 1; } catch { /* invalid file already logged */ }
    }
    return c;
  };
  const lastTest = (id, r) => { const p = path.join(dir, `test-${id}-r${r}.json`); return fs.existsSync(p) ? readJson(p) : null; };
  const tasks = plan.tasks.map(t => {
    const st = s.tasks[t.id] || { status: 'planned', round: 0, wave: null }; const lt = lastTest(t.id, st.round);
    return { id: t.id, wave: st.wave, status: st.status, rounds: st.round, review_issues: issues(t.id),
      tests: { pass: lt?.tests_pass ?? null, fail: lt?.tests_fail ?? null }, tokens: tokTask[t.id] || zero(), agents: agents[t.id] || [] };
  });
  const finalSuite = s.final_suite || { exit_code: null, pass: null, fail: null };
  const escalations = events.filter(e => e.event === 'escalate').map(e => ({ task_id: e.task_id, reason: e.data.reason }));
  const open = tasks.filter(t => t.status !== 'merged');
  const verdict = finalSuite.exit_code !== 0 ? 'FAILED' : escalations.length || open.some(t => ['escalated', 'reverted', 'merge_conflict'].includes(t.status)) ? 'ESCALATED'
    : tasks.length && !open.length ? 'READY' : 'NEEDS WORK';
  const startEv = events.find(e => e.event === 'run.start');
  const endTs = s.finished || new Date().toISOString();
  const cr = path.join(dir, 'claude-result.json');
  const claude = fs.existsSync(cr) ? readJson(cr) : null;
  const tokens = tasks.reduce((a, t) => add(a, t.tokens), add(zero(), tokTask._run));
  if (claude?.modelUsage) { const mu = Object.values(claude.modelUsage); Object.assign(tokens, { in: 0, out: 0, cache_read: 0, cache_create: 0 }); for (const u of mu) add(tokens, { in: u.inputTokens, out: u.outputTokens, cache_read: u.cacheReadInputTokens, cache_create: u.cacheCreationInputTokens }); }
  const rep = {
    run_id: run, spec: s.spec, mode: args.includes('--mode') ? args[args.indexOf('--mode') + 1] : 'factory', verdict,
    base_commit: s.base_commit, head_commit: git(['rev-parse', 'HEAD']).out, waves: plan.waves, tasks, final_suite: finalSuite,
    totals: { wall_ms: startEv ? Date.parse(endTs) - Date.parse(startEv.ts) : null, tokens, cost_usd: claude?.total_cost_usd ?? null,
      fix_rounds: tasks.reduce((a, t) => a + t.rounds, 0),
      review_issues: tasks.reduce((a, t) => add(a, t.review_issues), { blocker: 0, suggestion: 0, nit: 0 }),
      agents: Object.values(agents).flat().length },
    escalations, untagged_tool_events: events.filter(e => e.event === 'tool.call' && e.agent_id && !agentTask[e.agent_id] && !e.task_id).length, bad_lines: bad,
  };
  const errs = validate(loadSchema('report'), rep);
  if (errs.length) rep.schema_errors = errs;
  writeJson(path.join(dir, 'report.json'), rep);
  const k = n => n == null ? '-' : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
  fs.writeFileSync(path.join(dir, 'report.md'), [
    `# Run ${run}`, '', `- Spec: \`${s.spec}\``, `- Verdict: **${verdict}**`, `- Base ${s.base_commit.slice(0, 8)} -> head ${rep.head_commit.slice(0, 8)}`,
    `- Waves: ${JSON.stringify(plan.waves)}`, `- Final suite: exit ${finalSuite.exit_code}, ${finalSuite.pass} pass, ${finalSuite.fail} fail`,
    `- Wall: ${rep.totals.wall_ms != null ? (rep.totals.wall_ms / 1000).toFixed(0) + ' s' : '-'}; cost: ${rep.totals.cost_usd != null ? '$' + rep.totals.cost_usd.toFixed(2) : 'n/a (no claude-result.json)'}`,
    `- Tokens: in ${k(tokens.in)}, out ${k(tokens.out)}, cache read ${k(tokens.cache_read)}, cache write ${k(tokens.cache_create)}`,
    `- Fix rounds: ${rep.totals.fix_rounds}; review issues: ${JSON.stringify(rep.totals.review_issues)}`, '',
    '| Task | Wave | Status | Fix rounds | Tests (pass/fail) | Blockers | Agents | Tokens out |', '|---|---|---|---|---|---|---|---|',
    ...tasks.map(t => `| ${t.id} | ${t.wave} | ${t.status} | ${t.rounds} | ${t.tests.pass ?? '-'}/${t.tests.fail ?? '-'} | ${t.review_issues.blocker} | ${t.agents.length} | ${k(t.tokens.out)} |`),
    '', escalations.length ? '## Escalations\n' + escalations.map(e => `- ${e.task_id}: ${e.reason}`).join('\n') : '', '',
  ].join('\n'));
  return rep;
}

// ---------- finish <run>: final suite on main, report, release the lock.
function finish([run]) {
  const s = loadState(run); const plan = fs.existsSync(path.join(runDir(run), 'plan.json')) ? loadPlan(run) : { suite_command: 'node --test' };
  const su = suite(plan.suite_command || 'node --test', ROOT);
  s.final_suite = { exit_code: su.exit_code, pass: su.pass, fail: su.fail };
  s.finished = new Date().toISOString();
  saveState(s);
  const rep = report([run]);
  emit(run, 'run.end', { data: { verdict: rep.verdict, totals: rep.totals } });
  fs.rmSync(path.join(ROOT, 'runs', 'LOCK'), { force: true });
  out({ ok: true, verdict: rep.verdict, report: art(run, 'report.md'), escalations: rep.escalations, headless: s.headless });
}

const [cmd, ...rest] = process.argv.slice(2);
const cmds = { start, waves, wave, step, integrate, finish, report: a => out(report(a)) };
if (!cmds[cmd]) die(`usage: fx.mjs <${Object.keys(cmds).join('|')}> ...`);
cmds[cmd](rest);
