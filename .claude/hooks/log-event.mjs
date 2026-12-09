// Hook entry for SubagentStart, SubagentStop and PostToolUse. Appends to runs/<CURRENT>/events.jsonl.
// Always exits 0: a logging failure must never block an agent.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, currentRun, runDir, emit, norm, transcriptTokens, taskFromText, validate, loadSchema, readJson } from '../../scripts/factory/lib.mjs';

const ev = process.argv[2];
let raw = '';
for await (const c of process.stdin) raw += c;
try {
  const run = currentRun();
  if (run && fs.existsSync(runDir(run))) {
    const i = JSON.parse(raw || '{}');
    const who = { agent_id: i.agent_id ?? null, agent_type: i.agent_type ?? null };
    if (ev === 'SubagentStart') emit(run, 'agent.start', who);
    else if (ev === 'SubagentStop') {
      emit(run, 'agent.stop', { ...who, data: { tokens: transcriptTokens(i.agent_transcript_path), last_message: String(i.last_assistant_message || '').slice(0, 300) } });
    } else if (ev === 'PostToolUse') {
      const ti = i.tool_input || {};
      const target = norm(ti.file_path || ti.command || ti.pattern || ti.description || ti.to || '').slice(0, 160);
      const task_id = taskFromText(JSON.stringify(ti).slice(0, 4000));
      emit(run, 'tool.call', { ...who, task_id, tool: i.tool_name, data: { target, ms: i.duration_ms ?? null } });
      if (i.tool_name === 'Agent') {
        // Link the spawned agent to its task so its start/stop events can be attributed.
        const m = /agentId:?\s*\\?"?([a-z0-9]{8,})/i.exec(JSON.stringify(i.tool_response || ''));
        emit(run, 'agent.spawn', { task_id, data: { spawned_agent_id: m ? m[1] : null, subagent_type: ti.subagent_type || null, description: String(ti.description || '').slice(0, 120) } });
      }
      const f = norm(ti.file_path || '');
      const kind = /\/runs\/[^/]+\/(review|monitor|plan)(-[^/]*)?\.json$/.exec(f)?.[1];
      if (i.tool_name === 'Write' && kind) {
        let v, errors;
        try { v = readJson(f); errors = validate(loadSchema(kind), v); } catch (e) { errors = [e.message]; }
        if (errors.length) emit(run, 'schema.invalid', { ...who, task_id, data: { path: path.basename(f), errors: errors.slice(0, 10) } });
        else if (kind === 'review') emit(run, 'review.verdict', { ...who, task_id: v.task_id, data: { round: v.round, verdict: v.verdict, blocker: v.issues.filter(x => x.severity === 'blocker').length, issues: v.issues.length } });
        else if (kind === 'monitor') emit(run, 'monitor.verdict', { ...who, task_id: v.task_id, data: { round: v.round, verdict: v.verdict, unmet: v.criteria.filter(c => c.status !== 'met').length } });
        else emit(run, 'plan.written', { ...who, data: { tasks: v.tasks.length } });
      }
    }
  }
} catch (e) {
  try { fs.appendFileSync(path.join(ROOT, 'runs', 'hook-errors.log'), `${new Date().toISOString()} ${ev} ${e.stack}\n`); } catch { /* nothing left to do */ }
}
process.exit(0);
