const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const os = require("os");
const http = require("http");
const { exec } = require("child_process");
const { registerQoderHooks } = require("../hooks/qoder-install");
const { sendHookEvent } = require("../hooks/qoder-hook");

const SERVER_PORTS = [23333, 23334, 23335, 23336, 23337];

function getFreeClawdPort() {
  return new Promise((resolve, reject) => {
    let index = 0;
    const tryNext = () => {
      if (index >= SERVER_PORTS.length) {
        reject(new Error("All Clawd ports (23333-23337) are in use. Cannot run smoke test."));
        return;
      }
      const port = SERVER_PORTS[index++];
      const server = http.createServer();
      server.listen(port, "127.0.0.1", () => {
        server.close(() => resolve(port));
      });
      server.on("error", () => {
        tryNext();
      });
    };
    tryNext();
  });
}

describe("Qoder hook Windows/POSIX smoke test", () => {
  it("executes the registered Qoder hook and sends correctly to mock HTTP server", async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "clawd-smoke-home-"));
    const qoderDir = path.join(tmpHome, ".qoder");
    fs.mkdirSync(qoderDir, { recursive: true });

    const clawdDir = path.join(tmpHome, ".clawd");
    fs.mkdirSync(clawdDir, { recursive: true });

    // 1. Start a mock HTTP server on a valid Clawd port (23333-23337)
    const mockPort = await getFreeClawdPort();
    const receivedRequests = [];
    const mockServer = http.createServer((req, res) => {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        receivedRequests.push({
          url: req.url,
          method: req.method,
          headers: req.headers,
          body: body ? JSON.parse(body) : null
        });
        res.setHeader("x-clawd-server", "clawd-on-desk");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "clawd-on-desk" }));
      });
    });

    await new Promise((resolve) => mockServer.listen(mockPort, "127.0.0.1", resolve));

    try {
      // 2. Write custom runtime.json to route Qoder posts to our mock port
      const runtimeJsonPath = path.join(clawdDir, "runtime.json");
      fs.writeFileSync(runtimeJsonPath, JSON.stringify({
        app: "clawd-on-desk",
        port: mockPort
      }), "utf8");

      // 3. Register Qoder hooks
      const settingsPath = path.join(qoderDir, "settings.json");
      fs.writeFileSync(settingsPath, "{}", "utf8");

      // Resolve a safe local node binary
      const nodeBin = process.execPath;

      registerQoderHooks({
        silent: true,
        settingsPath,
        nodeBin,
        homeDir: tmpHome,
        platform: process.platform
      });

      const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
      assert.ok(settings.hooks && settings.hooks.PreToolUse, "PreToolUse hooks should be registered");

      // 4. Retrieve the registered command for PreToolUse
      const entry = settings.hooks.PreToolUse[0];
      const command = entry.hooks[0].command;
      assert.ok(command, "registered hook command must exist");

      // 5. Test direct post first (within current node context) to ensure mock server is reachable
      const directResult = await sendHookEvent(
        { hook_event_name: "PreToolUse", session_id: "direct-123" },
        undefined,
        {
          env: { CLAWD_REMOTE: "1", USERPROFILE: tmpHome, HOME: tmpHome },
          resolvePid: () => ({ stablePid: 99 }),
          postState: (body, opts, cb) => {
            const config = { preferredPort: mockPort, runtimePort: mockPort, env: { CLAWD_REMOTE: "1" } };
            require("../hooks/server-config").postStateToRunningServer(body, config, cb);
          }
        }
      );
      assert.strictEqual(directResult.posted, true, "direct post to mock server failed");
      assert.strictEqual(receivedRequests.length, 1);
      assert.strictEqual(receivedRequests[0].body.session_id, "qoder:direct-123");
      receivedRequests.length = 0; // reset

      // 6. Execute hook via shell. Pass mock payload to stdin.
      // Use CLAWD_REMOTE: "1" to set state post timeout to 5000ms.
      const payload = {
        session_id: "smoke-sess-123",
        hook_event_name: "PreToolUse",
        tool_name: "test_tool",
        tool_use_id: "use-456",
        tool_input: { code: "console.log(123)" },
        cwd: "/tmp/project"
      };

      const env = {
        ...process.env,
        HOME: tmpHome,
        USERPROFILE: tmpHome,
        CLAWD_REMOTE: "1"
      };

      let childStderr = "";
      const stdout = await new Promise((resolve, reject) => {
        const child = exec(command, { env }, (err, stdout, stderr) => {
          childStderr = stderr;
          if (err) {
            reject(new Error(`Execution failed: ${err.message}. Stderr: ${stderr}`));
          } else {
            resolve(stdout);
          }
        });
        child.stdin.write(JSON.stringify(payload) + "\n");
        child.stdin.end();
      });

      // Verify stdout is {} (Qoder's native bypass code)
      assert.strictEqual(stdout.trim(), "{}");

      // Verify the mock server received the state payload from the child process
      if (receivedRequests.length !== 1) {
        console.error("Child Process Stderr Output:\n", childStderr);
        console.error("Received Requests Details:\n", JSON.stringify(receivedRequests, null, 2));
      }
      assert.strictEqual(receivedRequests.length, 1, `Mock server did not receive request. Stderr: ${childStderr}`);
      const post = receivedRequests[0];
      assert.strictEqual(post.url, "/state");
      assert.strictEqual(post.method, "POST");
      assert.strictEqual(post.body.agent_id, "qoder");
      assert.strictEqual(post.body.state, "working");
      assert.strictEqual(post.body.event, "PreToolUse");
      assert.strictEqual(post.body.session_id, "qoder:smoke-sess-123");
      assert.strictEqual(post.body.tool_name, "test_tool");
      assert.strictEqual(post.body.tool_use_id, "use-456");

    } finally {
      // Cleanup
      await new Promise((resolve) => mockServer.close(resolve));
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});
