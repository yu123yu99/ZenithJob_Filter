"use strict";

const isWin = process.platform === "win32";

let _allowSetForeground = null;
let _getForegroundWindow = null;
let _setForegroundWindow = null;
let _restoreConsoleOutputCP = null;

if (isWin) {
  try {
    const koffi = require("koffi");
    const user32 = koffi.load("user32.dll");
    _allowSetForeground = user32.func("bool __stdcall AllowSetForegroundWindow(int dwProcessId)");
    _getForegroundWindow = user32.func("intptr __stdcall GetForegroundWindow()");
    _setForegroundWindow = user32.func("bool __stdcall SetForegroundWindow(intptr hWnd)");
  } catch (err) {
    console.warn("Clawd: koffi user32 FFI functions not available:", err.message);
  }
}

function allowSetForeground(pid) {
  if (typeof _allowSetForeground === "function") {
    try {
      return _allowSetForeground(pid);
    } catch (err) {
      console.warn("Clawd: AllowSetForegroundWindow failed:", err.message);
    }
  }
  return false;
}

function getForegroundWindow() {
  if (typeof _getForegroundWindow === "function") {
    try {
      return _getForegroundWindow();
    } catch (err) {
      console.warn("Clawd: GetForegroundWindow failed:", err.message);
    }
  }
  return null;
}

function setForegroundWindow(hwnd) {
  if (typeof _setForegroundWindow === "function") {
    try {
      return _setForegroundWindow(hwnd);
    } catch (err) {
      console.warn("Clawd: SetForegroundWindow failed:", err.message);
    }
  }
  return false;
}

function setupConsoleUtf8(app) {
  if (!isWin) return;
  try {
    const koffi = require("koffi");
    const kernel32 = koffi.load("kernel32.dll");
    const getConsoleOutputCP = kernel32.func("uint __stdcall GetConsoleOutputCP()");
    const setConsoleOutputCP = kernel32.func("bool __stdcall SetConsoleOutputCP(uint wCodePageID)");
    const previousOutputCP = getConsoleOutputCP();
    if (setConsoleOutputCP(65001) && previousOutputCP && previousOutputCP !== 65001) {
      let restored = false;
      _restoreConsoleOutputCP = () => {
        if (restored) return;
        restored = true;
        try { setConsoleOutputCP(previousOutputCP); } catch {}
      };
      if (app) {
        app.once("will-quit", _restoreConsoleOutputCP);
      }
      process.once("exit", _restoreConsoleOutputCP);
    }
  } catch (err) {
    console.warn("Clawd: SetConsoleOutputCP(65001) failed:", err && err.message);
  }
}

module.exports = {
  allowSetForeground,
  getForegroundWindow,
  setForegroundWindow,
  setupConsoleUtf8,
  restoreConsoleOutputCP: () => {
    if (typeof _restoreConsoleOutputCP === "function") _restoreConsoleOutputCP();
  }
};
