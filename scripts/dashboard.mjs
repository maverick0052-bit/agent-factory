#!/usr/bin/env node
// Builds one static dashboard.html from run events: node scripts/dashboard.mjs [--out dashboard.html] [run dirs...]
// Default input: every factory run listed in results/benchmark.json (evidence in results/runs/<id>/).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, readJson } from './factory/lib.mjs';

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const args = isMain ? process.argv.slice(2) : [];
const oi = args.indexOf('--out');
const out = path.resolve(oi >= 0 ? args[oi + 1] : path.join(ROOT, 'dashboard.html'));
const dirsArg = args.filter((a, i) => a !== '--out' && i !== oi + 1);
const bench = fs.existsSync(path.join(ROOT, 'results', 'benchmark.json')) ? readJson(path.join(ROOT, 'results', 'benchmark.json')) : [];
const dirs = dirsArg.length ? dirsArg.map(d => path.resolve(d))
  : bench.filter(r => r.mode === 'factory' && !r.error).map(r => path.join(ROOT, 'results', 'runs', r.run_id));

const ms = ts => Date.parse(ts);
export function run(dir) {
  const ev = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
  const t0 = ms(ev.find(e => e.event === 'run.start')?.ts ?? ev[0].ts);
  const rel = ts => (ms(ts) - t0) / 1000;
  const spawn = {};
  for (const e of ev) if (e.event === 'agent.spawn' && e.data.spawned_agent_id) spawn[e.data.spawned_agent_id] = { task: e.task_id, desc: e.data.description };
  const agents = {};
  for (const e of ev) {
    if (e.event === 'agent.start') agents[e.agent_id] = { type: e.agent_type, s: rel(e.ts), e: null, tokens: null, ...spawn[e.agent_id] };
    if (e.event === 'agent.stop' && agents[e.agent_id]) Object.assign(agents[e.agent_id], { e: rel(e.ts), tokens: e.data.tokens });
    if (e.agent_id && e.task_id && agents[e.agent_id] && !agents[e.agent_id].task) agents[e.agent_id].task = e.task_id;
  }
  const rep = fs.existsSync(path.join(dir, 'report.json')) ? readJson(path.join(dir, 'report.json')) : null;
  const id = path.basename(dir);
  const pick = (name, f) => ev.filter(e => e.event === name).map(e => ({ t: rel(e.ts), task: e.task_id, ...f(e.data) }));
  return {
    id, spec: rep?.spec, verdict: rep?.verdict, waves: rep?.waves || [], totals: rep?.totals, tasks: rep?.tasks || [],
    end: rel(ev.findLast(e => e.event === 'run.end')?.ts ?? ev.at(-1).ts),
    agents: Object.values(agents).filter(a => a.e != null),
    tests: pick('test.result', d => ({ round: d.round, status: d.status, pass: d.tests_pass, fail: d.tests_fail })),
    verdicts: [...pick('review.verdict', d => ({ kind: 'review', round: d.round, ok: d.verdict === 'approve', label: d.verdict, n: d.issues })),
      ...pick('monitor.verdict', d => ({ kind: 'monitor', round: d.round, ok: d.verdict === 'pass', label: d.verdict, n: d.unmet }))],
    merges: pick('merge.ok', d => ({ ok: true })).concat(pick('merge.revert', () => ({ ok: false })), pick('merge.conflict', () => ({ ok: false }))),
    planInvalid: pick('plan.invalid', d => ({ errors: d.errors })),
    events: ev.map(e => ({ t: rel(e.ts), event: e.event, who: e.agent_type || 'orchestrator', task: e.task_id, detail: JSON.stringify(e.data).slice(0, 140) })),
    bench: bench.find(r => r.run_id === id) || null,
    single: bench.find(r => r.mode === 'single' && r.spec === bench.find(x => x.run_id === id)?.spec) || null,
  };
}

if (isMain) {
const data = { generated: new Date().toISOString(), runs: dirs.filter(d => fs.existsSync(path.join(d, 'events.jsonl'))).map(run), bench };
const tpl = fs.readFileSync(path.join(ROOT, 'scripts', 'dashboard.template.html'), 'utf8');
fs.writeFileSync(out, tpl.replace('/*DATA*/null', JSON.stringify(data).replace(/</g, '\\u003c')));
console.log(`wrote ${out} (${data.runs.length} runs)`);
}
