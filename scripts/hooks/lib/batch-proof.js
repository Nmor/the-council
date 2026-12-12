// Size budget: 8 KB. Check: token-budget.mjs --check.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { git, commitInfo, ancestor, reviewProblems } = require('./committed-proof.js');
const { verificationProblems } = require('./committed-checks.js');
const { classify } = require('./git-state.js');
const OID = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/;

function batchInfo(root, base, tip) {
  const info = commitInfo(root, tip);
  commitInfo(root, base);
  if (base === tip || !ancestor(root, base, tip))
    throw new Error('batch base must be a strict ancestor of its final commit');
  const commits = git(root, ['rev-list', '--reverse', tip, `^${base}`]).split('\n').filter(Boolean);
  if (!commits.length || commits.length > 10000) throw new Error('batch commit census exceeds limit');
  return { commit: tip, tree: info.tree, base, commits,
    at: Math.max(...commits.map(commit => commitInfo(root, commit).at)) };
}

function sameBatch(proof, info) {
  return proof.commit === info.commit && proof.tree === info.tree && proof.base === info.base &&
    JSON.stringify(proof.commits) === JSON.stringify(info.commits);
}

function readReview(root, tip) {
  const folder = path.join(root, '.council', 'proofs', 'batches', tip);
  const review = JSON.parse(fs.readFileSync(path.join(folder, 'review.json'), 'utf8'));
  const info = batchInfo(root, review.base, tip);
  validateBinding(review, info);
  const code = info.commits.some(commit => commitInfo(root, commit).files.some(file => classify(file) === 'code'));
  const problems = reviewProblems(review, code);
  if (problems.length) throw new Error(problems.join('; '));
  return { ...info, code };
}

function validateBinding(proof, info) {
  if (!sameBatch(proof, info) || !Number.isFinite(proof.at) ||
      proof.at < info.at || proof.at > Date.now() + 10000 || proof.resolved_by !== undefined)
    throw new Error('batch evidence must bind its exact base, complete commit list and final tree after commit');
}

function checkGate(root, info) {
  const file = path.join(root, '.council', 'proofs', 'batches', info.commit, 'gate.json');
  const gate = JSON.parse(fs.readFileSync(file, 'utf8'));
  validateBinding(gate, info);
  const problems = verificationProblems(gate, [gate], info.code);
  if (problems.length) throw new Error(problems.join('; '));
}

// The integrated final commit must travel with every covered intermediate commit,
// even on a rewind or a second destination ref which transfers no new objects.
function batchCoverage(root, commits, tips) {
  const folder = path.join(root, '.council', 'proofs', 'batches');
  const covered = new Set();
  const problems = [];
  const diagnostics = [];
  if (!fs.existsSync(folder)) return { covered, problems, diagnostics };
  const entries = fs.readdirSync(folder, { withFileTypes: true });
  if (entries.length > 10000) throw new Error('batch proof census exceeds limit');
  for (const entry of entries) {
    if (!entry.isDirectory() || !OID.test(entry.name)) continue;
    let info;
    try { info = readReview(root, entry.name); }
    catch (error) { diagnostics.push(`${entry.name.slice(0, 12)}: ${error.message}`); continue; }
    let verified = false;
    try { checkGate(root, info); verified = true; }
    catch (error) { diagnostics.push(`${entry.name.slice(0, 12)}: ${error.message}`); }
    for (const member of info.commits) {
      const containing = tips.filter(tip => ancestor(root, member, tip));
      if (containing.some(tip => !ancestor(root, info.commit, tip)))
        problems.push(`${member.slice(0, 12)}: every pushed tip containing a batch member must include its accepted final commit`);
      else if (verified && containing.length && commits.includes(member)) covered.add(member);
    }
  }
  return { covered, problems, diagnostics };
}

module.exports = { batchInfo, sameBatch, batchCoverage };
