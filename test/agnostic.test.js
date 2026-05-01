import test from "node:test";
import assert from "node:assert/strict";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import {
  addMemoryEntry,
  detectRuntime,
  detectRuntimeHolyHouse,
  enforceAgentContract,
  extractGateChecklist,
  forensicsHolyHouse,
  gateHolyHouse,
  initHolyHouse
} from "../dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function tempProject(t) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "holyhouse-harness-agnostic-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return cwd;
}

test("init in empty project creates agnostic core and all runtime integrations", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, interactive: false });

  assert.ok(existsSync(path.join(cwd, ".holyhouse/HARNESS.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/GATES.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/MEMORY.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/DECISIONS.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/STATE.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/AGENT_CONTRACT.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/RUNTIME.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/gsd2.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/claude.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/codex.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/cursor.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/windsurf.md")));
  assert.ok(existsSync(path.join(cwd, "CLAUDE.md")));
  assert.ok(existsSync(path.join(cwd, "AGENTS.md")));
});

test("init detects Claude project without creating Claude dependency", async (t) => {
  const cwd = await tempProject(t);
  await writeFile(path.join(cwd, "CLAUDE.md"), "# Existing Claude instructions\n", "utf8");
  await initHolyHouse({ cwd, interactive: false });

  const runtime = await readFile(path.join(cwd, ".holyhouse/RUNTIME.md"), "utf8");
  const claude = await readFile(path.join(cwd, "CLAUDE.md"), "utf8");

  assert.match(runtime, /detected: "claude"/);
  assert.match(claude, /Existing Claude instructions/);
  assert.match(claude, /HolyHouse agent contract is mandatory/);
});

test("init detects Codex project without creating Codex dependency", async (t) => {
  const cwd = await tempProject(t);
  await writeFile(path.join(cwd, "AGENTS.md"), "# Existing Codex instructions\n", "utf8");
  await initHolyHouse({ cwd, interactive: false });

  const runtime = await readFile(path.join(cwd, ".holyhouse/RUNTIME.md"), "utf8");
  const agents = await readFile(path.join(cwd, "AGENTS.md"), "utf8");

  assert.match(runtime, /detected: "codex"/);
  assert.match(agents, /Existing Codex instructions/);
  assert.match(agents, /HolyHouse agent contract is mandatory/);
});

test("init detects .gsd presence without executing or writing GSD files", async (t) => {
  const cwd = await tempProject(t);
  await mkdir(path.join(cwd, ".gsd"), { recursive: true });
  await initHolyHouse({ cwd, interactive: false });

  const runtime = await readFile(path.join(cwd, ".holyhouse/RUNTIME.md"), "utf8");

  assert.match(runtime, /detected: "gsd2"/);
  assert.equal(existsSync(path.join(cwd, ".gsd/KNOWLEDGE.md")), false);
});

test("detect-runtime writes current runtime report", async (t) => {
  const cwd = await tempProject(t);
  await mkdir(path.join(cwd, ".cursor"), { recursive: true });
  await initHolyHouse({ cwd, interactive: false });
  await rm(path.join(cwd, ".holyhouse/RUNTIME.md"));

  const result = await detectRuntimeHolyHouse(cwd);
  const runtime = await readFile(path.join(cwd, ".holyhouse/RUNTIME.md"), "utf8");

  assert.equal(result.action, "created");
  assert.equal(detectRuntime(cwd), "cursor");
  assert.match(runtime, /detected: "cursor"/);
  assert.match(runtime, /mode: "agnostic"/);
});

test("detect-runtime picks the first priority runtime when multiple are present", async (t) => {
  const cwd = await tempProject(t);
  await writeFile(path.join(cwd, "CLAUDE.md"), "# Claude\n", "utf8");
  await writeFile(path.join(cwd, "AGENTS.md"), "# Codex\n", "utf8");

  assert.equal(detectRuntime(cwd), "claude");
});

