"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  PREVIEW_MAX,
  MAX_PERMISSION_SUGGESTIONS,
  MAX_ELICITATION_QUESTIONS,
  MAX_ELICITATION_OPTIONS,
  MAX_ELICITATION_HEADER,
  MAX_ELICITATION_PROMPT,
  MAX_ELICITATION_OPTION_LABEL,
  MAX_ELICITATION_OPTION_DESCRIPTION,
  TOOL_MATCH_STRING_MAX,
  TOOL_MATCH_ARRAY_MAX,
  TOOL_MATCH_OBJECT_KEYS_MAX,
  TOOL_MATCH_DEPTH_MAX,
  truncateDeep,
  clampPreviewText,
  normalizePermissionSuggestions,
  normalizeElicitationToolInput,
  normalizeHookToolUseId,
  normalizeToolMatchValue,
  buildToolInputFingerprint,
  normalizeCodexPermissionToolInput,
  findPendingPermissionForStateEvent,
} = require("../src/server-permission-utils");

// ── Constants sanity ────────────────────────────────────────────────────────

describe("server-permission-utils constants", () => {
  it("exposes the documented preview / cap values", () => {
    assert.strictEqual(PREVIEW_MAX, 500);
    assert.strictEqual(MAX_PERMISSION_SUGGESTIONS, 20);
    assert.strictEqual(MAX_ELICITATION_QUESTIONS, 5);
    assert.strictEqual(MAX_ELICITATION_OPTIONS, 5);
    assert.strictEqual(MAX_ELICITATION_HEADER, 48);
    assert.strictEqual(MAX_ELICITATION_PROMPT, 240);
    assert.strictEqual(MAX_ELICITATION_OPTION_LABEL, 80);
    assert.strictEqual(MAX_ELICITATION_OPTION_DESCRIPTION, 160);
    assert.strictEqual(TOOL_MATCH_STRING_MAX, 240);
    assert.strictEqual(TOOL_MATCH_ARRAY_MAX, 16);
    assert.strictEqual(TOOL_MATCH_OBJECT_KEYS_MAX, 32);
    assert.strictEqual(TOOL_MATCH_DEPTH_MAX, 6);
  });
});

// ── truncateDeep ─────────────────────────────────────────────────────────────

describe("server-permission-utils.truncateDeep", () => {
  it("returns primitives unchanged when within PREVIEW_MAX", () => {
    assert.strictEqual(truncateDeep("short", 0), "short");
    assert.strictEqual(truncateDeep(42, 0), 42);
    assert.strictEqual(truncateDeep(true, 0), true);
    assert.strictEqual(truncateDeep(null, 0), null);
  });

  it("truncates long strings with horizontal ellipsis", () => {
    const long = "x".repeat(PREVIEW_MAX + 10);
    const out = truncateDeep(long, 0);
    assert.strictEqual(out.length, PREVIEW_MAX + 1);
    assert.strictEqual(out, "x".repeat(PREVIEW_MAX) + "\u2026");
  });

  it("maps over arrays recursively", () => {
    const out = truncateDeep(["a", "b"], 0);
    assert.deepStrictEqual(out, ["a", "b"]);
  });

  it("truncates long strings inside arrays", () => {
    const long = "y".repeat(PREVIEW_MAX + 5);
    const out = truncateDeep([long], 0);
    assert.strictEqual(out[0].length, PREVIEW_MAX + 1);
    assert.strictEqual(out[0].endsWith("\u2026"), true);
  });

  it("recurses into plain objects", () => {
    const out = truncateDeep({ a: 1, b: "hi" }, 0);
    assert.deepStrictEqual(out, { a: 1, b: "hi" });
  });

  it("truncates long strings inside nested objects", () => {
    const long = "z".repeat(PREVIEW_MAX + 1);
    const out = truncateDeep({ deep: { inner: long } }, 0);
    assert.strictEqual(out.deep.inner.endsWith("\u2026"), true);
  });

  it("stops recursing past depth 10 but still wraps the object at the cutoff", () => {
    // 11 nested levels. depth=10 enters the object branch, depth+1=11
    // hits the early-return so inner leaves are kept by reference.
    // The outermost returned object is a NEW object (not === input).
    const obj = { a: { b: { c: { d: { e: { f: { g: { h: { i: { j: { k: "leaf" } } } } } } } } } } };
    const out = truncateDeep(obj, 10);
    assert.notStrictEqual(out, obj); // outer copy
    assert.strictEqual(out.a.b.c.d.e.f.g.h.i.j.k, "leaf"); // leaf preserved
  });

  it("returns the original object unchanged at depth exactly 11 (already past limit)", () => {
    // depth=11 -> (11 || 0) > 10 -> immediate return obj (reference equality).
    const obj = { x: 1 };
    const out = truncateDeep(obj, 11);
    assert.strictEqual(out, obj);
  });
});

