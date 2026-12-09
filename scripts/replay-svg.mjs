#!/usr/bin/env node
// Animated SVG replay of one real run, built from its events.jsonl (not a screen recording).
// Usage: node scripts/replay-svg.mjs results/runs/<run-id> [--speed 10] [--out docs/replay.svg]
import fs from 'node:fs';
import path from 'node:path';
import { run } from './dashboard.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = path.resolve(args[0] || ''); if (!fs.existsSync(path.join(dir, 'events.jsonl'))) { console.error('usage: replay-svg.mjs <run dir>'); process.exit(1); }
const speed = +opt('--speed', 10);
const out = path.resolve(opt('--out', 'docs/replay.svg'));
const r = run(dir);

const C = { 'factory-planner': '#f2a600', 'factory-builder': '#257de0', 'factory-monitor': '#00b894', 'factory-reviewer': '#f47230' };
const INK = { 'factory-planner': '#0b0b0b' };
const tasks = r.waves.flat();
const rows = [['plan', 'Planning', '']];
for (const t of tasks) rows.push([`${t}|factory-builder`, t, 'build'], [`${t}|factory-monitor`, '', 'monitor'], [`${t}|factory-reviewer`, '', 'review']);
const singleS = r.single?.wall_ms ? r.single.wall_ms / 1000 : null;
if (singleS) rows.push(['single', 'Single agent, same spec', '']);
const W = 960, L = 200, R = 80, RH = 20, PAD = 6, TOP = 84;
const H = TOP + rows.length * (RH + PAD) + 34;
const span = Math.max(r.end, singleS || 0) * 1.02;
const x = t => L + (t / span) * (W - L - R);
const rowY = Object.fromEntries(rows.map(([k], i) => [k, TOP + i * (RH + PAD)]));
const D = r.end / speed + 3; // animation cycle (s): the run at `speed`x, then a 3 s hold
const kt = t => Math.min(1, Math.max(0, t / speed / D)).toFixed(4);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const grow = (s, e, w) => `<animate attributeName="width" dur="${D}s" repeatCount="indefinite" calcMode="linear" values="0;0;${w};${w}" keyTimes="0;${kt(s)};${kt(e)};1"/>`;
const appear = t => `<animate attributeName="opacity" dur="${D}s" repeatCount="indefinite" calcMode="discrete" values="0;1" keyTimes="0;${kt(t)}"/>`;

