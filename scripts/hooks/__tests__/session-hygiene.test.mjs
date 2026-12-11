// Size budget: 6 KB. Check: wc -c; gate: token-budget.mjs --check.
// Tests for session-hygiene.js: a long session is told, once in a while, when /clear and /compact would help. No hook
// can run either, so what it says is the whole behaviour. Each test keeps its record in a temporary directory of its own.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run, json } from "./helpers.mjs";

function session(env = {}) {
  const base = { TMPDIR: mkdtempSync(join(tmpdir(), "hygiene-")), ...env };
  const id = `s-${Math.random().toString(36).slice(2)}`;
  return (hook_event_name, extra = {}) =>
    run(
      "session-hygiene.js",
      { hook_event_name, session_id: id, ...extra },
      base,
    );
}

describe("session-hygiene", () => {
  test("a short session hears nothing", () => {
    const send = session();
    const r = send("UserPromptSubmit", { prompt: "go" });
    assert.equal(r.code, 0);
    assert.equal(r.stdout.trim(), "");
  });

  test("a long session is told once, not at every prompt", () => {
    const send = session({ COUNCIL_SESSION_HOURS: "1" });
    const first = json(
      send("UserPromptSubmit", { prompt: "next task" }).stdout,
    );
    assert.match(first.systemMessage, /\/clear before a new task/);
    assert.match(first.systemMessage, /\/compact before you step away/);
    assert.equal(first.hookSpecificOutput.hookEventName, "UserPromptSubmit");
    assert.match(first.hookSpecificOutput.additionalContext, /checkpoint it/);
    assert.match(first.hookSpecificOutput.additionalContext, /run \/clear/);
    assert.equal(
      send("UserPromptSubmit", { prompt: "and again" }).stdout.trim(),
      "",
      "two hours pass before it says it again",
    );
  });

  test("compactions make a session long too", () => {
    const send = session({
      COUNCIL_SESSION_HOURS: "100",
      COUNCIL_SESSION_COMPACTIONS: "2",
    });
    send("SessionStart", { source: "compact" });
    assert.equal(
      send("UserPromptSubmit", { prompt: "one compaction" }).stdout.trim(),
      "",
    );
    send("SessionStart", { source: "compact" });
    send("SessionStart", { source: "startup" });
    const r = json(
      send("UserPromptSubmit", { prompt: "two compactions" }).stdout,
    );
    assert.match(r.systemMessage, /2 compaction\(s\)/);
  });

  test("waiting in a long session suggests /compact, once an hour", () => {
    const send = session({ COUNCIL_SESSION_HOURS: "1" });
    send("UserPromptSubmit", { prompt: "work" });
    const idle = json(
      send("Notification", { notification_type: "idle_prompt" }).stdout,
    );
    assert.match(idle.systemMessage, /\/compact before you step away/);
    assert.equal(
      send("Notification", { notification_type: "idle_prompt" }).stdout.trim(),
      "",
    );
  });

  test("off says nothing", () => {
    const send = session({
      COUNCIL_SESSION_HOURS: "1",
      COUNCIL_SESSION_HYGIENE: "off",
    });
    assert.equal(send("UserPromptSubmit", { prompt: "go" }).stdout.trim(), "");
  });
});
