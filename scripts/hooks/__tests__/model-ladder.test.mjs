// Size budget: 10 KB. Check: wc -c; gate: token-budget.mjs --check.
// Tests for the model-ladder gate — the hook that decides which model a spawn gets.
//
// This hook existed for months as a DENY-only gate: it could refuse Fable and never field
// it, so an install whose availability file listed `fable` and whose model catalog carried
// `claude-fable-5-1` still never used it. The select half below is the half that was
// missing, so its tests are the ones that matter most here.
//
// Availability is pinned per-test through CLAUDE_MODEL_AVAILABILITY. Reading the machine's
// real file would make these tests pass or fail according to whose laptop ran them, which is
// not a test.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run, json } from "./helpers.mjs";

// The exhaustion record is pinned to a path that never exists, for the same reason.
const NONE = {
  CLAUDE_MODEL_EXHAUSTED_FILE: join(tmpdir(), "no-such-model-exhausted.json"),
};
const MAX = { ...NONE, CLAUDE_MODEL_AVAILABILITY: "opus,sonnet,haiku,fable" };
const PRO = { ...NONE, CLAUDE_MODEL_AVAILABILITY: "opus,sonnet,haiku" };

const spawn = (tool_input, env = MAX) =>
  run("model-ladder-gate.js", { tool_name: "Agent", tool_input }, env);

const ctx = (r) => json(r.stdout)?.hookSpecificOutput?.additionalContext || "";
const denial = (r) => {
  const o = json(r.stdout)?.hookSpecificOutput;
  return o?.permissionDecision === "deny" ? o.permissionDecisionReason : "";
};

describe("model-ladder-gate — it can finally FIELD the top model, not only refuse it", () => {
  test("a strategic spawn that would run on its file's opus is refused with fable and its effort", () => {
    // Unrefused, it runs on its file's opus and the top rung is unused.
    const r = spawn({ subagent_type: "architect", description: "design the migration strategy" });
    assert.equal(r.code, 0);
    assert.match(denial(r), /strategic-deep-reasoning/);
    assert.match(denial(r), /Re-spawn with model: "fable", effort: "high"/);
    // advise keeps it a suggestion.
    const advised = spawn({ subagent_type: "architect", description: "design it" }, { ...MAX, CLAUDE_MODEL_LADDER: "advise" });
    assert.equal(denial(advised), "");
    assert.match(ctx(advised), /that is model: "fable"/);
  });

  test("the same spawn on a plan without fable is told opus, not left silent", () => {
    const r = spawn(
      {
        subagent_type: "planner",
        description: "long-horizon migration strategy",
        prompt: "adr",
      },
      PRO,
    );
    // The ladder text legitimately PRINTS "[fable -> opus -> sonnet]" — showing the whole
    // ladder is what makes the choice auditable. What must not happen is fable being the
    // model CHOSEN, so the assertion is on the resolved value, not on the word appearing.
    assert.match(
      ctx(r),
      /that is model: "opus"/,
      "a Pro install still gets the best rung it HAS",
    );
    assert.doesNotMatch(
      ctx(r),
      /model: "fable"/,
      "never CHOOSE a model this install cannot field",
    );
  });

  test("every planning, design and strategy spawn takes the strategic ladder, however plainly worded", () => {
    // A plan or a design is done once and everything after builds on it; a keyword gate dropped plainly
    // worded briefs to opus.
    for (const subagent_type of ["architect", "planner", "strategy-reviewer"]) {
      const r = spawn({ subagent_type, description: "break this feature into tasks", prompt: "the next batch" });
      assert.match(denial(r), /strategic-deep-reasoning/, subagent_type);
      assert.match(denial(r), /Re-spawn with model: "fable"/, subagent_type);
    }
    // On a plan without fable, the strategy reviewer's own sonnet is raised to the opus it has.
    assert.match(denial(spawn({ subagent_type: "strategy-reviewer", description: "x" }, PRO)), /model: "opus"/);
  });

  test("a spawn already on the right rung says nothing at all", () => {
    const r = spawn({
      subagent_type: "architect",
      description: "novel architecture trade-offs",
      model: "fable",
    });
    assert.equal(r.code, 0);
    assert.equal(
      r.stdout.trim(),
      "",
      "a hook that comments on correct calls is a per-spawn tax",
    );
  });
});

describe("model-ladder-gate — Fable stays off the security ladder", () => {
  test("a security reviewer asking for fable is refused, with the reason", () => {
    const r = spawn({
      subagent_type: "security-reviewer",
      model: "fable",
      prompt: "audit auth",
    });
    const why = denial(r);
    assert.ok(
      why,
      "this is the one unambiguous policy violation, so it denies",
    );
    assert.match(
      why,
      /classifiers refuse/i,
      "say WHY, or the caller just retries",
    );
    assert.match(why, /"opus"/, "name the model to use instead");
  });

  test("every regulated reviewer is on the same excluded ladder", () => {
    for (const a of [
      "compliance-reviewer",
      "payments-reviewer",
      "health-reviewer",
      "education-reviewer",
      "risk-reviewer",
    ]) {
      for (const model of ["fable", "fable[1m]", "claude-fable-5-2"]) {
        assert.ok(
          denial(spawn({ subagent_type: a, model })),
          `${a} should refuse ${model}`,
        );
      }
    }
  });

  test("a security reviewer with no model is pointed at opus", () => {
    const r = spawn({ subagent_type: "security-reviewer", prompt: "audit" });
    assert.match(ctx(r), /"opus"/);
    assert.doesNotMatch(ctx(r), /fable/i);
  });
});

