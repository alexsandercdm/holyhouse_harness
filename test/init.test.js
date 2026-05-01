import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { initHolyHouse } from "../dist/index.js";

async function tempProject(t) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "holyhouse-harness-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return cwd;
}

test("init local creates the base HolyHouse directory", async (t) => {
  const cwd = await tempProject(t);
  const result = await initHolyHouse({ cwd, runtime: "all", interactive: false });

  assert.equal(result.runtime, "all");
  assert.ok(existsSync(path.join(cwd, ".holyhouse/HARNESS.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/GATES.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/MEMORY.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/DECISIONS.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/STATE.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/AGENT_CONTRACT.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/RUNTIME.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/skills/planner.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/skills/executor.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/skills/reviewer.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/skills/gatekeeper.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/skills/memory-writer.md")));
});

test("runtime claude creates Claude adapter and contract loader", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, runtime: "claude", interactive: false });

  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/claude.md")));
  assert.ok(existsSync(path.join(cwd, "CLAUDE.md")));
  assert.equal(existsSync(path.join(cwd, "AGENTS.md")), false);
});

test("runtime codex creates Codex adapter and contract loader", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, runtime: "codex", interactive: false });

  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/codex.md")));
  assert.ok(existsSync(path.join(cwd, "AGENTS.md")));
  assert.equal(existsSync(path.join(cwd, "CLAUDE.md")), false);
});

test("mode all creates every runtime integration", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, runtime: "all", interactive: false });

  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/claude.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/codex.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/cursor.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/windsurf.md")));
  assert.ok(existsSync(path.join(cwd, ".holyhouse/adapters/gsd2.md")));
  assert.ok(existsSync(path.join(cwd, "CLAUDE.md")));
  assert.ok(existsSync(path.join(cwd, "AGENTS.md")));
  assert.ok(existsSync(path.join(cwd, ".cursor/rules/holyhouse.mdc")));
});

test("init is idempotent and backs up changed files", async (t) => {
  const cwd = await tempProject(t);
  await initHolyHouse({ cwd, runtime: "codex", interactive: false });
  const second = await initHolyHouse({ cwd, runtime: "codex", interactive: false });

  assert.ok(second.writes.every((write) => write.action === "unchanged"));
  assert.equal(existsSync(path.join(cwd, ".holyhouse/MEMORY.md.bak")), false);

  await writeFile(path.join(cwd, ".holyhouse/MEMORY.md"), "# User memory\n", "utf8");
  const third = await initHolyHouse({ cwd, runtime: "codex", interactive: false });
  const memoryWrite = third.writes.find((write) => write.path === ".holyhouse/MEMORY.md");
  const updated = await readFile(path.join(cwd, ".holyhouse/MEMORY.md"), "utf8");

  assert.equal(memoryWrite?.action, "updated");
  assert.ok(existsSync(path.join(cwd, ".holyhouse/MEMORY.md.bak")));
  assert.match(updated, /# Memory/);
});
