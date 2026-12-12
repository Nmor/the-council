#!/usr/bin/env node
// Size budget: 5 KB. Check: wc -c; gate: token-budget.mjs --check.
"use strict";

// Long sessions are the largest drain on the account: every turn re-reads all that a session holds, and sessions with
// requests across many separate hours carried most of the usage. No hook can run /clear or /compact
// (code.claude.com/docs/en/hooks, read 2026-12-11), so this one says when they would help, to the person and to Claude:
//   UserPromptSubmit  once a session has had requests in HOURS separate hours or compacted COMPACTIONS times, at most
//                     every two hours: Claude checkpoints at the next task boundary and asks for /clear before
//                     starting a different task; the person sees the same in one line.
//   Notification      idle while waiting for the person in such a session: /compact before stepping away.
//   SessionStart      counts compactions (source "compact").
// COUNCIL_SESSION_HYGIENE=off disables. COUNCIL_SESSION_HOURS (default 4) and COUNCIL_SESSION_COMPACTIONS (default 2).

const {
  markerPath,
  readPrivate,
  writePrivate,
} = require("./lib/private-state.js");
const { readStdinJson } = require("../lib/utils");

const HOUR = 3600 * 1000;
const EMPTY = { hours: [], compactions: 0, toldAt: 0, idleAt: 0 };

function setting(name, fallback) {
  const value = Number.parseInt(process.env[name] || "", 10);
  return Number.isInteger(value) && value > 0 && value < 1000
    ? value
    : fallback;
}

/** This session's record; a missing one starts empty, and an unreadable one starts again and says so. */
function load(file) {
  try {
    const value = JSON.parse(readPrivate(file));
    return {
      hours: Array.isArray(value.hours)
        ? value.hours.filter((h) => typeof h === "string").slice(-500)
        : [],
      compactions: Number.isSafeInteger(value.compactions)
        ? value.compactions
        : 0,
      toldAt: Number.isSafeInteger(value.toldAt) ? value.toldAt : 0,
      idleAt: Number.isSafeInteger(value.idleAt) ? value.idleAt : 0,
    };
  } catch (error) {
    if (error.code === "ENOENT") return { ...EMPTY, hours: [] };
    process.stderr.write(
      `[session-hygiene] record unreadable, counting again: ${error.message}\n`,
    );
    return { ...EMPTY, hours: [] };
  }
}

async function main() {
  if ((process.env.COUNCIL_SESSION_HYGIENE || "on").toLowerCase() === "off")
    return;
  const input = await readStdinJson();
  const event = input.hook_event_name;
  const file = markerPath(
    "session-hygiene",
    String(input.session_id || "default"),
  );
  const state = load(file);
  const now = Date.now();
  const hour = new Date(now).toISOString().slice(0, 13);
  if (event === "SessionStart" && input.source === "compact")
    state.compactions += 1;
  if (event === "UserPromptSubmit" && !state.hours.includes(hour))
    state.hours.push(hour);
  const long =
    state.hours.length >= setting("COUNCIL_SESSION_HOURS", 4) ||
    state.compactions >= setting("COUNCIL_SESSION_COMPACTIONS", 2);
  const span = `${state.hours.length} separate hours and ${state.compactions} compaction(s)`;
  let said = null;
  if (event === "UserPromptSubmit" && long && now - state.toldAt >= 2 * HOUR) {
    state.toldAt = now;
    said = {
      systemMessage:
        `This session has run across ${span}, and every turn re-reads all of it: /clear before a new task, ` +
        "/compact before you step away.",
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext:
          `[session-hygiene] This session spans ${span}. If this prompt starts a task other than the ` +
          "one in progress, first checkpoint it (the plan's handoff, its commits), then ask the person in one line to " +
          "run /clear and give them the line to paste after it; start the new task here only if they decline. " +
          "Otherwise carry on with the current task.",
      },
    };
  }
  if (event === "Notification" && long && now - state.idleAt >= HOUR) {
    state.idleAt = now;
    said = {
      systemMessage:
        "Waiting for you in a long session: /compact before you step away, so the next turn " +
        "doesn't re-read all of it.",
    };
  }
  writePrivate(file, JSON.stringify(state));
  if (said) process.stdout.write(JSON.stringify(said));
}

main().catch((error) => {
  process.stderr.write(`[session-hygiene] not checked: ${error.message}\n`);
});
