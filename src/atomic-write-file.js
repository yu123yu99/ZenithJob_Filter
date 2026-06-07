"use strict";

const fs = require("node:fs");
const path = require("node:path");

let tempCounter = 0;

function atomicWriteFileSync(filePath, data, options = {}) {
  const fsApi = options.fsApi || fs;
  const encoding = options.encoding || "utf8";
  const mode = options.mode === undefined ? 0o600 : options.mode;
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const tempPath = path.join(
    dir,
    `.${base}.${process.pid}.${Date.now()}.${tempCounter++}.tmp`
  );

  fsApi.mkdirSync(dir, { recursive: true });
  try {
    fsApi.writeFileSync(tempPath, data, { encoding, mode });
    if (typeof fsApi.openSync === "function" && typeof fsApi.fsyncSync === "function") {
      let fd = null;
      try {
        fd = fsApi.openSync(tempPath, "r+");
        fsApi.fsyncSync(fd);
      } finally {
        if (fd !== null && typeof fsApi.closeSync === "function") fsApi.closeSync(fd);
      }
    }
    fsApi.renameSync(tempPath, filePath);
    if (process.platform !== "win32" && typeof fsApi.chmodSync === "function") {
      fsApi.chmodSync(filePath, mode);
    }
  } catch (err) {
    try { fsApi.unlinkSync(tempPath); } catch {}
    throw err;
  }
}

module.exports = { atomicWriteFileSync };
