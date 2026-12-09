// Shared helpers for the factory scripts and the hook. No dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Repo root = two levels above this file, so it also works inside benchmark workspaces.
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const runDir = id => path.join(ROOT, 'runs', id);
export const rel = p => path.relative(ROOT, p).replace(/\\/g, '/');
export const norm = p => String(p).replace(/\\/g, '/');

export function currentRun() {
  try { return fs.readFileSync(path.join(ROOT, 'runs', 'CURRENT'), 'utf8').trim() || null; } catch { return null; }
}
export const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
export const writeJson = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');
export const loadSchema = name => readJson(path.join(ROOT, 'schemas', `${name}.schema.json`));

// One JSON line per event, capped at 4 KB so concurrent appends stay atomic in practice.
export function emit(run, event, fields = {}) {
  if (!run || !fs.existsSync(runDir(run))) return;
  const line = { ts: new Date().toISOString(), run_id: run, event, agent_id: null, agent_type: null, task_id: null, tool: null, data: {}, ...fields };
  let s = JSON.stringify(line);
  if (s.length > 4096) { line.data = { truncated: true }; s = JSON.stringify(line); }
  fs.appendFileSync(path.join(runDir(run), 'events.jsonl'), s + '\n');
}

export function readEvents(run) {
  const f = path.join(runDir(run), 'events.jsonl');
  const out = []; let bad = 0;
  if (!fs.existsSync(f)) return { events: out, bad };
  for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!l.trim()) continue;
    try { out.push(JSON.parse(l)); } catch { bad++; }
  }
  return { events: out, bad };
}

// Minimal JSON-schema subset: type, required, properties, items, enum, pattern, minLength, maxLength, minItems, minimum.
export function validate(schema, v, at = '$') {
  const errs = [];
  const types = [].concat(schema.type || []);
  const typeOf = x => x === null ? 'null' : Array.isArray(x) ? 'array' : Number.isInteger(x) ? 'integer' : typeof x;
  if (types.length && !types.some(t => t === typeOf(v) || (t === 'number' && typeof v === 'number'))) {
    return [`${at}: expected ${types.join('|')}, got ${typeOf(v)}`];
  }
  if (schema.enum && !schema.enum.includes(v)) errs.push(`${at}: must be one of ${schema.enum.join(', ')}`);
  if (typeof v === 'string') {
    if (schema.minLength != null && v.length < schema.minLength) errs.push(`${at}: shorter than ${schema.minLength} chars`);
    if (schema.maxLength != null && v.length > schema.maxLength) errs.push(`${at}: longer than ${schema.maxLength} chars`);
    if (schema.pattern && !new RegExp(schema.pattern).test(v)) errs.push(`${at}: does not match ${schema.pattern}`);
  }
  if (typeof v === 'number' && schema.minimum != null && v < schema.minimum) errs.push(`${at}: below ${schema.minimum}`);
  if (Array.isArray(v)) {
    if (schema.minItems != null && v.length < schema.minItems) errs.push(`${at}: needs at least ${schema.minItems} items`);
    if (schema.items) v.forEach((x, i) => errs.push(...validate(schema.items, x, `${at}[${i}]`)));
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of schema.required || []) if (!(k in v)) errs.push(`${at}.${k}: required`);
    for (const [k, s] of Object.entries(schema.properties || {})) if (k in v) errs.push(...validate(s, v[k], `${at}.${k}`));
  }
  return errs;
}

// "dir/" entries match everything under that dir.
export const overlaps = (a, b) => a === b || (a.endsWith('/') && b.startsWith(a)) || (b.endsWith('/') && a.startsWith(b));

// Earliest wave after all dependencies, bumped further while it shares a written file with a task already in that wave.
export function computeWaves(tasks) {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const waveOf = new Map(); const waves = []; const visiting = new Set();
  const files = t => [...t.files_write, ...t.test_files];
  const clash = (a, b) => files(a).some(x => files(b).some(y => overlaps(x, y)));
  const place = t => {
    if (waveOf.has(t.id)) return waveOf.get(t.id);
    if (visiting.has(t.id)) throw new Error(`dependency cycle at ${t.id}`);
    visiting.add(t.id);
    let w = 0;
    for (const d of t.depends_on) {
      const dt = byId.get(d);
      if (!dt) throw new Error(`${t.id} depends on unknown task ${d}`);
      w = Math.max(w, place(dt) + 1);
    }
    while ((waves[w] || []).some(o => clash(o, t))) w++;
    (waves[w] ??= []).push(t); waveOf.set(t.id, w); visiting.delete(t.id);
    return w;
  };
  tasks.forEach(place);
  return waves.map(ws => ws.map(t => t.id));
}