describe("model-ladder-gate — cheap work stays off expensive models", () => {
  // The Council's own agents carry their model in their files: told, never refused.
  const COUNCIL = [
    ["refactor-cleaner", "sonnet"],
    ["go-build-resolver", "sonnet"],
    ["build-error-resolver", "sonnet"],
    ["doc-updater", "haiku"],
  ];
  for (const [agent, expected] of COUNCIL) {
    test(`${agent} resolves to ${expected}, not the top of the fleet`, () => {
      const r = spawn({ subagent_type: agent, prompt: "do the thing" });
      assert.match(ctx(r), new RegExp(`"${expected}"`));
      assert.equal(denial(r), "", "its own file sets the model");
      assert.doesNotMatch(
        ctx(r),
        /fable/i,
        "the ladder floors exist to stop exactly this",
      );
    });
  }

});

describe("model-ladder-gate — it stays out of the way", () => {
  test("an agent type with no declared ladder is left alone", () => {
    const r = spawn({ subagent_type: "some-plugin-agent", prompt: "x" });
    assert.equal(r.code, 0);
    assert.equal(r.stdout.trim(), "");
  });

  test("a non-Agent tool call is ignored", () => {
    const r = run(
      "model-ladder-gate.js",
      { tool_name: "Bash", tool_input: { command: "ls" } },
      MAX,
    );
    assert.equal(r.code, 0);
    assert.equal(r.stdout.trim(), "");
  });

  test("off disables it entirely", () => {
    const r = spawn(
      { subagent_type: "security-reviewer", model: "fable" },
      { ...MAX, CLAUDE_MODEL_LADDER: "off" },
    );
    assert.equal(r.code, 0);
    assert.equal(r.stdout.trim(), "");
  });

  test("degrades safely on empty and malformed stdin", () => {
    assert.equal(run("model-ladder-gate.js", "").code, 0);
    assert.equal(run("model-ladder-gate.js", "not json").code, 0);
  });

  test("falls back to the documented default when the availability file is absent", () => {
    // An absent availability file is a valid install state, and the documented default
    // excludes fable. Getting this wrong would field fable on installs that lack it.
    //
    // This must be driven by pointing HOME at a directory with no .claude/.local — an
    // earlier version of this test passed a whitespace override instead, which is simply
    // "no override" and therefore read the real file and resolved fable. It asserted the
    // opposite of what it claimed to test.
    const r = spawn(
      {
        subagent_type: "architect",
        description: "novel greenfield architecture trade-offs",
      },
      {
        HOME: join(tmpdir(), `no-council-home-${process.pid}`),
        CLAUDE_MODEL_AVAILABILITY: "",
      },
    );
    assert.equal(r.code, 0);
    assert.match(
      ctx(r),
      /that is model: "opus"/,
      "default is opus/sonnet/haiku — fable is opt-in",
    );
    assert.doesNotMatch(ctx(r), /model: "fable"/);
  });
});

describe("model-ladder-gate — strict mode", () => {
  test("strict refuses an under-provisioned strategic spawn", () => {
    const r = spawn(
      {
        subagent_type: "planner",
        description: "novel greenfield architecture, hardest trade-offs",
      },
      { ...MAX, CLAUDE_MODEL_LADDER: "strict" },
    );
    assert.match(denial(r), /fable/);
    assert.match(denial(r), /Re-spawn/);
  });

  test("strict leaves a Council agent's cheap work advisory: its file names the model", () => {
    const r = spawn(
      { subagent_type: "build-error-resolver", prompt: "fix the build" },
      { ...MAX, CLAUDE_MODEL_LADDER: "strict" },
    );
    assert.equal(denial(r), "");
    assert.match(ctx(r), /"sonnet"/);
  });
});

describe("model-ladder-gate — the PreModelSwitch half still behaves", () => {
  test("blocks a switch to Fable during security work", () => {
    const r = run(
      "model-ladder-gate.js",
      {
        to_model: "claude-fable-5-1",
        prompt: "review the auth credential flow",
      },
      MAX,
    );
    assert.equal(r.code, 2);
    assert.match(r.stderr, /BLOCKED/);
  });

  test("allows a switch to Fable on ordinary work", () => {
    const r = run(
      "model-ladder-gate.js",
      { to_model: "claude-fable-5-1", prompt: "refactor this parser" },
      MAX,
    );
    assert.equal(r.code, 0);
  });

  test("does not read the working directory as the work", () => {
    const r = run(
      "model-ladder-gate.js",
      { to_model: "fable[1m]", cwd: "/Users/dev/auth-service" },
      MAX,
    );
    assert.equal(r.code, 0, r.stderr);
  });

  test("ignores a switch to any other model", () => {
    const r = run(
      "model-ladder-gate.js",
      { to_model: "claude-opus-5", prompt: "audit the security of auth" },
      MAX,
    );
    assert.equal(r.code, 0);
  });
});
