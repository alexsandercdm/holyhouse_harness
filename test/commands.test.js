import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import {
  addMemoryEntry,
  doctorHolyHouse,
  gateHolyHouse,
  initHolyHouse,
  statusHolyHouse
} from "../dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function tempProject(t) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "holyhouse-harness-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return cwd;
}

test("doctor reports missing and healthy harness state", async (t) => {
  const cwd = await tempProject(t);
  const missing = await doctorHolyHouse(cwd);

  assert.equal(missing.ok, false);
  assert.equal(missing.checks.find((check) => check.label === ".holyhouse directory")?.ok, false);

  await initHolyHouse({ cwd, runtime: "codex", interactive: false });
  const healthy = await doctorHolyHouse(cwd);

  assert.equal(healthy.ok, true);
  assert.equal(healthy.runtime, "codex");
});

test("status summarizes state, decisions, and memory", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, runtime: "codex", interactive: false });
  await addMemoryEntry({
    cwd,
    type: "HEURISTIC",
    title: "Prefer small changes",
    body: "Keep changes focused and verified."
  });

  const status = await statusHolyHouse(cwd);

  assert.match(status.summary, /HolyHouse Project Status/);
  assert.match(status.summary, /Current goal: Not set\./);
  assert.match(status.summary, /Memory entries: 2/);
});

test("gate passes when every checklist item passes", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, runtime: "codex", interactive: false });
  const answers = [
    "Intent gate: the requested outcome is restated and understood.",
    "Context gate: relevant docs, code, state, and prior decisions were read.",
    "Plan gate: implementation steps are explicit enough to verify.",
    "Execution gate: changes are small, scoped, and reversible.",
    "Verification gate: tests, checks, or manual validation prove the result.",
    "Documentation gate: memory, decisions, state, or docs are updated when the project learned something.",
    "Handoff gate: final status includes what changed, what passed, and what remains risky."
  ].map((gate) => ({ gate, status: "PASS" }));

  const result = await gateHolyHouse(cwd, answers);

  assert.equal(result.ok, true);
  assert.equal(result.memoryUpdated, false);
});

test("gate records fail reasons in memory", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, runtime: "codex", interactive: false });

  const result = await gateHolyHouse(cwd, [
    { gate: "Intent gate: the requested outcome is restated and understood.", status: "FAIL", reason: "Goal was ambiguous." },
    { gate: "Context gate: relevant docs, code, state, and prior decisions were read.", status: "PASS" },
    { gate: "Plan gate: implementation steps are explicit enough to verify.", status: "PASS" },
    { gate: "Execution gate: changes are small, scoped, and reversible.", status: "PASS" },
    { gate: "Verification gate: tests, checks, or manual validation prove the result.", status: "PASS" },
    { gate: "Documentation gate: memory, decisions, state, or docs are updated when the project learned something.", status: "PASS" },
    { gate: "Handoff gate: final status includes what changed, what passed, and what remains risky.", status: "PASS" }
  ]);
  const memory = await readFile(path.join(cwd, ".holyhouse/MEMORY.md"), "utf8");

  assert.equal(result.ok, false);
  assert.equal(result.memoryUpdated, true);
  assert.match(memory, /GATE_ADJUSTMENT: Failed gate/);
  assert.match(memory, /Goal was ambiguous\./);
});

test("memory appends a structured entry without overwriting existing data", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, runtime: "codex", interactive: false });
  const before = await readFile(path.join(cwd, ".holyhouse/MEMORY.md"), "utf8");

  await addMemoryEntry({
    cwd,
    type: "PROJECT_RULE",
    title: "No silent rewrites",
    body: "Never overwrite user-authored project memory."
  });

  const after = await readFile(path.join(cwd, ".holyhouse/MEMORY.md"), "utf8");
  assert.ok(after.startsWith(before));
  assert.match(after, /PROJECT_RULE: No silent rewrites/);
});

test("CLI exposes doctor, status, gate, and memory commands", async (t) => {
  const cwd = await tempProject(t);
  const cli = path.resolve(__dirname, "../dist/cli.js");

  assert.equal(spawnSync(process.execPath, [cli, "init", "--runtime", "codex"], { cwd }).status, 0);

  const doctor = spawnSync(process.execPath, [cli, "doctor"], { cwd, encoding: "utf8" });
  assert.equal(doctor.status, 0);
  assert.match(doctor.stdout, /HolyHouse Doctor/);
  assert.match(doctor.stdout, /PASS runtime: codex/);

  const status = spawnSync(process.execPath, [cli, "status"], { cwd, encoding: "utf8" });
  assert.equal(status.status, 0);
  assert.match(status.stdout, /HolyHouse Project Status/);

  const gate = spawnSync(process.execPath, [cli, "gate", "--pass-all"], { cwd, encoding: "utf8" });
  assert.equal(gate.status, 0);
  assert.match(gate.stdout, /Result: PASS/);

  const memory = spawnSync(process.execPath, [
    cli,
    "memory",
    "--type",
    "DECISION",
    "--title",
    "Use operational commands",
    "--body",
    "The harness now exposes framework operations."
  ], { cwd, encoding: "utf8" });
  assert.equal(memory.status, 0);
  assert.match(memory.stdout, /Memory entry added/);

  await rm(cwd, { recursive: true, force: true });
  assert.equal(existsSync(cwd), false);
});

test("CLI gate rejects positional mode values", async (t) => {
  const cwd = await tempProject(t);
  const cli = path.resolve(__dirname, "../dist/cli.js");

  assert.equal(spawnSync(process.execPath, [cli, "init", "--runtime", "codex"], { cwd }).status, 0);

  const gate = spawnSync(process.execPath, [cli, "gate", "passive"], { cwd, encoding: "utf8" });

  assert.equal(gate.status, 1);
  assert.match(gate.stderr, /Unknown gate option/);
});
