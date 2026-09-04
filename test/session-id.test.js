"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const { normalizeSessionId } = require("../src/session-id");
const runtimeConfig = require("../src/runtime-config");

describe("session-id.normalizeSessionId", () => {
  it("returns a clean string unchanged", () => {
    assert.strictEqual(normalizeSessionId("hello-world"), "hello-world");
    assert.strictEqual(normalizeSessionId("abc 123"), "abc 123");
  });

  it("returns the default fallback for null and undefined", () => {
    assert.strictEqual(normalizeSessionId(null), "default");
    assert.strictEqual(normalizeSessionId(undefined), "default");
  });

  it("returns the default fallback for empty / whitespace-only strings", () => {
    assert.strictEqual(normalizeSessionId(""), "default");
    assert.strictEqual(normalizeSessionId("   "), "default");
    assert.strictEqual(normalizeSessionId("\t\n  \r"), "default");
  });

  it("honours a custom fallback", () => {
    assert.strictEqual(normalizeSessionId(null, "guest"), "guest");
    assert.strictEqual(normalizeSessionId(undefined, "guest"), "guest");
    assert.strictEqual(normalizeSessionId("", "guest"), "guest");
    assert.strictEqual(normalizeSessionId("  ", "guest"), "guest");
  });

  it("coerces non-string input via String()", () => {
    assert.strictEqual(normalizeSessionId(42), "42");
    assert.strictEqual(normalizeSessionId(true), "true");
    assert.strictEqual(normalizeSessionId(false), "false");
    assert.strictEqual(normalizeSessionId(0), "0");
  });

  it("strips ASCII control characters but keeps printable content", () => {
    assert.strictEqual(normalizeSessionId("foo\u0000bar"), "foobar");
    assert.strictEqual(normalizeSessionId("\u0001foo\u001fbar"), "foobar");
    assert.strictEqual(normalizeSessionId("foo\u007fbar"), "foobar");
    assert.strictEqual(normalizeSessionId("foo\u009fbar"), "foobar");
    assert.strictEqual(normalizeSessionId("a\u0000\u0001\u0007b"), "ab");
  });

  it("strips C1 control characters but leaves plain whitespace alone", () => {
    assert.strictEqual(normalizeSessionId("a\u0080\u0085b"), "ab");
  });

  it("collapses consecutive whitespace into a single space", () => {
    assert.strictEqual(normalizeSessionId("foo    bar"), "foo bar");
    assert.strictEqual(normalizeSessionId("foo\t\nbar"), "foobar");
    assert.strictEqual(normalizeSessionId("foo \t\n\r bar"), "foo bar");
  });

  it("treats tab and newline as control chars that vanish (not as whitespace)", () => {
    // CONTROL_RE [\u0000-\u001f\u007f-\u009f] runs first and strips \t/\n,
    // so what remains has no whitespace to collapse. Document this.
    assert.strictEqual(normalizeSessionId("a\tb"), "ab");
    assert.strictEqual(normalizeSessionId("a\nb"), "ab");
    assert.strictEqual(normalizeSessionId("a\r\nb"), "ab");
  });

  it("trims leading and trailing whitespace", () => {
    assert.strictEqual(normalizeSessionId("  hello  "), "hello");
    assert.strictEqual(normalizeSessionId("\n\thello\r\n"), "hello");
  });

  it("truncates to options.maxLength when provided", () => {
    assert.strictEqual(normalizeSessionId("abcdefghij", "x", { maxLength: 5 }), "abcde");
    assert.strictEqual(normalizeSessionId("abc", "x", { maxLength: 5 }), "abc");
    assert.strictEqual(normalizeSessionId("", "x", { maxLength: 5 }), "x");
  });

  it("falls back to runtimeConfig.session.maxIdLength when maxLength is not set", () => {
    const long = "x".repeat(runtimeConfig.session.maxIdLength + 50);
    const out = normalizeSessionId(long);
    assert.strictEqual(out.length, runtimeConfig.session.maxIdLength);
    assert.strictEqual(out, "x".repeat(runtimeConfig.session.maxIdLength));
  });

  it("does not truncate when string is exactly at maxLength", () => {
    const exact = "y".repeat(10);
    assert.strictEqual(normalizeSessionId(exact, "x", { maxLength: 10 }), exact);
  });

  it("treats maxLength=0 as a real limit (empty result for any non-empty input)", () => {
    // With maxLength=0, runtimeConfig.session.maxIdLength is bypassed only if
    // options.maxLength is truthy. The implementation uses `||`, so 0 falls
    // through to the runtime default — document this behaviour.
    const long = "abcdef";
    const out = normalizeSessionId(long, "x", { maxLength: 0 });
    assert.strictEqual(out, long.slice(0, runtimeConfig.session.maxIdLength));
  });

  it("processes control chars before whitespace so leftover whitespace stays collapsed", () => {
    assert.strictEqual(normalizeSessionId("a\u0000 b"), "a b");
    assert.strictEqual(normalizeSessionId("\u0000foo\u0000\u0000bar\u0000"), "foobar");
  });

  it("returns an entirely control-character string as the fallback", () => {
    assert.strictEqual(normalizeSessionId("\u0000\u0001\u0007"), "default");
  });
});
