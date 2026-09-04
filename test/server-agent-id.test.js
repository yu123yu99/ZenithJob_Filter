"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  DEFAULT_HOOK_AGENT_ID,
  HOOK_SOURCE_AGENT_IDS,
  resolveHookAgentId,
} = require("../src/server-agent-id");

// ── Constants sanity ────────────────────────────────────────────────────────

describe("server-agent-id constants", () => {
  it("exposes the documented default agent id and source map", () => {
    assert.strictEqual(DEFAULT_HOOK_AGENT_ID, "claude-code");
    assert.ok(HOOK_SOURCE_AGENT_IDS instanceof Map);
    assert.strictEqual(HOOK_SOURCE_AGENT_IDS.get("codex-official"), "codex");
    assert.strictEqual(HOOK_SOURCE_AGENT_IDS.get("openclaw-plugin"), "openclaw");
  });
});

// ── resolveHookAgentId ───────────────────────────────────────────────────────

describe("server-agent-id.resolveHookAgentId", () => {
  it("returns the explicit agent_id when present", () => {
    const out = resolveHookAgentId({ agent_id: "custom-agent" });
    assert.deepStrictEqual(out, {
      agentId: "custom-agent",
      source: "explicit",
      defaulted: false,
    });
  });

  it("trims whitespace from explicit agent_id", () => {
    const out = resolveHookAgentId({ agent_id: "  custom-agent  " });
    assert.strictEqual(out.agentId, "custom-agent");
    assert.strictEqual(out.source, "explicit");
  });

  it("ignores empty / whitespace-only agent_id and falls through", () => {
    const out = resolveHookAgentId({ agent_id: "   " });
    assert.strictEqual(out.source, "default");
    assert.strictEqual(out.defaulted, true);
  });

  it("ignores non-string agent_id and falls through", () => {
    for (const bad of [null, undefined, 0, 42, {}, []]) {
      const out = resolveHookAgentId({ agent_id: bad });
      assert.strictEqual(out.source, "default", `agent_id=${JSON.stringify(bad)}`);
    }
  });

  it("maps known hook_source values to their canonical agent ids", () => {
    const cases = [
      ["antigravity-hook", "antigravity-cli"],
      ["codex-official", "codex"],
      ["copilot-hook", "copilot-cli"],
      ["opencode-plugin", "opencode"],
      ["openclaw-plugin", "openclaw"],
      ["pi-extension", "pi"],
    ];
    for (const [hookSource, expectedAgentId] of cases) {
      const out = resolveHookAgentId({ hook_source: hookSource });
      assert.strictEqual(out.agentId, expectedAgentId);
      assert.strictEqual(out.source, "hook-source");
      assert.strictEqual(out.defaulted, false);
    }
  });

  it("falls back to DEFAULT_HOOK_AGENT_ID for unknown hook_source", () => {
    const out = resolveHookAgentId({ hook_source: "unknown-source" });
    assert.deepStrictEqual(out, {
      agentId: DEFAULT_HOOK_AGENT_ID,
      source: "default",
      defaulted: true,
    });
  });

  it("prefers explicit agent_id over hook_source mapping", () => {
    const out = resolveHookAgentId({
      agent_id: "explicit-wins",
      hook_source: "codex-official",
    });
    assert.strictEqual(out.agentId, "explicit-wins");
    assert.strictEqual(out.source, "explicit");
  });

  it("returns the default for nullish / empty data", () => {
    for (const bad of [null, undefined, {}]) {
      const out = resolveHookAgentId(bad);
      assert.deepStrictEqual(out, {
        agentId: DEFAULT_HOOK_AGENT_ID,
        source: "default",
        defaulted: true,
      });
    }
  });
});