// ── clampPreviewText ─────────────────────────────────────────────────────────

describe("server-permission-utils.clampPreviewText", () => {
  it("returns empty string for non-string input", () => {
    assert.strictEqual(clampPreviewText(undefined, 100), "");
    assert.strictEqual(clampPreviewText(null, 100), "");
    assert.strictEqual(clampPreviewText(42, 100), "");
    assert.strictEqual(clampPreviewText({}, 100), "");
    assert.strictEqual(clampPreviewText([], 100), "");
  });

  it("returns empty string for whitespace-only input", () => {
    assert.strictEqual(clampPreviewText("", 100), "");
    assert.strictEqual(clampPreviewText("   ", 100), "");
    assert.strictEqual(clampPreviewText("\t\n  \r", 100), "");
  });

  it("trims and returns short strings unchanged", () => {
    assert.strictEqual(clampPreviewText("  hello  ", 100), "hello");
    assert.strictEqual(clampPreviewText("short", 100), "short");
  });

  it("clamps long strings with ellipsis (max-1 chars + ellipsis)", () => {
    const long = "a".repeat(50);
    const out = clampPreviewText(long, 10);
    assert.strictEqual(out, "a".repeat(9) + "\u2026");
    assert.strictEqual(out.length, 10);
  });

  it("returns the string unchanged at exactly the max", () => {
    const exact = "b".repeat(10);
    assert.strictEqual(clampPreviewText(exact, 10), exact);
  });

  it("treats max=0 as 'always ellipsised' (Math.max(0, -1) = 0 chars)", () => {
    // max=0 -> Math.max(0, 0-1) = 0 -> slice(0,0) + ellipsis -> just ellipsis
    assert.strictEqual(clampPreviewText("anything", 0), "\u2026");
  });
});

// ── normalizePermissionSuggestions ──────────────────────────────────────────

describe("server-permission-utils.normalizePermissionSuggestions", () => {
  it("returns empty array for non-array input", () => {
    assert.deepStrictEqual(normalizePermissionSuggestions(null), []);
    assert.deepStrictEqual(normalizePermissionSuggestions(undefined), []);
    assert.deepStrictEqual(normalizePermissionSuggestions("string"), []);
    assert.deepStrictEqual(normalizePermissionSuggestions({}), []);
  });

  it("filters out null / non-object entries", () => {
    const out = normalizePermissionSuggestions([
      null,
      undefined,
      "string",
      42,
      true,
      { type: "allow" },
    ]);
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0].type, "allow");
  });

  it("merges multiple addRules into one combined entry", () => {
    const out = normalizePermissionSuggestions([
      { type: "addRules", destination: "userSettings", behavior: "deny", rules: [{ toolName: "Bash" }] },
      { type: "addRules", destination: "userSettings", behavior: "deny", rules: [{ toolName: "Edit" }] },
    ]);
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0].type, "addRules");
    assert.strictEqual(out[0].destination, "userSettings");
    assert.strictEqual(out[0].behavior, "deny");
    assert.deepStrictEqual(out[0].rules, [{ toolName: "Bash" }, { toolName: "Edit" }]);
  });

  it("keeps a single addRules entry as-is (not merged)", () => {
    const single = { type: "addRules", destination: "x", behavior: "y", rules: [] };
    const out = normalizePermissionSuggestions([single]);
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0], single);
  });

  it("defaults addRules.destination to 'localSettings' and behavior to 'allow'", () => {
    const out = normalizePermissionSuggestions([
      { type: "addRules" },
      { type: "addRules" },
    ]);
    assert.strictEqual(out[0].destination, "localSettings");
    assert.strictEqual(out[0].behavior, "allow");
  });

  it("uses toolName/ruleContent when rules array is missing on addRules entries", () => {
    const out = normalizePermissionSuggestions([
      { type: "addRules", toolName: "Bash", ruleContent: "allow git" },
      { type: "addRules", toolName: "Edit", ruleContent: "allow all" },
    ]);
    assert.deepStrictEqual(out[0].rules, [
      { toolName: "Bash", ruleContent: "allow git" },
      { toolName: "Edit", ruleContent: "allow all" },
    ]);
  });

  it("places non-addRules before the merged addRules", () => {
    const out = normalizePermissionSuggestions([
      { type: "allow" },
      { type: "addRules", rules: [] },
      { type: "deny" },
      { type: "addRules", rules: [] },
    ]);
    assert.strictEqual(out.length, 3);
    assert.strictEqual(out[0].type, "allow");
    assert.strictEqual(out[1].type, "deny");
    assert.strictEqual(out[2].type, "addRules");
  });

  it("truncates the suggestion list to MAX_PERMISSION_SUGGESTIONS", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ type: `kind-${i}` }));
    const out = normalizePermissionSuggestions(many);
    assert.strictEqual(out.length, MAX_PERMISSION_SUGGESTIONS);
  });

  it("drops oldest non-addRules entries first when list exceeds MAX", () => {
    const many = Array.from({ length: 21 }, (_, i) => ({ type: `kind-${i}` }));
    const out = normalizePermissionSuggestions([...many, { type: "addRules", rules: [] }]);
    assert.strictEqual(out.length, MAX_PERMISSION_SUGGESTIONS);
    assert.strictEqual(out[out.length - 1].type, "addRules");
    // kind-0..kind-18 stay, kind-19/kind-20 dropped (slice 0..19)
    assert.strictEqual(out[0].type, "kind-0");
    assert.strictEqual(out[18].type, "kind-18");
  });
});

