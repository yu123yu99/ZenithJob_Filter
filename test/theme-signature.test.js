"use strict";

const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  canonicalize,
  computeManifestHash,
  signTheme,
  verifyTheme,
  loadKeyring,
  MANIFEST_HASH_FILE,
  SIGNATURE_FILE,
} = require("../src/theme-signature");

function tmpThemeDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "clawd-theme-"));
}

function mkPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const pubSpki = publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const privPkcs8 = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  return {
    pub: pubSpki,
    privPkcs8,
    pubObj: publicKey,
    privObj: privateKey,
  };
}

function writeThemeJson(dir, obj) {
  fs.writeFileSync(path.join(dir, "theme.json"), JSON.stringify(obj, null, 2), "utf8");
}

test("canonicalize sorts keys deterministically", () => {
  const a = canonicalize({ b: 1, a: 2 });
  const b = canonicalize({ a: 2, b: 1 });
  assert.strictEqual(a, b);

  const c = canonicalize({ x: [1, { q: 1, p: 2 }], y: "z" });
  assert.strictEqual(c, `{"x":[1,{"p":2,"q":1}],"y":"z"}`);

  assert.strictEqual(canonicalize(null), "null");
  assert.strictEqual(canonicalize("hi"), '"hi"');
  assert.strictEqual(canonicalize(7), "7");
  assert.strictEqual(canonicalize(true), "true");
});

test("computeManifestHash returns null for missing theme.json", () => {
  const d = tmpThemeDir();
  try {
    assert.strictEqual(computeManifestHash(d), null);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("signTheme and verifyTheme round-trip", () => {
  const d = tmpThemeDir();
  try {
    writeThemeJson(d, { name: "Round-trip", states: ["idle", "running"] });
    const pair = mkPair();
    const priv = crypto.createPrivateKey({ key: Buffer.from(pair.privPkcs8, "base64"), format: "der", type: "pkcs8" });
    const signed = signTheme(d, priv);
    assert.ok(signed.hash);
    assert.ok(signed.signatureBase64);

    const keyring = {
      "test-key": { algorithm: "ed25519", publicKey: pair.pub, comment: "self-test" },
    };
    const res = verifyTheme(d, keyring);
    assert.strictEqual(res.trusted, true);
    assert.strictEqual(res.keyId, "test-key");
    assert.strictEqual(res.reason, "ok");
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("verifyTheme returns unsigned when both files are missing", () => {
  const d = tmpThemeDir();
  try {
    writeThemeJson(d, { name: "No sig" });
    const keyring = { "x": { algorithm: "ed25519", publicKey: "AAAA" } };
    const res = verifyTheme(d, keyring);
    assert.strictEqual(res.trusted, false);
    assert.strictEqual(res.reason, "unsigned");
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("verifyTheme rejects when the manifest is tampered with", () => {
  const d = tmpThemeDir();
  try {
    writeThemeJson(d, { name: "Tampered" });
    const pair = mkPair();
    const priv = crypto.createPrivateKey({ key: Buffer.from(pair.privPkcs8, "base64"), format: "der", type: "pkcs8" });
    signTheme(d, priv);

    // Tamper after signing.
    fs.writeFileSync(path.join(d, "theme.json"),
      JSON.stringify({ name: "Tampered BUTTONED" }, null, 2), "utf8");

    const keyring = { "k": { algorithm: "ed25519", publicKey: pair.pub } };
    const res = verifyTheme(d, keyring);
    assert.strictEqual(res.trusted, false);
    assert.strictEqual(res.reason, "manifest_hash_mismatch");
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("verifyTheme returns unsigned when manifest hash exists but signature is missing", () => {
  const d = tmpThemeDir();
  try {
    writeThemeJson(d, { name: "Half signed" });
    fs.writeFileSync(path.join(d, MANIFEST_HASH_FILE),
      computeManifestHash(d), "utf8");
    const keyring = {};
    const res = verifyTheme(d, keyring);
    assert.strictEqual(res.trusted, false);
    assert.ok(
      res.reason === "unsigned" || res.reason === "signature_read_failed",
      `expected unsigned|signature_read_failed, got ${res.reason}`
    );
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("verifyTheme rejects when no keyring matches", () => {
  const d = tmpThemeDir();
  try {
    writeThemeJson(d, { name: "Wrong-key" });
    const pairA = mkPair();
    const privA = crypto.createPrivateKey({ key: Buffer.from(pairA.privPkcs8, "base64"), format: "der", type: "pkcs8" });
    signTheme(d, privA);

    const pairB = mkPair();
    const keyring = {
      "other": { algorithm: "ed25519", publicKey: pairB.pub },
    };
    const res = verifyTheme(d, keyring);
    assert.strictEqual(res.trusted, false);
    assert.strictEqual(res.reason, "signature_does_not_match_any_known_key");
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("loadKeyring filters out malformed entries", () => {
  const krPath = path.join(os.tmpdir(), `clawd-kr-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(krPath, JSON.stringify({
    good: { algorithm: "ed25519", publicKey: "AAAA" },
    missingAlg: { publicKey: "BBBB" },
    missingPub: { algorithm: "ed25519" },
    bogus: null,
    badtype: "string",
  }));
  try {
    const kr = loadKeyring(krPath);
    assert.deepStrictEqual(Object.keys(kr), ["good"]);
  } finally {
    try { fs.unlinkSync(krPath); } catch {}
  }
});

test("loadKeyring returns empty when path doesn't exist", () => {
  const kr = loadKeyring(path.join(os.tmpdir(), "does-not-exist.json"));
  assert.deepStrictEqual(kr, {});
});
