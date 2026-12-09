import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from '../../scripts/dashboard.mjs';

const ev = (sec, event, extra = {}) => JSON.stringify({ ts: new Date(Date.UTC(2026, 0, 1, 0, 0, sec)).toISOString(), run_id: 'r', event,
  agent_id: null, agent_type: null, task_id: null, tool: null, data: {}, ...extra });

test('run() pairs agent start/stop, links agents to tasks, collects markers', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-'));
  fs.writeFileSync(path.join(dir, 'events.jsonl'), [
    ev(0, 'run.start'),
    ev(1, 'agent.start', { agent_id: 'a1', agent_type: 'factory-builder' }),
    ev(1, 'agent.spawn', { task_id: 'tsk', data: { spawned_agent_id: 'a1', description: 'fix tsk r1' } }),
    ev(9, 'agent.stop', { agent_id: 'a1', agent_type: 'factory-builder', data: { tokens: { in: 1, out: 2, cache_read: 3, cache_create: 4 } } }),
    ev(10, 'test.result', { task_id: 'tsk', data: { round: 1, status: 'green', tests_pass: 3, tests_fail: 0 } }),
    ev(12, 'review.verdict', { task_id: 'tsk', data: { round: 1, verdict: 'approve', issues: 0 } }),
    ev(13, 'merge.ok', { task_id: 'tsk', data: {} }),
    'not json',
    ev(14, 'run.end'),
  ].join('\n') + '\n');
  const r = run(dir);
  assert.equal(r.agents.length, 1);
  assert.deepEqual({ task: r.agents[0].task, s: r.agents[0].s, e: r.agents[0].e, desc: r.agents[0].desc }, { task: 'tsk', s: 1, e: 9, desc: 'fix tsk r1' });
  assert.equal(r.tests[0].status, 'green');
  assert.equal(r.verdicts[0].ok, true);
  assert.equal(r.merges.length, 1);
  assert.equal(r.end, 14);
});

test('run() on the committed S2 benchmark run: 11 agents, all attributed', () => {
  const r = run(path.resolve('results/runs/20261209-103231-s2-factory-1'));
  assert.equal(r.agents.length, 11);
  assert.equal(r.agents.filter(a => a.type !== 'factory-planner' && !a.task).length, 0);
  assert.deepEqual(r.waves, [['list-links', 'delete-link', 'update-link']]);
  assert.equal(r.planInvalid.length, 1);
});
