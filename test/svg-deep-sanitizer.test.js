"use strict";

const test = require("node:test");
const assert = require("node:assert");

const { parseDocument } = require("htmlparser2");
const render = require("dom-serializer");

const {
  deepSanitize,
  sanitizeCss,
  isBadUrl,
  containsUnsafeUrl,
} = require("../src/svg-deep-sanitizer");

function doc(svg) {
  return parseDocument(svg, { xmlMode: true });
}
function out(node) {
  return render.default(node, { xmlMode: true });
}

test("deepSanitize drops foreignObject wrappers", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<foreignObject><iframe src="http://evil"></iframe></foreignObject>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(!r.includes("foreignObject"));
  assert.ok(!r.includes("iframe"));
});

test("deepSanitize strips data: URLs from hrefs", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<image href="data:image/svg+xml;base64,AAAA"/>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(!r.includes("data:image"));
});

test("deepSanitize strips javascript: hrefs", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<a href="javascript:alert(1)">x</a>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(!r.includes("javascript:"));
});

test("deepSanitize rejects animate targeting event-handler attribute", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<animate attributeName="onclick" values="alert(1)"/>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(!r.includes("attributeName"));
});

test("deepSanitize drops feImage tags", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<filter><feImage xlink:href="http://evil/x.png"/></filter>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(!r.toLowerCase().includes("feimage"));
});

test("deepSanitize scrubs inline style CSS: @import, expression(), behavior:", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<style>behavior: url(bad.css); @import "http://e/x.css"; .x{expression(alert(1))}</style>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(!r.toLowerCase().includes("@import"));
  assert.ok(!r.toLowerCase().includes("expression("));
  assert.ok(!r.toLowerCase().includes("behavior:"));
});

test("deepSanitize removes unsafe url() inside attribute CSS values", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<rect fill="url(data:image/png;base64,XXX)"/>' +
    '<rect stroke="url(http://evil/x.png)"/>' +
    '<rect filter="url(#local)"/>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(!r.includes("data:image"));
  assert.ok(!r.includes("http://evil"));
  assert.ok(r.includes("#local"));
});

test("deepSanitize preserves same-document fragment references", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<a xlink:href="#frag"><text>link</text></a>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(r.includes("#frag"));
});

test("deepSanitize strips any on* event handler attributes", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<g onclick="x" onmouseover="y" onload="z">hi</g>' +
    '</svg>';
  const d = doc(svg);
  deepSanitize(d);
  const r = out(d);
  assert.ok(!r.includes("onclick"));
  assert.ok(!r.includes("onmouseover"));
  assert.ok(!r.includes("onload"));
});

test("isBadUrl recognizes all bad schemes", () => {
  assert.strictEqual(isBadUrl("#frag"), false);
  assert.strictEqual(isBadUrl(""), false);
  assert.strictEqual(isBadUrl("  "), false);
  assert.strictEqual(isBadUrl("javascript:alert(1)"), true);
  assert.strictEqual(isBadUrl("data:image/png;base64,XXX"), true);
  assert.strictEqual(isBadUrl("https://evil/x"), true);
  assert.strictEqual(isBadUrl("file:///etc/passwd"), true);
  assert.strictEqual(isBadUrl("ftp://x/y"), true);
  assert.strictEqual(isBadUrl("relative.png"), false);
});

test("containsUnsafeUrl inspects CSS url() values", () => {
  assert.strictEqual(containsUnsafeUrl(""), false);
  assert.strictEqual(containsUnsafeUrl("background:url(#local)"), false);
  assert.strictEqual(containsUnsafeUrl("background:url(icons/x.png)"), false);
  assert.strictEqual(containsUnsafeUrl("background:url(http://e/x.png)"), true);
  assert.strictEqual(containsUnsafeUrl("background:url(data:image/png;XXXX)"), true);
  assert.strictEqual(containsUnsafeUrl('background:url("data:image/png;XXXX")'), true);
});

test("sanitizeCss removes @import and expression() and bad url()", () => {
  assert.strictEqual(
    sanitizeCss("@import 'http://e/x.css'; body{}"),
    " body{}"
  );
  assert.strictEqual(sanitizeCss("behavior: url(bad.css)"), "");
  assert.strictEqual(sanitizeCss("body{}"), "body{}");

  // url() replacement to empty
  const got = sanitizeCss("a{background:url(http://e/x.png)}b{color:red}");
  assert.ok(got.includes("url()"));
  assert.ok(!got.includes("http://e"));
});