export const VAGUE = /\b(appropriate|appropriately|as needed|etc|properly|where needed|and so on|clean up|if necessary|as required|and more)\b/i;

// Schema errors plus the checks a schema cannot express. Empty array = plan is usable.
export function lintPlan(plan, schema) {
  const errs = validate(schema, plan);
  if (errs.length) return errs;
  const ids = plan.tasks.map(t => t.id);
  ids.forEach((id, i) => { if (ids.indexOf(id) !== i) errs.push(`duplicate task id ${id}`); });
  for (const t of plan.tasks) {
    for (const p of [...t.files_write, ...t.files_read, ...t.test_files, ...t.forbidden]) {
      if (/^([a-zA-Z]:|\/)/.test(p) || p.split('/').includes('..') || p.includes('\\')) errs.push(`${t.id}: path must be repo-relative with forward slashes: ${p}`);
    }
    for (const [where, text] of [['instructions', t.instructions], ...t.acceptance.map(a => [`acceptance ${a.id}`, a.text])]) {
      const m = VAGUE.exec(text);
      if (m) errs.push(`${t.id}: vague wording "${m[0]}" in ${where}; say exactly what to do`);
    }
    if (!t.test_files.some(f => t.test_command.includes(f))) errs.push(`${t.id}: test_command must name one of its test_files`);
    for (const f of t.test_files) if (t.forbidden.some(x => overlaps(x, f))) errs.push(`${t.id}: test file ${f} is forbidden`);
  }
  try { computeWaves(plan.tasks); } catch (e) { errs.push(e.message); }
  return errs;
}

// Per-agent tokens from a transcript JSONL; a message can appear on several lines, so keep the last usage per message id.
export function transcriptTokens(file) {
  const t = { in: 0, out: 0, cache_read: 0, cache_create: 0 };
  let txt; try { txt = fs.readFileSync(file, 'utf8'); } catch { return t; }
  const seen = new Map();
  for (const l of txt.split('\n')) {
    if (!l) continue;
    let o; try { o = JSON.parse(l); } catch { continue; }
    const u = o?.message?.usage;
    if (u) seen.set(o.message.id || o.uuid, u);
  }
  for (const u of seen.values()) {
    t.in += u.input_tokens || 0; t.out += u.output_tokens || 0;
    t.cache_read += u.cache_read_input_tokens || 0; t.cache_create += u.cache_creation_input_tokens || 0;
  }
  return t;
}

// Task id from a worktree path or a run artifact name in any text.
export function taskFromText(s) {
  s = norm(s || '');
  const m = /\.worktrees\/[^/]+\/([a-z][a-z0-9-]{2,39})/.exec(s)
    || /\b(?:brief|diff|test|check|review|monitor|feedback)-([a-z][a-z0-9-]{2,39}?)(?:-r\d+)?\.(?:md|json|patch)/.exec(s);
  return m ? m[1] : null;
}

// Counts from node --test output (TAP "# pass 3" or spec reporter "ℹ pass 3").
export function testCounts(out) {
  const g = k => { const m = new RegExp(`^\\s*(?:#|ℹ)\\s*${k}\\s+(\\d+)\\s*$`, 'm').exec(out); return m ? +m[1] : null; };
  return { total: g('tests'), pass: g('pass'), fail: g('fail') };
}

export function sh(cmd, cwd, timeout = 180000) {
  const t0 = Date.now();
  const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', timeout, env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
  return { code: r.status ?? 1, out: (r.stdout || '') + (r.stderr || ''), ms: Date.now() - t0 };
}

const GIT_ID = ['-c', 'user.name=factory', '-c', 'user.email=factory@local'];
export function git(args, cwd = ROOT) {
  const r = spawnSync('git', [...GIT_ID, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status ?? 1, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
