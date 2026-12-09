import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { computeWaves, lintPlan, validate, loadSchema, taskFromText, testCounts, overlaps, transcriptTokens } from '../../scripts/factory/lib.mjs';

const task = (id, files, deps = [], extra = {}) => ({
  id, title: `task ${id}`, depends_on: deps, files_write: files, files_read: [], test_files: [`test/${id}.test.mjs`], forbidden: [],
  instructions: 'x'.repeat(300), acceptance: [{ id: 'AC1', text: 'GET /x returns 404', how: 'test' }],
  edge_cases: [{ input: 'empty', expected: '400' }], test_command: `node --test test/${id}.test.mjs`, ...extra,
});
const plan = tasks => ({ run_id: 'r', spec: 's.md', suite_command: 'node --test', tasks });

test('disjoint tasks share one wave', () => {
  assert.deepEqual(computeWaves([task('aaa', ['a.mjs']), task('bbb', ['b.mjs']), task('ccc', ['c.mjs'])]), [['aaa', 'bbb', 'ccc']]);
});

test('file overlap pushes a task to a later wave, dependencies too', () => {
  assert.deepEqual(computeWaves([task('aaa', ['src/x.mjs']), task('bbb', ['src/']), task('ccc', ['c.mjs'], ['aaa'])]), [['aaa'], ['bbb', 'ccc']]);
});

test('cycle and unknown dependency are rejected by lint', () => {
  const errs = lintPlan(plan([task('aaa', ['a'], ['bbb']), task('bbb', ['b'], ['aaa'])]), loadSchema('plan'));
  assert.ok(errs.some(e => e.includes('cycle')), errs.join('\n'));
  assert.ok(lintPlan(plan([task('aaa', ['a'], ['zzz'])]), loadSchema('plan')).some(e => e.includes('unknown')));
});

test('lint rejects vague words, bad paths, duplicate ids, test command without test file', () => {
  const errs = lintPlan(plan([
    task('aaa', ['../x.mjs'], [], { instructions: 'Handle errors as needed. ' + 'y'.repeat(300) }),
    task('aaa', ['C:/abs.mjs'], [], { test_command: 'node --test' }),
  ]), loadSchema('plan'));
  for (const want of ['vague', 'repo-relative', 'duplicate', 'test_command']) assert.ok(errs.some(e => e.includes(want)), `${want}: ${errs.join('\n')}`);
});

test('a good plan passes lint', () => {
  assert.deepEqual(lintPlan(plan([task('aaa', ['a.mjs']), task('bbb', ['b.mjs'], ['aaa'])]), loadSchema('plan')), []);
});

test('validator: required, enum, types, pattern', () => {
  const s = loadSchema('review');
  assert.deepEqual(validate(s, { task_id: 't', round: 0, verdict: 'approve', issues: [], summary: 'ok' }), []);
  const errs = validate(s, { task_id: 't', round: -1, verdict: 'maybe', issues: [{ id: 'R1', severity: 'blocker', file: 'a', line: 'x', summary: 's', why: 'w' }] });
  assert.ok(errs.some(e => e.includes('summary: required')));
  assert.ok(errs.some(e => e.includes('one of')));
  assert.ok(errs.some(e => e.includes('below 0')));
  assert.ok(errs.some(e => e.includes('line: expected')));
  assert.ok(errs.some(e => e.includes('fix: required')));
});

test('task attribution from paths and artifact names', () => {
  assert.equal(taskFromText('C:\\atticus\\agent-factory\\.worktrees\\20261209-s1\\fix-redirect\\demo-app\\src\\a.mjs'), 'fix-redirect');
  assert.equal(taskFromText('Brief: C:/x/runs/r1/brief-add-stats.md. Diff: ...'), 'add-stats');
  assert.equal(taskFromText('write to C:/x/runs/r1/review-add-stats-r2.json'), 'add-stats');
  assert.equal(taskFromText('node --test'), null);
});

test('test counts from TAP and spec reporters', () => {
  assert.deepEqual(testCounts('ok 1\n# tests 4\n# pass 3\n# fail 1\n'), { total: 4, pass: 3, fail: 1 });
  assert.deepEqual(testCounts('✔ a\nℹ tests 2\nℹ pass 2\nℹ fail 0\n'), { total: 2, pass: 2, fail: 0 });
  assert.equal(testCounts('nothing').total, null);
});

test('overlap treats dir/ as prefix', () => {
  assert.ok(overlaps('src/', 'src/a.mjs') && overlaps('a', 'a') && !overlaps('src/a.mjs', 'src/ab.mjs'));
});

test('transcript tokens keep the last usage per message id', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-')), 't.jsonl');
  fs.writeFileSync(f, [
    { message: { id: 'm1', usage: { input_tokens: 1, output_tokens: 5 } } },
    { message: { id: 'm1', usage: { input_tokens: 1, output_tokens: 9, cache_read_input_tokens: 100 } } },
    { message: { id: 'm2', usage: { input_tokens: 2, output_tokens: 1, cache_creation_input_tokens: 7 } } },
  ].map(x => JSON.stringify(x)).join('\n') + '\nnot json\n');
  assert.deepEqual(transcriptTokens(f), { in: 3, out: 10, cache_read: 100, cache_create: 7 });
});
