#!/usr/bin/env node
// Size budget: 8 KB. Check: token-budget.mjs --check.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const BEGIN = '<!-- council-delivery:begin -->';
const END = '<!-- council-delivery:end -->';
const POLICY = `${BEGIN}
Current owner policy (2026-12-02), superseding older workflow memories:
Finish scoped batch implementation and commit each completed task promptly.
After coding, the implementing coding agent reviews its own committed work.
Cross-agent approval is optional unless explicitly required for the current task;
do not wait for Claude/Codex/another agent by default. Label self-review honestly.
Verification is the final phase on the completed committed batch; no review,
build, lint, test or security-scan rounds between coding increments. Run one
consolidated affected/full pass; reuse unchanged evidence and rerun invalidated
checks. No per-task background checks, duplicate queues or operator rebuild loops.
Batch-scoped resource approval covers necessary fixes within its limits; explicit
queue choices hold. Required tests, security, unresolved findings and publication
authorization still gate acceptance/push. See Council's delivery-batches.md.
${END}`;

function reconcile(text) {
  const start = text.indexOf(BEGIN);
  const end = text.indexOf(END);
  if ((start < 0) !== (end < 0) || (start >= 0 && (end < start ||
      text.indexOf(BEGIN, start + BEGIN.length) >= 0 || text.indexOf(END, end + END.length) >= 0)))
    throw new Error('ambiguous delivery policy markers; preserve and reconcile manually');
  if (start >= 0) return text.slice(0, start) + POLICY + text.slice(end + END.length);
  const front = /^(---\r?\n[\s\S]*?\r?\n---\r?\n)/.exec(text)?.[0] || '';
  return front + '\n' + POLICY + '\n\n' + text.slice(front.length);
}

function memoryFiles(home, extras) {
  const projects = path.join(home, 'projects');
  const directories = [...extras];
  if (fs.existsSync(projects)) for (const entry of fs.readdirSync(projects, { withFileTypes: true })) {
    if (entry.isDirectory()) directories.push(path.join(projects, entry.name, 'memory'));
  }
  const files = new Set();
  for (const directory of directories) {
    if (!fs.existsSync(directory) || fs.lstatSync(directory).isSymbolicLink()) continue;
    for (const name of ['MEMORY.md', 'feedback_cross_review_codex.md', 'reference_commit_gate_proofs.md']) {
      const file = path.join(directory, name);
      if (fs.existsSync(file) && fs.lstatSync(file).isFile()) files.add(file);
    }
  }
  return [...files];
}

function main(argv) {
  let home = path.join(os.homedir(), '.claude');
  let apply = false;
  const extras = [];
  while (argv.length) {
    const flag = argv.shift();
    if (flag === '--apply') apply = true;
    else if (['--claude-home', '--memory-dir'].includes(flag) && argv[0]) {
      const value = path.resolve(argv.shift());
      if (flag === '--claude-home') home = value;
      else extras.push(value);
    } else throw new Error('usage: reconcile-delivery-memory.js [--apply] [--claude-home PATH] [--memory-dir PATH]');
  }
  const changes = memoryFiles(home, extras).flatMap(file => {
    const before = fs.readFileSync(file, 'utf8');
    const after = reconcile(before);
    return before === after ? [] : [{ file, before, after }];
  });
  let backup;
  if (apply && changes.length) {
    backup = fs.mkdtempSync(path.join(os.tmpdir(), 'council-memory-backup-'));
    fs.chmodSync(backup, 0o700);
    fs.writeFileSync(path.join(backup, 'index.json'), JSON.stringify(changes.map(change => change.file)), { mode: 0o600 });
    for (const [index, change] of changes.entries()) {
      fs.writeFileSync(path.join(backup, `${index}.md`), change.before, { mode: 0o600, flag: 'wx' });
      if (fs.readFileSync(change.file, 'utf8') !== change.before)
        throw new Error(`memory changed during reconciliation: ${change.file}`);
      fs.writeFileSync(change.file, change.after);
    }
  }
  process.stdout.write(JSON.stringify({ applied: apply, changed: changes.length, backup: backup || null }) + '\n');
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`[council-memory] ${error.message}\n`); process.exitCode = 1; }
}
module.exports = { reconcile, memoryFiles };
