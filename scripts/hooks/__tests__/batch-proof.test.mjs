// Size budget: 16 KB. Check: token-budget.mjs --check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { git, ISOLATED } from './plan-world.mjs';

const hook = fileURLToPath(new URL('../committed-push-gate.js', import.meta.url));
const recorder = fileURLToPath(new URL('../record-commit-check.js', import.meta.url));
const zero = '0'.repeat(40);

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'council-batch-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = join(dir, 'repo');
  const remote = join(dir, 'remote.git');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(dir, 'init', '-q', '--bare', remote);
  git(remote, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  const base = commit(repo, 'README.md', '# Base\n');
  git(repo, 'remote', 'add', 'origin', remote);
  git(repo, 'push', '-q', 'origin', 'HEAD:main');
  return { repo, remote, base };
}

function commit(repo, file, contents, message = 'feat: complete outcome\n\nDocs: internal gate behavior') {
  writeFileSync(join(repo, file), contents);
  git(repo, 'add', file);
  git(repo, 'commit', '-qm', message);
  return git(repo, 'rev-parse', 'HEAD').trim();
}

function receipt(f, tip, options = {}) {
  const members = git(f.repo, 'rev-list', '--reverse', tip, `^${f.base}`).trim().split('\n');
  const identity = { commit: tip, tree: git(f.repo, 'rev-parse', `${tip}^{tree}`).trim(),
    base: f.base, commits: members, at: Date.now() };
  const review = { ...identity, review_mode: 'self', reviewers: ['Codex'],
    verdict: 'approved', findings_remaining: 0, ...options.review };
  const gate = { ...identity, exit_code: 0, checks: [{ command: 'required integration suite', exit_code: 0 }],
    coverage: 96, ...options.gate };
  const folder = join(f.repo, '.council', 'proofs', 'batches', tip);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'review.json'), JSON.stringify(review));
  writeFileSync(join(folder, 'gate.json'), JSON.stringify(gate));
  return { folder, review, gate };
}

function push(f, tips, authorized = true) {
  return spawnSync(process.execPath, [hook, 'origin', f.remote], {
    cwd: f.repo, encoding: 'utf8', timeout: 30000,
    input: tips.map((tip, index) => `refs/heads/test${index} ${tip} refs/heads/test${index} ${zero}\n`).join(''),
    env: { ...process.env, ...ISOLATED, COUNCIL_PUSH_AUTHORIZED: authorized ? 'yes' : '', CLAUDE_PUSH_AUTHORIZED: '' },
  });
}