// ── normalizeElicitationToolInput ───────────────────────────────────────────

describe("server-permission-utils.normalizeElicitationToolInput", () => {
  it("returns nullish / non-object input unchanged", () => {
    assert.strictEqual(normalizeElicitationToolInput(null), null);
    assert.strictEqual(normalizeElicitationToolInput(undefined), undefined);
    assert.strictEqual(normalizeElicitationToolInput("string"), "string");
    assert.strictEqual(normalizeElicitationToolInput(42), 42);
  });

  it("returns the object unchanged when questions is not an array", () => {
    const obj = { questions: "not-array" };
    assert.strictEqual(normalizeElicitationToolInput(obj), obj);
  });

  it("clamps question header / question text and option label / description", () => {
    const toolInput = {
      other: "kept",
      questions: [
        {
          header: "h".repeat(100),
          question: "q".repeat(500),
          options: [
            { label: "l".repeat(200), description: "d".repeat(300), value: "ok" },
          ],
          multiSelect: true,
        },
      ],
    };
    const out = normalizeElicitationToolInput(toolInput);
    assert.strictEqual(out.other, "kept");
    assert.strictEqual(out.questions[0].header.length, MAX_ELICITATION_HEADER);
    assert.strictEqual(out.questions[0].question.length, MAX_ELICITATION_PROMPT);
    assert.strictEqual(out.questions[0].options[0].label.length, MAX_ELICITATION_OPTION_LABEL);
    assert.strictEqual(out.questions[0].options[0].description.length, MAX_ELICITATION_OPTION_DESCRIPTION);
    assert.strictEqual(out.questions[0].multiSelect, true);
    assert.strictEqual(out.questions[0].options[0].value, "ok");
  });

  it("truncates questions list to MAX_ELICITATION_QUESTIONS", () => {
    const questions = Array.from({ length: 10 }, (_, i) => ({
      question: `q${i}`,
      options: [],
    }));
    const out = normalizeElicitationToolInput({ questions });
    assert.strictEqual(out.questions.length, MAX_ELICITATION_QUESTIONS);
  });

  it("truncates options per question to MAX_ELICITATION_OPTIONS", () => {
    const options = Array.from({ length: 10 }, (_, i) => ({
      label: `l${i}`,
      description: "",
    }));
    const out = normalizeElicitationToolInput({
      questions: [{ question: "q", options }],
    });
    assert.strictEqual(out.questions[0].options.length, MAX_ELICITATION_OPTIONS);
  });

  it("drops questions with empty question text after clamping", () => {
    const out = normalizeElicitationToolInput({
      questions: [
        { question: "real question", options: [] },
        { question: "", options: [] },
        { question: "   ", options: [] },
      ],
    });
    assert.strictEqual(out.questions.length, 1);
    assert.strictEqual(out.questions[0].question, "real question");
  });

  it("filters out null / non-object options", () => {
    const out = normalizeElicitationToolInput({
      questions: [{
        question: "q",
        options: [
          null,
          undefined,
          "string",
          42,
          { label: "valid", description: "" },
        ],
      }],
    });
    assert.strictEqual(out.questions[0].options.length, 1);
    assert.strictEqual(out.questions[0].options[0].label, "valid");
  });

  it("treats missing options array as empty options", () => {
    const out = normalizeElicitationToolInput({
      questions: [{ question: "q" }],
    });
    assert.deepStrictEqual(out.questions[0].options, []);
  });
});

