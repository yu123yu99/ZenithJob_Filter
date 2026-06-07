#!/usr/bin/env node
"use strict";

const { cleanupIntegrations } = require("./cleanup-integrations.js");

try {
  console.log("Uninstalling all Clawd integration hooks...");
  const result = cleanupIntegrations({ silent: false, backup: true });

  console.log(`Clawd integration cleanup -> ${result.homeDir}`);
  for (const agent of result.agents) {
    const suffix = agent.error ? ` (${agent.error})` : "";
    console.log(`  ${agent.displayName}: ${agent.status}, removed=${agent.removed}${suffix}`);
    for (const warning of agent.warnings || []) {
      console.log(`    warning: ${warning}`);
    }
  }
  const summary = result.summary;
  console.log(
    `Summary: affected=${summary.agentsAffected}, removed=${summary.entriesRemoved}, skipped=${summary.skipped}, failed=${summary.failed}`
  );

  if (summary.failed > 0) {
    process.exitCode = 1;
  } else {
    console.log("Global Clawd hooks uninstall complete successfully.");
  }
} catch (err) {
  console.error("Global Clawd hooks uninstall failed:", err && err.message ? err.message : err);
  process.exit(1);
}
