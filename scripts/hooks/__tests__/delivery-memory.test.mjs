// Size budget: 8 KB. Check: token-budget.mjs --check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const { reconcile, memoryFiles } = createRequire(import.meta.url)('../../reconcile-delivery-memory.js');
const script = fileURLToPath(new URL('../../reconcile-delivery-memory.js', import.meta.url));

test('memory reconciliation preserves history and metadata while superseding old workflow rules', () => {
  const old = '---\nname: cross review\ntype: feedback\n---\nPreviously, wait for Codex.\n';
  const next = reconcile(old);
  assert.ok(next.startsWith('---\nname: cross review\ntype: feedback\n---\n'));
  assert.ok(next.includes('Previously, wait for Codex.'));
  assert.ok(next.includes('superseding older workflow memories'));
  assert.ok(next.includes('implementing coding agent reviews its own committed work'));
  assert.ok(next.includes('Current owner policy (2026-12-02)'));
  assert.ok(next.includes('Verification is the final phase'));
  assert.ok(next.includes('No per-task background checks, duplicate queues'));
  assert.ok(!next.includes('Run affected checks at checkpoints'));
  assert.equal(reconcile(next), next, 'installation must be idempotent');
});

test('ambiguous policy markers refuse rather than replacing unrelated memory', () => {
  for (const text of ['<!-- council-delivery:begin -->', '<!-- council-delivery:end -->',
    '<!-- council-delivery:begin --><!-- council-delivery:begin --><!-- council-delivery:end -->'])
    assert.throws(() => reconcile(text), /ambiguous/);
});

test('only operating memory indexes and known workflow memories are selected', t => {
  const home = mkdtempSync(join(tmpdir(), 'council-memory-test-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const memory = join(home, 'projects', 'one', 'memory');
  mkdirSync(memory, { recursive: true });
  writeFileSync(join(memory, 'MEMORY.md'), 'Active plan: existing\n');
  writeFileSync(join(memory, 'historical-audit.md'), 'History\n');
  writeFileSync(join(memory, 'feedback_cross_review_codex.md'), 'Previous review policy\n');
  const extra = join(home, 'shared');
  mkdirSync(extra);
  writeFileSync(join(extra, 'MEMORY.md'), 'Shared memory\n');
  symlinkSync(extra, join(home, 'projects', 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.deepEqual(new Set(memoryFiles(home, [extra])), new Set([
    join(memory, 'MEMORY.md'), join(memory, 'feedback_cross_review_codex.md'), join(extra, 'MEMORY.md'),
  ]));
});

test('CLI previews, backs up actual memories, applies once and leaves unrelated history intact', t => {
  const home = mkdtempSync(join(tmpdir(), 'council-memory-cli-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const memory = join(home, 'projects', 'project', 'memory');
  mkdirSync(memory, { recursive: true });
  const index = join(memory, 'MEMORY.md');
  writeFileSync(index, 'Active plan: original\n');
  writeFileSync(join(memory, 'history.md'), 'Unchanged historical evidence\n');
  const run = args => {
    const result = spawnSync(process.execPath, [script, '--claude-home', home, ...args], { encoding: 'utf8', timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.equal(run([]).changed, 1);
  assert.equal(readFileSync(index, 'utf8'), 'Active plan: original\n');
  const applied = run(['--apply']);
  assert.equal(applied.changed, 1);
  t.after(() => rmSync(applied.backup, { recursive: true, force: true }));
  assert.deepEqual(JSON.parse(readFileSync(join(applied.backup, 'index.json'), 'utf8')), [index]);
  assert.equal(readFileSync(join(applied.backup, '0.md'), 'utf8'), 'Active plan: original\n');
  assert.equal(run(['--apply']).changed, 0);
  assert.equal(readFileSync(join(memory, 'history.md'), 'utf8'), 'Unchanged historical evidence\n');
});