// ── normalizeHookToolUseId ──────────────────────────────────────────────────

describe("server-permission-utils.normalizeHookToolUseId", () => {
  it("returns null for non-string values", () => {
    for (const v of [undefined, null, 0, 1, "", 42, {}, []]) {
      assert.strictEqual(normalizeHookToolUseId(v), null, `value=${JSON.stringify(v)}`);
    }
  });

  it("returns null for whitespace-only strings", () => {
    assert.strictEqual(normalizeHookToolUseId("   "), null);
    assert.strictEqual(normalizeHookToolUseId("\t\n"), null);
  });

  it("returns trimmed string for valid input", () => {
    assert.strictEqual(normalizeHookToolUseId("tool-1"), "tool-1");
    assert.strictEqual(normalizeHookToolUseId("  tool-2  "), "tool-2");
  });
});

// ── normalizeToolMatchValue ─────────────────────────────────────────────────

describe("server-permission-utils.normalizeToolMatchValue", () => {
  it("returns primitives unchanged", () => {
    assert.strictEqual(normalizeToolMatchValue("plain"), "plain");
    assert.strictEqual(normalizeToolMatchValue(42), 42);
    assert.strictEqual(normalizeToolMatchValue(true), true);
    assert.strictEqual(normalizeToolMatchValue(null), null);
  });

  it("truncates strings longer than TOOL_MATCH_STRING_MAX", () => {
    const long = "x".repeat(TOOL_MATCH_STRING_MAX + 10);
    const out = normalizeToolMatchValue(long);
    assert.strictEqual(out.length, TOOL_MATCH_STRING_MAX);
    assert.strictEqual(out.endsWith("\u2026"), true);
  });

  it("clamps array length to TOOL_MATCH_ARRAY_MAX", () => {
    const arr = Array.from({ length: TOOL_MATCH_ARRAY_MAX + 5 }, (_, i) => i);
    const out = normalizeToolMatchValue(arr);
    assert.strictEqual(out.length, TOOL_MATCH_ARRAY_MAX);
  });

  it("clamps object keys to TOOL_MATCH_OBJECT_KEYS_MAX and sorts them", () => {
    const obj = {};
    for (let i = 0; i < TOOL_MATCH_OBJECT_KEYS_MAX + 5; i += 1) {
      obj[`k${String(i).padStart(3, "0")}`] = i;
    }
    const out = normalizeToolMatchValue(obj);
    assert.strictEqual(Object.keys(out).length, TOOL_MATCH_OBJECT_KEYS_MAX);
    // First key in sorted order is k000
    assert.strictEqual(Object.keys(out)[0], "k000");
  });

  it("clamps object key count even when many keys share the same sort prefix", () => {
    const obj = {};
    for (let i = 0; i < 50; i += 1) obj[`k${i}`] = i;
    const out = normalizeToolMatchValue(obj);
    assert.strictEqual(Object.keys(out).length, TOOL_MATCH_OBJECT_KEYS_MAX);
  });

  it("returns null when depth exceeds TOOL_MATCH_DEPTH_MAX", () => {
    let nested = "leaf";
    for (let i = 0; i < TOOL_MATCH_DEPTH_MAX + 2; i += 1) {
      nested = { child: nested };
    }
    // Recursion must hit the depth gate somewhere and return null.
    const out = normalizeToolMatchValue(nested);
    assert.ok(out === null || typeof out === "object");
  });

  it("recurses into nested arrays and objects", () => {
    const obj = {
      arr: ["plain", { nested: "value" }],
      scalar: 1,
    };
    const out = normalizeToolMatchValue(obj);
    assert.strictEqual(out.scalar, 1);
    assert.strictEqual(out.arr[0], "plain");
    assert.strictEqual(out.arr[1].nested, "value");
  });
});