const parts = [];
parts.push(`<rect width="${W}" height="${H}" rx="10" fill="#ffffff" stroke="rgba(11,11,11,0.10)"/>`);
parts.push(`<text x="20" y="28" class="h">/factory ${esc(r.spec)}: replay of a real run at ${speed}x speed</text>`);
parts.push(`<text x="20" y="46" class="s">${esc(r.id)} · ${r.agents.length} subagents · verdict ${esc(r.verdict)} · generated from events.jsonl by scripts/replay-svg.mjs</text>`);
const step = [5, 10, 15, 20, 30, 60].find(s => span / s <= 8) || 120;
for (let t = 0; t <= span; t += step) parts.push(`<line x1="${x(t)}" x2="${x(t)}" y1="${TOP - 6}" y2="${H - 30}" stroke="#e7e7e7"/><text x="${x(t)}" y="${TOP - 10}" text-anchor="middle" class="s">${t} s</text>`);
rows.forEach(([k, label, sub], i) => {
  const y = rowY[k] + RH / 2 + 4;
  if (label) parts.push(`<text x="12" y="${y}" class="lane">${esc(label)}</text>`);
  if (sub) parts.push(`<text x="${L - 8}" y="${y}" text-anchor="end" class="s">${sub}</text>`);
  if (sub === 'build' && i > 1) parts.push(`<line x1="8" x2="${W - 8}" y1="${rowY[k] - PAD / 2}" y2="${rowY[k] - PAD / 2}" stroke="#c2c2c2"/>`);
});
const bar = (k, s, e, color, label, ink = '#fff') => {
  const y = rowY[k]; if (y == null) return;
  const w = Math.max(3, x(e) - x(s));
  parts.push(`<rect x="${x(s)}" y="${y}" width="0" height="${RH}" rx="4" fill="${color}">${grow(s, e, w)}</rect>`);
  if (w > label.length * 6 + 10) parts.push(`<text x="${x(s) + 6}" y="${y + RH / 2 + 4}" class="b" style="fill:${ink}" opacity="0">${esc(label)}${appear(s + (e - s) * 0.3)}</text>`);
};
for (const a of r.agents) {
  const k = a.type === 'factory-planner' ? 'plan' : `${a.task}|${a.type}`;
  const round = /r(\d+)$/.exec(a.desc || '')?.[1];
  const label = a.type === 'factory-builder' ? (round ? `fix r${round}` : 'build') : a.type.replace('factory-', '');
  bar(k, a.s, a.e, C[a.type] || '#999', label, INK[a.type]);
}
if (singleS) bar('single', 0, singleS, '#9a9a9a', `single agent · ${Math.round(singleS)} s`);
const mark = (k, t, color, glyph) => {
  const y = rowY[k]; if (y == null) return;
  const cx = Math.min(x(t), W - R + 30), cy = y + RH / 2;
  parts.push(`<g opacity="0"><circle cx="${cx}" cy="${cy}" r="8" fill="${color}" stroke="#fff" stroke-width="2"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" class="b" style="fill:#fff;font-weight:700">${glyph}</text>${appear(t)}</g>`);
};
for (const p of r.planInvalid) mark('plan', p.t, '#dc3c3d', '✗');
for (const t of r.tests) mark(`${t.task}|factory-builder`, t.t, t.status === 'green' ? '#0aac23' : '#dc3c3d', t.status === 'green' ? '✓' : '✗');
for (const v of r.verdicts) mark(`${v.task}|factory-${v.kind === 'review' ? 'reviewer' : 'monitor'}`, v.t, v.ok ? '#0aac23' : '#f18a59', v.ok ? '✓' : '!');
for (const m of r.merges) { const y = rowY[`${m.task}|factory-builder`]; if (y != null) parts.push(`<text x="${Math.min(x(m.t) + 4, W - 70)}" y="${y + RH / 2 + 4}" class="m" opacity="0">${m.ok ? '⇢ merged' : '✗ reverted'}${appear(m.t)}</text>`); }
// Playhead and clock.
parts.push(`<line y1="${TOP - 4}" y2="${H - 30}" stroke="#191919" stroke-width="1.5" stroke-dasharray="3 3"><animate attributeName="x1" dur="${D}s" repeatCount="indefinite" values="${x(0)};${x(r.end)};${x(r.end)}" keyTimes="0;${kt(r.end)};1"/><animate attributeName="x2" dur="${D}s" repeatCount="indefinite" values="${x(0)};${x(r.end)};${x(r.end)}" keyTimes="0;${kt(r.end)};1"/></line>`);
const legend = [['Planner', C['factory-planner']], ['Builder', C['factory-builder']], ['Plan monitor', C['factory-monitor']], ['Reviewer', C['factory-reviewer']], ['Single agent', '#9a9a9a']];
legend.forEach(([n, c], i) => parts.push(`<rect x="${20 + i * 130}" y="${H - 20}" width="10" height="10" rx="3" fill="${c}"/><text x="${36 + i * 130}" y="${H - 11}" class="s">${n}</text>`));
parts.push(`<text x="${W - 20}" y="${H - 11}" text-anchor="end" class="s">✓ tests / verdict ok · ! gap found · ✗ rejected</text>`);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Animated replay of factory run ${esc(r.id)}">
<style>text{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;fill:#666}.h{font-size:15px;font-weight:600;fill:#191919}.s{font-size:11px}.lane{font-size:12px;fill:#191919}.b{font-size:10.5px}.m{font-size:11px;font-weight:600;fill:#006c10}</style>
${parts.join('\n')}
</svg>
`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, svg);
console.log(`wrote ${out} (${(svg.length / 1024).toFixed(1)} KB, cycle ${D.toFixed(1)} s)`);
