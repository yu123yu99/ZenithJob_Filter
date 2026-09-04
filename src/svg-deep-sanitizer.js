/**
 * svg-deep-sanitizer.js — Defense-in-depth SVG scrubber.
 *
 * The existing theme-sanitizer.js handles the obvious vectors
 * (script/iframe/event handlers/javascript: URLs). This module goes
 * deeper to cover cases that look innocuous at first glance:
 *
 *   - <foreignObject> wrapping HTML — drops the tag entirely.
 *   - <use href="…"> that points outside the current document.
 *   - <animate attributeName="onload" values="…">
 *   - CSS @import / url() pointing off-allowlist.
 *   - <image href="data:image/svg+xml;base64,…"> smuggling another doc.
 *   - CSS expressions() and behavior: properties (legacy IE).
 *   - SVG filter primitives that load external resources (feImage).
 *
 * Not a stand-alone replacement — wrap theme-sanitizer output:
 *
 *   const safe = deepSanitizeSvg(themeSanitizer.sanitizeSvg(raw));
 */

// Tags that may not appear at all in a static illustration, even if they
// "look" inert. We also drop any tag with a name starting with "fe" plus
// URL-loading behavior.
const FORBIDDEN_TAGS = new Set([
  "foreignobject",
  "script",
  "iframe",
  "object",
  "embed",
  "applet",
  "frame",
  "frameset",
  "portal",
]);

const SCRIPT_LIKE_TAG_RE = /^feimage$/i;
const ON_ATTRIBUTE_RE = /^on/i;
const CSS_EXPRESSION_RE = /(behavior\s*:|expression\s*\()/i;
const JS_PROTOCOL_RE = /^\s*(?:javascript|vbscript|livescript)\s*:/i;
const DATA_PROTOCOL_RE = /^\s*data\s*:/i;
const REMOTE_URL_RE = /^\s*(?:https?|ftp|file|sftp|telnet|gopher):/i;
const EXTERNAL_DOC_SCHEMES = /^\s*(?:data|https?|file|ftp|blob):/i;

// HREF-like attributes that may carry script-execution potential.
const URL_ATTRS = new Set([
  "href",
  "xlink:href",
  "src",
  "action",
  "formaction",
  "data",
  "background",
]);

// Computed style / filter attributes that may contain url() calls.
const CSS_URL_ATTRS = new Set([
  "style",
  "fill",
  "stroke",
  "filter",
  "clip-path",
  "mask",
  "marker-start",
  "marker-mid",
  "marker-end",
  "cursor",
  "background",
  "background-image",
]);

/**
 * Recursively strip dangerous content from an svgparser-style node tree.
 *
 * @param {object} node  Parsed DOM node (any domhandler-compatible shape).
 * @param {{allowInkscape?: boolean}} [opts]
 * @returns {string|null}  null if the root itself is rejected; the original
 *   node on success.
 */
function deepSanitize(node, opts = {}) {
  if (!node) return null;
  walk(node, opts);
  return node;
}

function walk(node, opts) {
  if (!node || !node.children) return;
  // Iterate by index so we can splice dropped children without breaking.
  for (let i = node.children.length - 1; i >= 0; i--) {
    const child = node.children[i];
    if (!child) {
      node.children.splice(i, 1);
      continue;
    }

    const isElementLike =
      child.type === "tag" ||
      child.type === "script" ||
      child.type === "style";
    if (isElementLike) {
      const tagName = (child.name || "").toLowerCase();
      if (FORBIDDEN_TAGS.has(tagName) || SCRIPT_LIKE_TAG_RE.test(tagName)) {
        node.children.splice(i, 1);
        continue;
      }

      // Animate tags must not target event-handler attributes.
      if (tagName === "animate" || tagName === "set" || tagName === "animateTransform") {
        const target = (child.attribs && child.attribs.attributeName) || "";
        if (typeof target === "string" && ON_ATTRIBUTE_RE.test(target)) {
          node.children.splice(i, 1);
          continue;
        }
      }
    }

    // Attribute scrubbing.
    scrubAttributes(child);

    // Sanitize inline <style> text — drop expressions and external CSS urls.
    if (child.children && (child.name || "").toLowerCase() === "style") {
      for (const textNode of child.children) {
        if (textNode.type === "text" && typeof textNode.data === "string") {
          textNode.data = sanitizeCss(textNode.data, opts);
        }
      }
    }

    walk(child, opts);
  }
}

function scrubAttributes(node) {
  if (!node.attribs) return;
  const keys = Object.keys(node.attribs);
  for (const key of keys) {
    const lower = key.toLowerCase();
    if (ON_ATTRIBUTE_RE.test(lower)) {
      delete node.attribs[key];
      continue;
    }
    const value = String(node.attribs[key] == null ? "" : node.attribs[key]);
    if (URL_ATTRS.has(lower) && isBadUrl(value)) {
      delete node.attribs[key];
      continue;
    }
    if (CSS_URL_ATTRS.has(lower)) {
      if (lower === "style") {
        const sanitized = sanitizeCss(value);
        if (sanitized == null || sanitized.trim() === "") delete node.attribs[key];
        else node.attribs[key] = sanitized;
      } else if (containsUnsafeUrl(value)) {
        delete node.attribs[key];
        continue;
      }
    }
  }
}

function isBadUrl(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("#")) return false;
  if (JS_PROTOCOL_RE.test(trimmed)) return true;
  // <use href="#frag"> is safe; <use href="data:…"> is not.
  if (DATA_PROTOCOL_RE.test(trimmed)) return true;
  if (REMOTE_URL_RE.test(trimmed)) return true;
  return false;
}