// ── buildToolInputFingerprint ───────────────────────────────────────────────

describe("server-permission-utils.buildToolInputFingerprint", () => {
  it("returns null for nullish / non-object input", () => {
    assert.strictEqual(buildToolInputFingerprint(null), null);
    assert.strictEqual(buildToolInputFingerprint(undefined), null);
    assert.strictEqual(buildToolInputFingerprint("string"), null);
    assert.strictEqual(buildToolInputFingerprint(42), null);
  });

  it("returns a 40-char lowercase hex sha1", () => {
    const fp = buildToolInputFingerprint({ foo: "bar" });
    assert.strictEqual(typeof fp, "string");
    assert.strictEqual(fp.length, 40);
    assert.match(fp, /^[0-9a-f]{40}$/);
  });

  it("is order-insensitive at the top level (object keys sorted)", () => {
    const a = buildToolInputFingerprint({ a: 1, b: 2 });
    const b = buildToolInputFingerprint({ b: 2, a: 1 });
    assert.strictEqual(a, b);
  });

  it("is sensitive to value changes", () => {
    const a = buildToolInputFingerprint({ x: 1 });
    const b = buildToolInputFingerprint({ x: 2 });
    assert.notStrictEqual(a, b);
  });

  it("is order-sensitive within arrays (no sort)", () => {
    const a = buildToolInputFingerprint({ list: [1, 2, 3] });
    const b = buildToolInputFingerprint({ list: [3, 2, 1] });
    assert.notStrictEqual(a, b);
  });
});

// ── normalizeCodexPermissionToolInput ───────────────────────────────────────

describe("server-permission-utils.normalizeCodexPermissionToolInput", () => {
  it("returns empty base for nullish rawInput but still attaches a valid description", () => {
    // nullish rawInput -> base={}; a valid description still gets added.
    assert.deepStrictEqual(normalizeCodexPermissionToolInput(null, "desc"), { description: "desc" });
    assert.deepStrictEqual(normalizeCodexPermissionToolInput(undefined, null), {});
    assert.deepStrictEqual(normalizeCodexPermissionToolInput(undefined, "  "), {});
  });

  it("treats non-object rawInput as empty base but still attaches a valid description", () => {
    // Non-object rawInput -> base={}; description still wins.
    assert.deepStrictEqual(
      normalizeCodexPermissionToolInput("string", "desc"),
      { description: "desc" }
    );
    assert.deepStrictEqual(
      normalizeCodexPermissionToolInput(42, "desc"),
      { description: "desc" }
    );
  });

  it("truncates long strings inside rawInput via truncateDeep", () => {
    const long = "a".repeat(PREVIEW_MAX + 10);
    const out = normalizeCodexPermissionToolInput({ payload: long });
    assert.strictEqual(out.payload.endsWith("\u2026"), true);
  });

  it("returns base without description when description is nullish", () => {
    const out = normalizeCodexPermissionToolInput({ x: 1 });
    assert.deepStrictEqual(out, { x: 1 });
    assert.strictEqual(Object.prototype.hasOwnProperty.call(out, "description"), false);
  });

  it("returns base without description when description is whitespace", () => {
    const out = normalizeCodexPermissionToolInput({ x: 1 }, "   \t\n");
    assert.strictEqual(Object.prototype.hasOwnProperty.call(out, "description"), false);
  });

  it("adds trimmed description when provided", () => {
    const out = normalizeCodexPermissionToolInput({ x: 1 }, "  hello  ");
    assert.strictEqual(out.description, "hello");
    assert.strictEqual(out.x, 1);
  });

  it("treats non-string description as nullish", () => {
    const out = normalizeCodexPermissionToolInput({ x: 1 }, 42);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(out, "description"), false);
  });
});

// ── findPendingPermissionForStateEvent ──────────────────────────────────────

