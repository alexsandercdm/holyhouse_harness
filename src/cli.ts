#!/usr/bin/env node
import {
  addMemoryEntry,
  detectRuntimeHolyHouse,
  doctorHolyHouse,
  enforceAgentContract,
  extractGateChecklist,
  forensicsHolyHouse,
  gateHolyHouse,
  initHolyHouse,
  parseMemoryType,
  parseRuntime,
  recordAutoMemoryTrigger,
  syncHolyHouse,
  statusHolyHouse
} from "./index.js";
import { readFile } from "node:fs/promises";
import path from "node:path";

async function main(argv: string[]): Promise<void> {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  if (command === "init") {
    await runInit(rest);
    return;
  }

  if (command === "doctor") {
    await runDoctor();
    return;
  }

  if (command === "status") {
    await runStatus();
    return;
  }

  if (command === "gate") {
    await runGate(rest);
    return;
  }

  if (command === "sync") {
    await runSync(rest);
    return;
  }

  if (command === "detect-runtime") {
    await runDetectRuntime();
    return;
  }

  if (command === "forensics") {
    await runForensics();
    return;
  }

  if (command === "memory") {
    await runMemory(rest);
    return;
  }

  if (command === "contract-check") {
    await runContractCheck(rest);
    return;
  }

  throw new Error(`Unknown command "${command}".`);
}

async function runInit(rest: string[]): Promise<void> {
  let runtime: ReturnType<typeof parseRuntime> | undefined;
  let force = false;

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === "--runtime" || arg === "-r") {
      const nextArg = rest[index + 1];
      if (!nextArg || nextArg.startsWith("-")) {
        throw new Error("Missing --runtime value. Use: claude, codex, cursor, windsurf, gsd2, or all.");
      }
      runtime = parseRuntime(nextArg);
      index += 1;
      continue;
    }
    if (arg.startsWith("--runtime=")) {
      runtime = parseRuntime(arg.slice("--runtime=".length));
      continue;
    }
    if (arg === "--force" || arg === "-f") {
      force = true;
      continue;
    }
    throw new Error(`Unknown option "${arg}".`);
  }

  const result = await initHolyHouse({ runtime, force });
  console.log(`HolyHouse Harness initialized for runtime: ${result.runtime}`);
  for (const write of result.writes) {
    const backup = write.backup ? ` (backup: ${write.backup})` : "";
    console.log(`- ${write.action}: ${write.path}${backup}`);
  }
}

async function runDoctor(): Promise<void> {
  const result = await doctorHolyHouse();
  console.log("HolyHouse Doctor");
  console.log(`Status: ${result.ok ? "OK" : "ATTENTION REQUIRED"}`);
  for (const check of result.checks) {
    console.log(`- ${check.ok ? "PASS" : "FAIL"} ${check.label}: ${check.detail}`);
  }
}

async function runStatus(): Promise<void> {
  const result = await statusHolyHouse();
  console.log(result.summary);
}

async function runGate(rest: string[]): Promise<void> {
  const { passAll, mode } = parseGateOptions(rest);
  if (mode !== "passive" && mode !== "enforced") {
    throw new Error("Invalid --mode. Use passive or enforced.");
  }

  const answers = passAll
    ? extractGateChecklist(await readFile(path.join(process.cwd(), ".holyhouse", "GATES.md"), "utf8"))
      .map((gate) => ({ gate, status: "PASS" as const }))
    : undefined;

  const result = await gateHolyHouse(process.cwd(), answers, mode);
  console.log("HolyHouse Gate Checklist");
  for (const answer of result.answers) {
    const reason = answer.reason ? ` - ${answer.reason}` : "";
    console.log(`- ${answer.status} ${answer.gate}${reason}`);
  }
  console.log(`Result: ${result.ok ? "PASS" : "FAIL"}`);
  if (result.memoryUpdated) {
    console.log("Failure reasons were appended to .holyhouse/MEMORY.md.");
  }
  if (!result.ok && mode === "enforced") {
    process.exitCode = 1;
  }
}