test('one self-review and integrated check cover every commit in a complete feature', t => {
  const f = fixture(t);
  commit(f.repo, 'service.js', 'module.exports = 1;\n');
  const tip = commit(f.repo, 'service.js', 'module.exports = 2;\n');
  receipt(f, tip);
  const result = push(f, [tip]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(push(f, [tip], false).status, 1, 'batch evidence must not grant publication authority');
});

test('per-commit self-review also works without a second coding agent', t => {
  const f = fixture(t);
  const tip = commit(f.repo, 'service.js', 'module.exports = 1;\n');
  const proof = receipt(f, tip);
  const folder = join(f.repo, '.council', 'proofs', 'commits', tip);
  mkdirSync(folder, { recursive: true });
  for (const kind of ['review', 'gate']) writeFileSync(join(folder, `${kind}.json`), JSON.stringify(proof[kind]));
  rmSync(proof.folder, { recursive: true });
  const result = push(f, [tip]);
  assert.equal(result.status, 0, result.stderr);
});

test('a batch cannot omit a constituent commit or hide it behind a reverted final diff', t => {
  const f = fixture(t);
  const first = commit(f.repo, 'service.js', 'module.exports = 1;\n');
  const tip = commit(f.repo, 'service.js', '');
  receipt(f, tip, { review: { commits: [tip] } });
  const result = push(f, [tip]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /complete commit list/);
  receipt(f, tip);
  assert.equal(push(f, [tip]).status, 0);
  assert.equal(push(f, [tip, first]).status, 1, 'a second ref must not publish the uncorrected member');
});

test('accepted batch members cannot be rewound away from their final correction', t => {
  const f = fixture(t);
  const first = commit(f.repo, 'service.js', 'module.exports = 1;\n');
  const tip = commit(f.repo, 'service.js', 'module.exports = 2;\n');
  receipt(f, tip);
  git(f.repo, 'push', '-q', 'origin', `${tip}:main`);
  const result = push(f, [first]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /accepted final commit/);
});

test('a batch cannot certify an unreviewed descendant', t => {
  const f = fixture(t);
  const tip = commit(f.repo, 'service.js', 'module.exports = 1;\n');
  receipt(f, tip);
  const later = commit(f.repo, 'service.js', 'module.exports = 3;\n');
  const result = push(f, [later]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /post-commit review unusable/);
});

test('invalidating a gate cannot erase the reviewed batch correction boundary', t => {
  const f = fixture(t);
  const first = commit(f.repo, 'service.js', 'module.exports = 1;\n');
  const tip = commit(f.repo, 'service.js', 'module.exports = 2;\n');
  const proof = receipt(f, tip);
  git(f.repo, 'push', '-q', 'origin', `${tip}:main`);
  rmSync(join(proof.folder, 'gate.json'));
  const result = push(f, [first]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /accepted final commit/);
});

test('merged side-branch commits are required constituents of the final reviewed batch', t => {
  const f = fixture(t);
  git(f.repo, 'checkout', '-qb', 'side');
  const side = commit(f.repo, 'side.js', 'module.exports = 1;\n');
  git(f.repo, 'checkout', '-q', 'main');
  commit(f.repo, 'main.js', 'module.exports = 2;\n');
  git(f.repo, 'merge', '-q', '--no-ff', 'side', '-m', 'Merge complete feature\n\nDocs: integrated internal changes');
  const tip = git(f.repo, 'rev-parse', 'HEAD').trim();
  const proof = receipt(f, tip);
  assert.ok(proof.review.commits.includes(side));
  assert.equal(push(f, [tip]).status, 0);
  receipt(f, tip, { review: { commits: proof.review.commits.filter(commit => commit !== side) } });
  assert.equal(push(f, [tip]).status, 1);
});

test('separate docs acceptance reuses the earlier code batch without backend reruns', t => {
  const f = fixture(t);
  const code = commit(f.repo, 'service.js', 'module.exports = 1;\n');
  receipt(f, code);
  const docs = commit(f.repo, 'README.md', '# Complete user guide\n');
  receipt({ ...f, base: code }, docs, { gate: { coverage: undefined,
    checks: [{ command: 'documentation lint and links', exit_code: 0 }] } });
  const result = push(f, [docs]);
  assert.equal(result.status, 0, result.stderr);
});

test('code still requires documentation or an explicit Docs decision on every constituent', t => {
  const f = fixture(t);
  commit(f.repo, 'service.js', 'module.exports = 1;\n', 'feat: missing documentation');
  const tip = commit(f.repo, 'README.md', '# Later guide\n');
  receipt(f, tip);
  const result = push(f, [tip]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Docs: decision/);
});

for (const [label, options] of [
  ['unresolved findings', { review: { findings_remaining: 1 } }],
  ['missing reviewer', { review: { reviewers: [] } }],
  ['unknown review mode', { review: { review_mode: 'invented' } }],
  ['one claimed independent perspective', { review: { review_mode: 'independent' } }],
  ['failed final gate', { gate: { exit_code: 1 } }],
  ['failed required check', { gate: { checks: [{ command: 'suite', exit_code: 1 }] } }],
  ['missing coverage', { gate: { coverage: undefined } }],
  ['different final tree', { gate: { tree: zero } }],
  ['pre-commit review', { review: { at: 1 } }],
  ['different base', { gate: { base: zero } }],
]) test(`refuses ${label}`, t => {
  const f = fixture(t);
  const tip = commit(f.repo, 'service.js', 'module.exports = 1;\n');
  receipt(f, tip, options);
  assert.equal(push(f, [tip]).status, 1);
});

test('recorder executes the committed final batch, ignores dirty files and invalidates failed reruns', t => {
  const f = fixture(t);
  commit(f.repo, 'service.js', 'module.exports = 1;\n');
  const tip = commit(f.repo, 'service.js', 'module.exports = 2;\n');
  writeFileSync(join(f.repo, 'service.js'), 'module.exports = 99;\n');
  const run = script => spawnSync(process.execPath, [recorder, 'coverage', '--batch-base', f.base,
    '--commit', tip, '--', process.execPath, '-e', script], {
    cwd: f.repo, encoding: 'utf8', timeout: 30000, env: { ...process.env, ...ISOLATED },
  });
  const result = run("if(require('./service.js')!==2)process.exit(1); process.stdout.write('coverage: 96%\\n');");
  assert.equal(result.status, 0, result.stderr);
  const file = join(f.repo, '.council', 'proofs', 'batches', tip, 'gate.json');
  const proof = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(proof.commits, git(f.repo, 'rev-list', '--reverse', tip, `^${f.base}`).trim().split('\n'));
  assert.equal(proof.coverage, 96);
  assert.equal(run('process.exit(2)').status, 2);
  assert.equal(existsSync(file), false);
  assert.equal(existsSync(join(f.repo, '.council', 'proofs', 'batches', tip, 'recording.lock')), false);
});