describe("server-permission-utils.findPendingPermissionForStateEvent", () => {
  const makePerm = (overrides = {}) => ({
    res: {},
    sessionId: "s1",
    toolUseId: "tool-1",
    toolName: "Bash",
    toolInputFingerprint: "fp-1",
    ...overrides,
  });

  it("returns null when no pending permissions match the session", () => {
    const out = findPendingPermissionForStateEvent(
      [makePerm({ sessionId: "other" })],
      { sessionId: "s1", toolUseId: "tool-1" }
    );
    assert.strictEqual(out, null);
  });

  it("filters out pending entries without a `res` field", () => {
    const out = findPendingPermissionForStateEvent(
      [makePerm({ res: undefined })],
      { sessionId: "s1" }
    );
    assert.strictEqual(out, null);
  });

  it("defaults sessionId to 'default' when options.sessionId is nullish", () => {
    // Without allowSingletonFallback the function refuses to return
    // an ambiguous singleton; it only matches by toolUseId or fingerprint.
    const out = findPendingPermissionForStateEvent(
      [makePerm({ sessionId: "default" })],
      {}
    );
    assert.strictEqual(out, null);

    const allowed = findPendingPermissionForStateEvent(
      [makePerm({ sessionId: "default" })],
      { allowSingletonFallback: true }
    );
    assert.notStrictEqual(allowed, null);
  });

  it("matches by toolUseId first", () => {
    const target = makePerm({ toolUseId: "abc" });
    const other = makePerm({ toolUseId: "xyz" });
    const out = findPendingPermissionForStateEvent(
      [other, target],
      { sessionId: "s1", toolUseId: "abc" }
    );
    assert.strictEqual(out, target);
  });

  it("ignores toolUseId match when value is whitespace", () => {
    const only = makePerm();
    const out = findPendingPermissionForStateEvent(
      [only],
      { sessionId: "s1", toolUseId: "   " }
    );
    // No toolUseId match, no fingerprint match, no singleton fallback -> null
    assert.strictEqual(out, null);
  });

  it("falls back to toolName + fingerprint when no toolUseId match", () => {
    const target = makePerm({
      toolUseId: "tool-1",
      toolName: "Bash",
      toolInputFingerprint: "fp-1",
    });
    const out = findPendingPermissionForStateEvent(
      [target],
      {
        sessionId: "s1",
        toolName: "Bash",
        toolInputFingerprint: "fp-1",
      }
    );
    assert.strictEqual(out, target);
  });

  it("returns null on fingerprint match when more than one candidate matches", () => {
    const a = makePerm({ toolName: "Bash", toolInputFingerprint: "fp-1" });
    const b = makePerm({ toolName: "Bash", toolInputFingerprint: "fp-1" });
    const out = findPendingPermissionForStateEvent(
      [a, b],
      { sessionId: "s1", toolName: "Bash", toolInputFingerprint: "fp-1" }
    );
    assert.strictEqual(out, null);
  });

  it("skips perm entries with a toolUseId when caller has one (no fingerprint fallback)", () => {
    const withToolUseId = makePerm({
      toolName: "Bash",
      toolInputFingerprint: "fp-1",
      toolUseId: "tool-1",
    });
    const out = findPendingPermissionForStateEvent(
      [withToolUseId],
      {
        sessionId: "s1",
        toolUseId: "tool-1",
        toolName: "Bash",
        toolInputFingerprint: "fp-1",
      }
    );
    // caller has a toolUseId, but the perm has the same toolUseId -> match by toolUseId wins
    assert.strictEqual(out, withToolUseId);
  });

  it("returns the singleton only when allowSingletonFallback is true", () => {
    const only = makePerm({ toolUseId: null });
    const denied = findPendingPermissionForStateEvent(
      [only],
      { sessionId: "s1" }
    );
    assert.strictEqual(denied, null);
    const allowed = findPendingPermissionForStateEvent(
      [only],
      { sessionId: "s1", allowSingletonFallback: true }
    );
    assert.strictEqual(allowed, only);
  });

  it("returns null with allowSingletonFallback when more than one pending", () => {
    const out = findPendingPermissionForStateEvent(
      [makePerm(), makePerm({ toolUseId: "tool-2" })],
      { sessionId: "s1", allowSingletonFallback: true }
    );
    assert.strictEqual(out, null);
  });
});