function containsUnsafeUrl(raw) {
  if (typeof raw !== "string" || !raw) return false;
  const matches = raw.matchAll(/url\s*\(\s*([^)]*?)\s*\)/gi);
  for (const m of matches) {
    const target = unwrapQuoted(m[1]);
    if (!target || target.startsWith("#")) continue;
    if (JS_PROTOCOL_RE.test(target) ||
        DATA_PROTOCOL_RE.test(target) ||
        REMOTE_URL_RE.test(target) ||
        EXTERNAL_DOC_SCHEMES.test(target)) return true;
  }
  return false;
}

function unwrapQuoted(v) {
  if (typeof v !== "string") return "";
  const trimmed = v.trim();
  if ((trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith("\"") && trimmed.endsWith("\""))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Strip CSS @import rules, expression()/behavior:, and external url()s.
 * Removes entire CSS that refuses to render safely.
 */
function sanitizeCss(cssText, opts = {}) {
  if (typeof cssText !== "string" || !cssText) return cssText;
  if (CSS_EXPRESSION_RE.test(cssText)) return "";
  // Remove @import entirely — extension SVG files don't need it.
  let out = cssText.replace(/@import\b[^;]*;?/gi, "");
  // Strip -ms-behavior:-style links.
  out = out.replace(/behavior\s*:\s*url\s*\([^)]*\)\s*;?/gi, "");
  // Strip url() that hits any unsafe scheme.
  out = out.replace(/url\s*\(\s*([^)]*?)\s*\)/gi, (full, target) => {
    const raw = unwrapQuoted(target);
    if (!raw || raw.startsWith("#")) return full;
    if (JS_PROTOCOL_RE.test(raw) ||
        DATA_PROTOCOL_RE.test(raw) ||
        REMOTE_URL_RE.test(raw) ||
        EXTERNAL_DOC_SCHEMES.test(raw)) return "url()";
    return full;
  });
  return out;
}

module.exports = {
  deepSanitize,
  sanitizeCss,
  isBadUrl,
  containsUnsafeUrl,
  FORBIDDEN_TAGS,
  URL_ATTRS,
  CSS_URL_ATTRS,
};