test("gate PASS succeeds", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, interactive: false });
  const gates = extractGateChecklist(await readFile(path.join(cwd, ".holyhouse/GATES.md"), "utf8"));
  const result = await gateHolyHouse(cwd, gates.map((gate) => ({ gate, status: "PASS" })));

  assert.equal(result.ok, true);
  assert.equal(result.memoryUpdated, false);
});

test("gate FAIL writes MEMORY", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, interactive: false });
  const gates = extractGateChecklist(await readFile(path.join(cwd, ".holyhouse/GATES.md"), "utf8"));
  const answers = gates.map((gate, index) => ({
    gate,
    status: index === 0 ? "FAIL" : "PASS",
    reason: index === 0 ? "Intent was not clear." : undefined
  }));

  const result = await gateHolyHouse(cwd, answers);
  const memory = await readFile(path.join(cwd, ".holyhouse/MEMORY.md"), "utf8");

  assert.equal(result.ok, false);
  assert.match(memory, /GATE_ADJUSTMENT: Failed gate/);
  assert.match(memory, /Intent was not clear\./);
});

test("DECISION memory entry also writes DECISIONS", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, interactive: false });

  await addMemoryEntry({ cwd, type: "DECISION", title: "Use contract checks", body: "Completion requires evidence." });
  const decisions = await readFile(path.join(cwd, ".holyhouse/DECISIONS.md"), "utf8");

  assert.match(decisions, /Use contract checks/);
  assert.match(decisions, /Completion requires evidence/);
});

test("repeated error pattern generates HEURISTIC", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, interactive: false });

  await addMemoryEntry({ cwd, type: "ERROR_PATTERN", title: "Flaky verification", body: "The verification failed once." });
  await addMemoryEntry({ cwd, type: "ERROR_PATTERN", title: "Flaky verification", body: "The verification failed again." });
  const memory = await readFile(path.join(cwd, ".holyhouse/MEMORY.md"), "utf8");

  assert.match(memory, /HEURISTIC: Repeated error: Flaky verification/);
});

test("agent contract blocks completion without evidence", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, interactive: false });

  const result = await enforceAgentContract({ cwd });

  assert.equal(result.ok, false);
  assert.ok(result.violations.some((violation) => violation.includes("verification evidence")));
});

test("forensics reports inconsistent data", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, interactive: false });
  await addMemoryEntry({ cwd, type: "ERROR_PATTERN", title: "Skipped verification", body: "Verification was skipped." });
  await addMemoryEntry({ cwd, type: "ERROR_PATTERN", title: "Skipped verification", body: "Verification was skipped again." });
  await appendFile(path.join(cwd, ".holyhouse/STATE.md"), "\n## Current Goal\n\n- Launch billing\n", "utf8");
  await appendFile(path.join(cwd, ".holyhouse/DECISIONS.md"), "\n## Keep API stable\n\n- Decision: Preserve API.\n\n## Keep API stable\n\n- Decision: Duplicate.\n", "utf8");

  const result = await forensicsHolyHouse(cwd);

  assert.match(result.report, /HolyHouse Forensics/);
  assert.ok(result.findings.some((finding) => finding.includes("Repeated HolyHouse memory")));
  assert.ok(result.findings.some((finding) => finding.includes("Potentially inconsistent repeated decisions")));
  assert.ok(result.findings.some((finding) => finding.includes("Possible drift between STATE and memory")));
});

test("CLI detect-runtime and enforced gate work offline", async (t) => {
  const cwd = await tempProject(t);
  const cli = path.resolve(__dirname, "../dist/cli.js");
  assert.equal(spawnSync(process.execPath, [cli, "init"], { cwd }).status, 0);

  const detect = spawnSync(process.execPath, [cli, "detect-runtime"], { cwd, encoding: "utf8" });
  assert.equal(detect.status, 0);
  assert.match(detect.stdout, /Runtime detection written/);

  const child = spawnSync(process.execPath, [cli, "gate", "--mode", "enforced"], {
    cwd,
    input: "FAIL\nIntent failed\nPASS\nPASS\nPASS\nPASS\nPASS\nPASS\n",
    encoding: "utf8"
  });

  assert.equal(child.status, 1);
  assert.match(child.stdout, /Result: FAIL/);
});
