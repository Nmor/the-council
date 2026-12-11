// Size budget: 10 KB. Check: wc -c; gate: token-budget.mjs --check.
// Tests for the model-ladder gate's built-in spawns: general-purpose and Explore name a model or are refused.
//
// Availability is pinned per-test through CLAUDE_MODEL_AVAILABILITY. Reading the machine's
// real file would make these tests pass or fail according to whose laptop ran them, which is
// not a test.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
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

describe("model-ladder-gate — a built-in spawn names its model", () => {
  // A built-in spawn naming no model would run on the session's: refused, with the model to pass.
  const BUILT_IN = [
    [{ subagent_type: "Explore", prompt: "map the code" }, "haiku"],
    [
      {
        subagent_type: "general-purpose",
        prompt: "find where the router is defined",
      },
      "haiku",
    ],
    [{ prompt: "list every caller of save()" }, "haiku"],
    [
      {
        subagent_type: "general-purpose",
        prompt: "rename these files to kebab case",
      },
      "sonnet",
    ],
  ];
  // Lookups and other routine work share the medium quality floor.
  const EFFORT = { haiku: "medium", sonnet: "medium" };
  for (const [input, expected] of BUILT_IN) {
    test(`a built-in spawn without a model (${input.prompt}) is refused with model "${expected}" and its effort`, () => {
      const r = spawn(input);
      assert.match(
        denial(r),
        new RegExp(
          `Re-spawn it with model: "${expected}", effort: "${EFFORT[expected]}"`,
        ),
      );
    });
  }

  test("research, review, design and decisions keep the session model, untouched", () => {
    for (const prompt of [
      "research the market and write a report",
      "review this diff for bugs",
      "design the schema",
      "decide which option",
    ]) {
      const r = spawn({ subagent_type: "general-purpose", prompt });
      assert.equal(r.stdout.trim(), "", prompt);
    }
  });

  test("a model the caller named is never overruled", () => {
    const r = spawn({
      subagent_type: "general-purpose",
      prompt: "find the router",
      model: "opus",
    });
    assert.equal(denial(r), "");
    assert.match(ctx(r), /"haiku"/);
  });

  test("advise only says it, and off says nothing", () => {
    const input = { subagent_type: "Explore", prompt: "map the code" };
    const advised = spawn(input, { ...MAX, CLAUDE_MODEL_LADDER: "advise" });
    assert.equal(denial(advised), "");
    assert.match(ctx(advised), /"haiku"/);
    assert.equal(
      spawn(input, { ...MAX, CLAUDE_MODEL_LADDER: "off" }).stdout.trim(),
      "",
    );
  });
});

describe("agent files carry their ladder's effort", () => {
  // A subagent on a model other than the session's takes that model's default effort unless its file names one,
  // so a missing or drifted value silently spends more tokens, or less thought, than its work warrants.
  const { EFFORT, roleFor } = createRequire(import.meta.url)(
    "../lib/model-ladders.js",
  );
  const agents = join(import.meta.dirname, "..", "..", "..", "agents");
  for (const file of readdirSync(agents).filter((name) =>
    name.endsWith(".md"),
  )) {
    const front =
      readFileSync(join(agents, file), "utf8").match(
        /^---\n([\s\S]*?)\n---\n/,
      )?.[1] || "";
    const model = front.match(/^model:\s*(\S+)\s*$/m)?.[1];
    const effort = front.match(/^effort:\s*(\S+)\s*$/m)?.[1];
    const role = roleFor({ subagent_type: file.replace(/\.md$/, "") });
    test(`${file}`, () => {
      if (role)
        assert.equal(
          effort,
          EFFORT.get(role),
          `${file} is on the ${role} ladder`,
        );
      else if (model === "inherit")
        assert.equal(
          effort,
          undefined,
          "an inheriting seat keeps the session's effort",
        );
      else
        assert.ok(
          ["low", "medium", "high", "xhigh"].includes(effort),
          `${file} names no effort`,
        );
    });
  }
});

