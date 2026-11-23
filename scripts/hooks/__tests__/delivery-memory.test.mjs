// Size budget: 8 KB. Check: token-budget.mjs --check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { reconcile, memoryFiles } = createRequire(import.meta.url)('../../reconcile-delivery-memory.js');

test('memory reconciliation preserves history and metadata while superseding old workflow rules', () => {
  const old = '---\nname: cross review\ntype: feedback\n---\nPreviously, wait for Codex.\n';
  const next = reconcile(old);
  assert.ok(next.startsWith('---\nname: cross review\ntype: feedback\n---\n'));
  assert.ok(next.includes('Previously, wait for Codex.'));
  assert.ok(next.includes('superseding older workflow memories'));
  assert.ok(next.includes('implementing coding agent reviews its own committed work'));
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