function parseGateOptions(args: string[]): { passAll: boolean; mode: string } {
  let passAll = false;
  let mode = "passive";

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--pass-all") {
      passAll = true;
      continue;
    }
    if (arg === "--mode") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error("Missing --mode value. Use passive or enforced.");
      }
      mode = value;
      index += 1;
      continue;
    }
    if (arg.startsWith("--mode=")) {
      mode = arg.slice("--mode=".length);
      continue;
    }
    throw new Error("Unknown gate option. Supported: --pass-all and --mode passive|enforced.");
  }

  return { passAll, mode };
}

async function runSync(rest: string[]): Promise<void> {
  const write = rest.includes("--write");
  if (rest.some((arg) => arg !== "--write")) {
    throw new Error("Unknown sync option. Supported: --write.");
  }
  const result = await syncHolyHouse(process.cwd(), write);
  console.log(result.report);
}

async function runForensics(): Promise<void> {
  const result = await forensicsHolyHouse();
  console.log(result.report);
}

async function runDetectRuntime(): Promise<void> {
  const result = await detectRuntimeHolyHouse(process.cwd());
  console.log(`Runtime detection written: ${result.path}`);
}

async function runMemory(rest: string[]): Promise<void> {
  const trigger = readOption(rest, "--trigger");
  if (trigger) {
    const body = readOption(rest, "--body");
    if (!body) throw new Error("Missing --body for memory trigger.");
    if (trigger !== "gate_failed" && trigger !== "test_failed" && trigger !== "correction_applied") {
      throw new Error("Invalid --trigger. Use gate_failed, test_failed, or correction_applied.");
    }
    await recordAutoMemoryTrigger(process.cwd(), trigger, body);
    console.log(`Auto-memory trigger recorded: ${trigger}`);
    return;
  }

  const type = parseMemoryType(readOption(rest, "--type"));
  const title = readOption(rest, "--title");
  const body = readOption(rest, "--body");

  if (!title) throw new Error("Missing --title for memory entry.");
  if (!body) throw new Error("Missing --body for memory entry.");

  await addMemoryEntry({ type, title, body });
  console.log(`Memory entry added: ${type} - ${title}`);
}

async function runContractCheck(rest: string[]): Promise<void> {
  const evidence = readOption(rest, "--evidence");
  const result = await enforceAgentContract({ evidence });
  if (result.ok) {
    console.log("Agent contract: PASS");
    return;
  }
  console.log("Agent contract: FAIL");
  for (const violation of result.violations) {
    console.log(`- ${violation}`);
  }
  process.exitCode = 1;
}

function readOption(args: string[], name: string): string | undefined {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === name) return args[index + 1];
    if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
  }
  return undefined;
}

function printHelp(): void {
  console.log(`holyhouse-harness

Usage:
  holyhouse-harness init [--runtime claude|codex|cursor|windsurf|gsd2|all] [--force]
  holyhouse-harness doctor
  holyhouse-harness detect-runtime
  holyhouse-harness status
  holyhouse-harness sync [--write]
  holyhouse-harness gate [--pass-all] [--mode passive|enforced]
  holyhouse-harness forensics
  holyhouse-harness memory --type TYPE --title TITLE --body BODY
  holyhouse-harness memory --trigger test_failed --body BODY
  holyhouse-harness contract-check --evidence TEXT

Examples:
  npx holyhouse-harness init
  npx holyhouse-harness init --runtime codex
  npx holyhouse-harness init --runtime all --force
  npx holyhouse-harness doctor
  npx holyhouse-harness detect-runtime
  npx holyhouse-harness status
  npx holyhouse-harness sync
  npx holyhouse-harness gate
  npx holyhouse-harness forensics
  npx holyhouse-harness memory --type HEURISTIC --title "Test first" --body "Add focused tests before refactors."
  npx holyhouse-harness memory --trigger correction_applied --body "Fixed retry handling after failed test."
`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