describe("Haiku never runs at low effort", () => {
  for (const tool_name of ["Agent", "Task"]) {
    for (const model of ["haiku", "claude-haiku-5-5", "claude-haiku-5-5[1m]"]) {
      test(`${tool_name} refuses low effort for ${model}, including agents without a ladder`, () => {
        const r = run(
          "model-ladder-gate.js",
          {
            tool_name,
            tool_input: {
              subagent_type: "plugin-lookup",
              model,
              effort: "low",
            },
          },
          MAX,
        );
        assert.equal(r.code, 0);
        assert.match(denial(r), /Haiku requires at least medium effort/);
        assert.match(denial(r), /effort: "medium"/);
      });
    }
  }

  test("an explicit low override cannot weaken the documentation agent", () => {
    const r = spawn({ subagent_type: "doc-updater", effort: "low" });
    assert.match(denial(r), /Haiku requires at least medium effort/);
  });

  for (const effort of ["medium", "high", "xhigh"]) {
    test(`Haiku ${effort} remains available`, () => {
      const r = spawn({ subagent_type: "Explore", model: "haiku", effort });
      assert.equal(r.code, 0);
      assert.equal(r.stdout.trim(), "");
    });
  }

  test("the quality floor leaves other models' explicit effort alone", () => {
    const r = spawn({
      subagent_type: "plugin-lookup",
      model: "sonnet",
      effort: "low",
    });
    assert.equal(r.code, 0);
    assert.equal(r.stdout.trim(), "");
  });

  test("advice mode explains the same minimum", () => {
    const r = spawn(
      { subagent_type: "Explore", model: "haiku", effort: "low" },
      { ...MAX, CLAUDE_MODEL_LADDER: "advise" },
    );
    assert.equal(denial(r), "");
    assert.match(ctx(r), /Haiku requires at least medium effort/);
  });

  test("an exhausted lookup model's replacement includes the effort floor", () => {
    const record = join(tmpdir(), "haiku-effort-exhaustion.json");
    writeFileSync(record, JSON.stringify({ haiku: { at: Date.now() } }));
    const r = spawn(
      { subagent_type: "Explore", model: "haiku", effort: "medium" },
      { ...MAX, CLAUDE_MODEL_EXHAUSTED_FILE: record },
    );
    assert.match(denial(r), /model: "sonnet", effort: "medium"/);
  });

  test("the installed settings payload starts Haiku at medium", () => {
    const settings = JSON.parse(
      readFileSync(
        join(import.meta.dirname, "..", "..", "..", "settings.json"),
        "utf8",
      ),
    );
    assert.equal(
      settings.modelSettings["claude-haiku-5-5"].effortLevel,
      "medium",
    );
  });
});

describe("availability follows the plan when nothing pins it", () => {
  test("with no pinned set, the plan's own models decide", () => {
    // Claude Code caches the models a plan adds for its /model picker; an unreadable cache keeps the safe default.
    for (const [cache, model] of [
      [
        {
          additionalModelOptionsCache: [
            { value: "claude-fable-5-2[1m]", label: "Fable" },
          ],
        },
        "fable",
      ],
      [{ additionalModelOptionsCache: [] }, "opus"],
      ["not json", "opus"],
    ]) {
      const home = mkdtempSync(join(tmpdir(), "ladder-plan-"));
      writeFileSync(
        join(home, ".claude.json"),
        typeof cache === "string" ? cache : JSON.stringify(cache),
      );
      const r = run(
        "model-ladder-gate.js",
        {
          tool_name: "Agent",
          tool_input: {
            subagent_type: "planner",
            description: "plan the batch",
          },
        },
        { ...NONE, HOME: home, CLAUDE_MODEL_AVAILABILITY: "" },
      );
      assert.match(
        ctx(r) + denial(r),
        new RegExp(`that is model: "${model}"`),
        JSON.stringify(cache),
      );
    }
  });
});
