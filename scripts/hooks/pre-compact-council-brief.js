#!/usr/bin/env node
// Size budget: 11 KB. Check: wc -c; gate: token-budget.mjs --check.
'use strict';
const { bounded, context, pointers, readInput, writeBrief } = require('./lib/lifecycle-context.js');

// What a compaction summary keeps. Claude Code reads a PreCompact hook's stdout as instructions for the summary
// (hooks docs, capped at 10,000 characters), manual or automatic. Enough to continue at the same standard, nothing
// that can be re-read: a lean summary is what keeps the next compaction far away.
const KEEP = [
  'Write the summary as a handoff that lets this work continue at the same standard, and keep it lean so the next compaction comes late.',
  "Keep exactly: the user's requests, corrections and standing constraints in their own words (never soften a never or an always);",
  'the objective, the active task, its acceptance and the next concrete action; each decision with its reason, and each rejected approach in one line so it is not retried;',
  'branch, worktree, recent commits, uncommitted files, background jobs still running with where their output goes, and results still awaited;',
  'unresolved failures with the exact error and file:line; questions waiting on the user.',
  'Drop: tool output and file contents that can be re-read (name the path instead), resolved errors beyond a one-line lesson, step-by-step narration,',
  'repeated status, rule and skill text (it reloads after compaction), and finished work beyond its commit and evidence.',
];

// Also save a bounded pointer record; never append to another session's export or copy memory/learning history.
if (process.env.CLAUDE_COUNCIL_BRIEF !== 'off') {
  readInput('pre-compact-brief', input => {
    const state = context(input);
    const planNote = state.plan.state === 'set' ? '' : `Active plan state: ${state.plan.state}`;
    const brief = bounded([
      '# Council compaction checkpoint',
      `Updated: ${new Date().toISOString()}`,
      `Project: ${bounded(state.root, 400)}`,
      `Session key: ${state.id}`,
      ...pointers(state), planNote,
      'Continue from the conversation summary. Read only the current handoff and relevant sections if details are missing.',
      'Verification, decisions and next action belong in the existing authoritative plan; this hook does not certify or update them.',
      '',
    ].filter(line => line !== '').join('\n') + '\n');
    process.stdout.write([...KEEP, ...pointers(state)].join('\n') + '\n');
    writeBrief(state, brief);
  });
}
