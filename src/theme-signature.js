/**
 * theme-signature.js — Optional cryptographic integrity check for themes.
 *
 * First-party bundled themes are trusted by default, so this is opt-in for
 * third-party / user-installed themes. Theme authors ship:
 *
 *   themes/<id>/.signature       # base64 ed25519 signature of manifestHash
 *   themes/<id>/.manifestHash    # sha256 of theme.json (canonicalized)
 *
 * Verification flow:
 *   1. Read theme.json + canonicalize (sort keys, strip whitespace).
 *   2. sha256 → hex → must equal .manifestHash.
 *   3. Verify signature against the public key shipped in
 *      ~/.clawd/known-theme-keys.json (rotation-friendly allowlist).
 *   4. If any step fails → caller decides whether to refuse or quarantine.
 *
 * Keys are kept in a small JSON map: { <keyId>: { algorithm, publicKey, comment } }.
 *
 * This module never throws on verification failure — it returns a Result
 * object so callers can record failures to the doctor log without crashing
 * a theme-switching gesture.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MANIFEST_HASH_FILE = ".manifestHash";
const SIGNATURE_FILE = ".signature";

function canonicalize(value) {
  if (value == null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return "{" + keys
      .map((k) => JSON.stringify(k) + ":" + canonicalize(value[k]))
      .join(",") + "}";
  }
  return "null";
}

function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function readJsonSafe(p) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); }
  catch { return null; }
}

function loadKeyring(keyringPath) {
  const raw = readJsonSafe(keyringPath);
  if (!raw || typeof raw !== "object") return {};
  // Drop entries that don't look like keys.
  const out = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (entry && typeof entry === "object" &&
        typeof entry.algorithm === "string" &&
        typeof entry.publicKey === "string") {
      out[id] = entry;
    }
  }
  return out;
}

/**
 * Compute the canonical manifest hash for a theme directory.
 * Returns the hex sha256 of the canonical JSON form of theme.json.
 */
function computeManifestHash(themeDir) {
  const manifestPath = path.join(themeDir, "theme.json");
  if (!fs.existsSync(manifestPath)) return null;
  let json;
  try { json = JSON.parse(fs.readFileSync(manifestPath, "utf8")); }
  catch { return null; }
  return sha256Hex(canonicalize(json));
}

/**
 * Compute and write the .manifestHash + .signature files. Used by the
 * bundled-theme build pipeline (and by theme-author tools).
 *
 * @param {string} themeDir
 * @param {Buffer} privateKey
 */
function signTheme(themeDir, privateKey) {
  const hash = computeManifestHash(themeDir);
  if (!hash) throw new Error("Cannot read theme.json");
  fs.writeFileSync(path.join(themeDir, MANIFEST_HASH_FILE), hash, "utf8");
  const signature = crypto.sign(null, Buffer.from(hash, "hex"), privateKey);
  fs.writeFileSync(path.join(themeDir, SIGNATURE_FILE), signature.toString("base64"), "utf8");
  return { hash, signatureBase64: signature.toString("base64") };
}

/**
 * Verify a theme directory against the supplied keyring. Returns:
 *   { trusted: boolean, reason: string, hash: string|null, keyId: string|null }
 *
 * If the theme directory has no signature files, result.trusted = true
 * and reason = "unsigned" (callers may decide to refuse).
 */
function verifyTheme(themeDir, keyring) {
  const manifestHashPath = path.join(themeDir, MANIFEST_HASH_FILE);
  const signaturePath = path.join(themeDir, SIGNATURE_FILE);

  if (!fs.existsSync(manifestHashPath) || !fs.existsSync(signaturePath)) {
    return { trusted: false, reason: "unsigned", hash: null, keyId: null };
  }

  const embeddedHash = (() => {
    try { return fs.readFileSync(manifestHashPath, "utf8").trim(); }
    catch { return null; }
  })();
  if (!embeddedHash) return { trusted: false, reason: "manifest_hash_read_failed", hash: null, keyId: null };

  const live = computeManifestHash(themeDir);
  if (!live) return { trusted: false, reason: "manifest_unreadable", hash: null, keyId: null };
  if (live !== embeddedHash) {
    return { trusted: false, reason: "manifest_hash_mismatch", hash: live, keyId: null };
  }

  let signature;
  try { signature = Buffer.from(fs.readFileSync(signaturePath, "utf8").trim(), "base64"); }
  catch { return { trusted: false, reason: "signature_read_failed", hash: live, keyId: null }; }

  // Try each key in the keyring.
  for (const [keyId, entry] of Object.entries(keyring)) {
    const alg = entry.algorithm || "ed25519";
    if (alg !== "ed25519") continue;
    try {
      const pubKey = crypto.createPublicKey({
        key: Buffer.from(entry.publicKey, "base64"),
        format: "der",
        type: "spki",
      });
      const ok = crypto.verify(null, Buffer.from(live, "hex"), pubKey, signature);
      if (ok) return { trusted: true, reason: "ok", hash: live, keyId };
    } catch {}
  }

  return { trusted: false, reason: "signature_does_not_match_any_known_key", hash: live, keyId: null };
}

module.exports = {
  canonicalize,
  computeManifestHash,
  signTheme,
  verifyTheme,
  loadKeyring,
  MANIFEST_HASH_FILE,
  SIGNATURE_FILE,
};
