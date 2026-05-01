import { existsSync, readFileSync } from "node:fs";
import { appendFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import path from "node:path";

export const RUNTIMES = ["claude", "codex", "cursor", "windsurf", "gsd2", "all"] as const;
export type Runtime = (typeof RUNTIMES)[number];
export type DetectedRuntime = "gsd2" | "claude" | "codex" | "cursor" | "unknown";

export interface InitOptions {
  cwd?: string;
  runtime?: Runtime;
  force?: boolean;
  interactive?: boolean;
}

export interface WriteResult {
  path: string;
  action: "created" | "updated" | "unchanged";
  backup?: string;
}

export interface InitResult {
  runtime: Runtime;
  writes: WriteResult[];
}

export const MEMORY_TYPES = ["ERROR_PATTERN", "DECISION", "HEURISTIC", "PROJECT_RULE", "GATE_ADJUSTMENT"] as const;
export type MemoryType = (typeof MEMORY_TYPES)[number];
export type GateStatus = "PASS" | "FAIL";
export type HarnessMode = "passive" | "enforced";

export interface DoctorResult {
  ok: boolean;
  runtime: DetectedRuntime;
  checks: Array<{ label: string; ok: boolean; detail: string }>;
}

export interface ProjectStatusResult {
  state: string;
  decisions: string;
  memory: string;
  summary: string;
}

export interface GateAnswer {
  gate: string;
  status: GateStatus;
  reason?: string;
}

export interface GateResult {
  ok: boolean;
  answers: GateAnswer[];
  memoryUpdated: boolean;
}

export interface AddMemoryOptions {
  cwd?: string;
  type: MemoryType;
  title: string;
  body: string;
  auto?: boolean;
}

export interface ContractEnforcementOptions {
  cwd?: string;
  evidence?: string;
  decisionUpdated?: boolean;
  memoryUpdated?: boolean;
}

export interface ContractEnforcementResult {
  ok: boolean;
  violations: string[];
}

export interface SyncResult {
  runtime: DetectedRuntime;
  wrote: boolean;
  divergences: string[];
  notes: string[];
  writes: string[];
  report: string;
}

export interface ForensicsResult {
  report: string;
  findings: string[];
  recommendations: string[];
}

const GENERATED_MARKER_START = "<!-- HOLYHOUSE HARNESS:START -->";
const GENERATED_MARKER_END = "<!-- HOLYHOUSE HARNESS:END -->";
const REQUIRED_HOLYHOUSE_FILES = ["HARNESS.md", "GATES.md", "MEMORY.md", "DECISIONS.md", "STATE.md", "AGENT_CONTRACT.md", "RUNTIME.md"] as const;
const REQUIRED_SKILL_FILES = ["planner.md", "executor.md", "reviewer.md", "gatekeeper.md", "memory-writer.md"] as const;
const RUNTIME_NOTES = "runtime detectado automaticamente";

export async function initHolyHouse(options: InitOptions = {}): Promise<InitResult> {
  const cwd = options.cwd ?? process.cwd();
  const requestedRuntime = options.runtime;
  const runtime = requestedRuntime ?? await resolveRuntime(cwd, options.interactive ?? false);
  const writes: WriteResult[] = [];

  for (const file of holyHouseFiles()) {
    writes.push(await writeManagedFile(cwd, file.path, file.content, options.force));
  }

  for (const file of adapterFiles()) {
    writes.push(await writeManagedFile(cwd, file.path, file.content, options.force));
  }

  for (const file of runtimeContractFiles(cwd, runtime)) {
    writes.push(await writeManagedFile(cwd, file.path, file.content, options.force));
  }
  writes.push(await detectRuntimeHolyHouse(cwd, options.force));

  return { runtime, writes };
}

export function parseRuntime(value: string | undefined): Runtime | undefined {
  if (!value) return undefined;
  if (RUNTIMES.includes(value as Runtime)) return value as Runtime;
  throw new Error(`Invalid runtime "${value}". Use one of: ${RUNTIMES.join(", ")}.`);
}

export function parseMemoryType(value: string | undefined): MemoryType {
  if (value && MEMORY_TYPES.includes(value as MemoryType)) return value as MemoryType;
  throw new Error(`Invalid memory type "${value ?? ""}". Use one of: ${MEMORY_TYPES.join(", ")}.`);
}

export async function doctorHolyHouse(cwd = process.cwd()): Promise<DoctorResult> {
  const checks: DoctorResult["checks"] = [];
  const holyhouseDir = path.join(cwd, ".holyhouse");
  const runtime = detectRuntime(cwd);
  const holyhouseDirExists = existsSync(holyhouseDir);

  checks.push({
    label: ".holyhouse directory",
    ok: holyhouseDirExists,
    detail: holyhouseDirExists ? "found" : "missing"
  });

  for (const file of REQUIRED_HOLYHOUSE_FILES) {
    const filePath = path.join(holyhouseDir, file);
    checks.push({
      label: `.holyhouse/${file}`,
      ok: existsSync(filePath),
      detail: existsSync(filePath) ? "found" : "missing"
    });
  }

  for (const file of REQUIRED_SKILL_FILES) {
    const filePath = path.join(holyhouseDir, "skills", file);
    checks.push({
      label: `.holyhouse/skills/${file}`,
      ok: existsSync(filePath),
      detail: existsSync(filePath) ? "found" : "missing"
    });
  }

  checks.push({
    label: "runtime",
    ok: true,
    detail: runtime
  });

  return {
    ok: checks.every((check) => check.ok),
    runtime,
    checks
  };
}

export async function statusHolyHouse(cwd = process.cwd()): Promise<ProjectStatusResult> {
  const state = await readRequiredHolyHouseFile(cwd, "STATE.md");
  const decisions = await readRequiredHolyHouseFile(cwd, "DECISIONS.md");
  const memory = await readRequiredHolyHouseFile(cwd, "MEMORY.md");
  return {
    state,
    decisions,
    memory,
    summary: summarizeProjectStatus(state, decisions, memory)
  };
}

export async function gateHolyHouse(cwd = process.cwd(), answers?: GateAnswer[], mode: HarnessMode = "passive"): Promise<GateResult> {
  const gates = extractGateChecklist(await readRequiredHolyHouseFile(cwd, "GATES.md"));
  if (gates.length === 0) {
    throw new Error("No gates found in .holyhouse/GATES.md.");
  }

  const resolvedAnswers = answers ?? await promptGateAnswers(gates);
  if (resolvedAnswers.length !== gates.length) {
    throw new Error(`Expected ${gates.length} gate answers, received ${resolvedAnswers.length}.`);
  }

  let memoryUpdated = false;
  for (const answer of resolvedAnswers) {
    if (answer.status === "FAIL") {
      if (!answer.reason?.trim()) {
        throw new Error(`Gate "${answer.gate}" failed and requires a reason.`);
      }
      await addMemoryEntry({
        cwd,
        type: "GATE_ADJUSTMENT",
        title: `Failed gate: ${answer.gate}`,
        body: answer.reason.trim(),
        auto: true
      });
      memoryUpdated = true;
    }
  }

  return {
    ok: resolvedAnswers.every((answer) => answer.status === "PASS"),
    answers: resolvedAnswers,
    memoryUpdated
  };
}

export async function syncHolyHouse(cwd = process.cwd(), write = false): Promise<SyncResult> {
  const runtime = detectRuntime(cwd);
  const holyMemory = await readRequiredHolyHouseFile(cwd, "MEMORY.md");
  const holyDecisions = await readRequiredHolyHouseFile(cwd, "DECISIONS.md");
  const divergences: string[] = [];
  const notes: string[] = [];
  const writes: string[] = [];

  const memoryEntries = markdownBlocks(holyMemory, 2);
  const decisionEntries = markdownBlocks(holyDecisions, 2).concat(markdownBlocks(holyDecisions, 3));
  if (memoryEntries.length === 0) divergences.push("No structured memory entries found in .holyhouse/MEMORY.md.");
  if (decisionEntries.length === 0) divergences.push("No structured decisions found in .holyhouse/DECISIONS.md.");
  if (runtime !== "unknown") notes.push(`Runtime adapter available for ${runtime}; review .holyhouse/adapters/${runtime}.md for optional integration guidance.`);

  if (write) {
    const reportPath = path.join(cwd, ".holyhouse", "STATE.md");
    const entry = `\n## Last Sync\n\n- Runtime: ${runtime}\n- Memory entries: ${memoryEntries.length}\n- Decision entries: ${dedupe(decisionEntries.map((entry) => entry.heading)).length}\n- Mode: agnostic\n`;
    await appendFile(reportPath, entry, "utf8");
    writes.push(".holyhouse/STATE.md");
  }

  return {
    runtime,
    wrote: write,
    divergences,
    notes,
    writes,
    report: formatSyncReport(runtime, divergences, notes, writes, write)
  };
}

export async function forensicsHolyHouse(cwd = process.cwd()): Promise<ForensicsResult> {
  const holyState = await readRequiredHolyHouseFile(cwd, "STATE.md");
  const holyMemory = await readRequiredHolyHouseFile(cwd, "MEMORY.md");
  const holyDecisions = await readRequiredHolyHouseFile(cwd, "DECISIONS.md");
  const findings: string[] = [];
  const recommendations: string[] = [];

  const decisionTitles = markdownBlocks(holyDecisions, 2).concat(markdownBlocks(holyDecisions, 3)).map((block) => normalizeHeading(block.heading));
  const repeatedDecisions = repeatedItems(decisionTitles);
  if (repeatedDecisions.length > 0) {
    findings.push(`Potentially inconsistent repeated decisions: ${repeatedDecisions.join(", ")}.`);
    recommendations.push("Consolidate repeated decisions into one current decision and archive superseded rationale.");
  }

  const repeatedMemory = repeatedHeadings(holyMemory);
  if (repeatedMemory.length > 0) {
    findings.push(`Repeated HolyHouse memory entries detected: ${repeatedMemory.join(", ")}.`);
    recommendations.push("Consolidate repeated memory entries into one durable rule or lesson.");
  }

  const holyGoal = extractSectionFirstBullet(holyState, "Current Goal");
  if (holyGoal && holyGoal !== "Not set." && !holyMemory.includes(holyGoal) && !holyDecisions.includes(holyGoal)) {
    findings.push(`Possible drift between STATE and memory: current goal "${holyGoal}" is not reflected in MEMORY.md or DECISIONS.md.`);
    recommendations.push("Record the current goal's rule, risk, or decision in MEMORY.md or DECISIONS.md.");
  }

  const gateRiskCount = (holyMemory.match(/GATE_ADJUSTMENT|ERROR_PATTERN/g) ?? []).length;
  if (gateRiskCount > 0) {
    findings.push(`${gateRiskCount} gate-related risk markers found in HolyHouse memory.`);
    recommendations.push("Review failed gates before allowing agent execution to continue.");
  }

  if (findings.length === 0) findings.push("No obvious governance drift detected.");
  if (recommendations.length === 0) recommendations.push("Continue using doctor, sync, and gate before major agent runs.");

  return {
    findings,
    recommendations,
    report: [
      "HolyHouse Forensics",
      "",
      "Findings:",
      ...findings.map((finding) => `- ${finding}`),
      "",
      "Recommendations:",
      ...recommendations.map((recommendation) => `- ${recommendation}`)
    ].join("\n")
  };
}

export async function addMemoryEntry(options: AddMemoryOptions): Promise<string> {
  const cwd = options.cwd ?? process.cwd();
  const filePath = path.join(cwd, ".holyhouse", "MEMORY.md");
  if (!existsSync(filePath)) {
    throw new Error(".holyhouse/MEMORY.md does not exist. Run holyhouse-harness init first.");
  }

  const timestamp = new Date().toISOString();
  const entry = `\n## ${timestamp} - ${options.type}: ${options.title}\n\n${options.body.trim()}\n`;
  await appendFile(filePath, entry, "utf8");
  if (options.type === "DECISION") {
    await appendDecisionEntry(cwd, options.title, options.body);
  }
  if (options.type === "ERROR_PATTERN") {
    await maybeWriteRepeatedErrorHeuristic(cwd, options.title);
  }
  return entry;
}

async function appendDecisionEntry(cwd: string, title: string, body: string): Promise<void> {
  const filePath = path.join(cwd, ".holyhouse", "DECISIONS.md");
  if (!existsSync(filePath)) return;
  const entry = `\n## ${title}\n\n- Context: Recorded through HolyHouse memory command.\n- Decision: ${body.trim()}\n- Consequences: Future agents must preserve this unless superseded by a newer decision.\n- Revisit when: Project context changes.\n`;
  await appendFile(filePath, entry, "utf8");
}

async function maybeWriteRepeatedErrorHeuristic(cwd: string, title: string): Promise<void> {
  const filePath = path.join(cwd, ".holyhouse", "MEMORY.md");
  const memory = await readFile(filePath, "utf8");
  const normalized = title.trim().toLowerCase();
  const errorMatches = markdownBlocks(memory, 2)
    .map((block) => normalizeHeading(block.heading))
    .filter((heading) => heading === normalized);
  const heuristicTitle = `Repeated error: ${title}`;
  if (errorMatches.length >= 2 && !memory.includes(`HEURISTIC: ${heuristicTitle}`)) {
    await appendFile(
      filePath,
      `\n## ${new Date().toISOString()} - HEURISTIC: ${heuristicTitle}\n\nWhen "${title}" appears again, stop and address the underlying pattern before continuing.\n`,
      "utf8"
    );
  }
}

export async function recordAutoMemoryTrigger(cwd: string, trigger: "gate_failed" | "test_failed" | "correction_applied", detail: string): Promise<string> {
  if (trigger === "gate_failed") {
    return addMemoryEntry({ cwd, type: "GATE_ADJUSTMENT", title: "Gate failed", body: detail, auto: true });
  }
  if (trigger === "test_failed") {
    return addMemoryEntry({ cwd, type: "ERROR_PATTERN", title: "Test failed", body: detail, auto: true });
  }
  return addMemoryEntry({ cwd, type: "HEURISTIC", title: "Correction applied", body: detail, auto: true });
}

export async function enforceAgentContract(options: ContractEnforcementOptions = {}): Promise<ContractEnforcementResult> {
  const cwd = options.cwd ?? process.cwd();
  await readRequiredHolyHouseFile(cwd, "AGENT_CONTRACT.md");
  const violations: string[] = [];
  if (!options.evidence?.trim()) {
    violations.push("Completion requires explicit verification evidence.");
  }
  if (options.decisionUpdated === false) {
    violations.push("Decision-impacting work must update .holyhouse/DECISIONS.md.");
  }
  if (options.memoryUpdated === false) {
    violations.push("Durable lessons, failures, or corrections must update .holyhouse/MEMORY.md.");
  }
  return { ok: violations.length === 0, violations };
}

async function resolveRuntime(cwd: string, interactive: boolean): Promise<Runtime> {
  const detected = detectRuntime(cwd);
  if (detected !== "unknown") return detected;
  if (interactive) return askRuntime();
  return "all";
}

export function detectRuntime(cwd: string): DetectedRuntime {
  const configured = readConfiguredRuntime(cwd);
  if (configured) return configured;

  const checks: Array<[DetectedRuntime, string[]]> = [
    ["gsd2", [".gsd"]],
    ["claude", ["CLAUDE.md", ".claude"]],
    ["codex", ["AGENTS.md", ".codex"]],
    ["cursor", [".cursor"]]
  ];

  const found = checks.filter(([, candidates]) => candidates.some((candidate) => existsSync(path.join(cwd, candidate))));
  if (found.length >= 1) return found[0][0];
  return "unknown";
}

export async function detectRuntimeHolyHouse(cwd = process.cwd(), force = false): Promise<WriteResult> {
  const detected = detectRuntime(cwd);
  return writeManagedFile(cwd, ".holyhouse/RUNTIME.md", runtimeReport(detected), force);
}

function readConfiguredRuntime(cwd: string): DetectedRuntime | undefined {
  const runtimePath = path.join(cwd, ".holyhouse", "RUNTIME.md");
  if (!existsSync(runtimePath)) return undefined;
  try {
    const content = readFileSync(runtimePath, "utf8");
    const match = content.match(/detected:\s*"([a-z0-9]+)"/i);
    const value = match?.[1];
    if (value === "gsd2" || value === "claude" || value === "codex" || value === "cursor" || value === "unknown") {
      return value;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function extractGateChecklist(gatesContent: string): string[] {
  return gatesContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim())
    .filter(Boolean);
}

function formatRuntime(runtime: Runtime | DetectedRuntime): string {
  const labels: Record<Runtime | DetectedRuntime, string> = {
    claude: "Claude",
    codex: "Codex",
    cursor: "Cursor",
    windsurf: "Windsurf",
    gsd2: "GSD-2",
    all: "Claude, Codex, Cursor, Windsurf",
    unknown: "Unknown"
  };
  return labels[runtime];
}

async function readRequiredHolyHouseFile(cwd: string, file: string): Promise<string> {
  const filePath = path.join(cwd, ".holyhouse", file);
  if (!existsSync(filePath)) {
    throw new Error(`Missing .holyhouse/${file}. Run holyhouse-harness init first.`);
  }
  return readFile(filePath, "utf8");
}

function summarizeProjectStatus(state: string, decisions: string, memory: string): string {
  const currentGoal = extractSectionFirstBullet(state, "Current Goal") ?? "Not set.";
  const activeWork = extractSectionFirstBullet(state, "Active Work") ?? "None.";
  const nextStep = extractSectionFirstBullet(state, "Next Step") ?? "Not set.";
  const blockers = extractSectionFirstBullet(state, "Blockers") ?? "None known.";
  const decisionCount = countMarkdownHeadings(decisions, 3);
  const memoryCount = countMarkdownHeadings(memory, 2);

  return [
    "HolyHouse Project Status",
    "",
    `Current goal: ${currentGoal}`,
    `Active work: ${activeWork}`,
    `Next step: ${nextStep}`,
    `Blockers: ${blockers}`,
    `Decisions recorded: ${decisionCount}`,
    `Memory entries: ${memoryCount}`
  ].join("\n");
}

function extractSectionFirstBullet(content: string, heading: string): string | undefined {
  const lines = content.split(/\r?\n/);
  const headingIndex = lines.findLastIndex((line) => line.trim() === `## ${heading}`);
  if (headingIndex < 0) return undefined;
  for (const line of lines.slice(headingIndex + 1)) {
    if (line.startsWith("## ")) return undefined;
    const trimmed = line.trim();
    if (trimmed.startsWith("- ")) return trimmed.slice(2).trim();
    if (trimmed && !trimmed.startsWith("#")) return trimmed;
  }
  return undefined;
}

function countMarkdownHeadings(content: string, level: number): number {
  const prefix = "#".repeat(level);
  return content.split(/\r?\n/).filter((line) => line.startsWith(`${prefix} `)).length;
}

function markdownBlocks(content: string, level: number): Array<{ heading: string; body: string }> {
  const prefix = "#".repeat(level);
  const lines = content.split(/\r?\n/);
  const blocks: Array<{ heading: string; body: string }> = [];
  let current: { heading: string; body: string[] } | undefined;
  for (const line of lines) {
    if (line.startsWith(`${prefix} `)) {
      if (current) blocks.push({ heading: current.heading, body: current.body.join("\n").trim() });
      current = { heading: line.trim(), body: [] };
      continue;
    }
    current?.body.push(line);
  }
  if (current) blocks.push({ heading: current.heading, body: current.body.join("\n").trim() });
  return blocks.filter((block) =>
    !block.heading.includes("Required Entries")
    && !block.heading.includes("Format")
    && !block.heading.includes("YYYY-MM-DD")
  );
}

function repeatedHeadings(content: string): string[] {
  const headings = markdownBlocks(content, 2).map((block) => block.heading);
  return repeatedItems(headings.map((heading) => normalizeHeading(heading)));
}

function normalizeHeading(heading: string): string {
  return heading
    .replace(/^#+\s*/, "")
    .replace(/^\d{4}-\d{2}-\d{2}t[^\s]+\s+-\s+/i, "")
    .replace(/^(ERROR_PATTERN|DECISION|HEURISTIC|PROJECT_RULE|GATE_ADJUSTMENT):\s*/i, "")
    .trim()
    .toLowerCase();
}

function repeatedItems(items: string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const item of items) {
    if (seen.has(item)) repeated.add(item);
    seen.add(item);
  }
  return [...repeated];
}

function dedupe<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function formatSyncReport(runtime: DetectedRuntime, divergences: string[], notes: string[], writes: string[], write: boolean): string {
  return [
    "HolyHouse Sync",
    "",
    `Runtime: ${formatRuntime(runtime)}`,
    `Mode: ${write ? "write" : "dry-run"}`,
    "",
    "Divergences:",
    ...(divergences.length > 0 ? divergences.map((item) => `- ${item}`) : ["- None detected."]),
    "",
    "Notes:",
    ...(notes.length > 0 ? notes.map((item) => `- ${item}`) : ["- None."]),
    "",
    "Writes:",
    ...(writes.length > 0 ? writes.map((item) => `- ${item}`) : ["- None."])
  ].join("\n");
}

function runtimeReport(detected: DetectedRuntime): string {
  return `# Runtime

RUNTIME:
  detected: "${detected}"
  mode: "agnostic"
  notes: "${RUNTIME_NOTES}"
`;
}

async function promptGateAnswers(gates: string[]): Promise<GateAnswer[]> {
  if (!process.stdin.isTTY) {
    return readPipedGateAnswers(gates);
  }

  const rl = createInterface({ input, output });
  const answers: GateAnswer[] = [];
  try {
    for (const gate of gates) {
      const raw = await rl.question(`${gate} [PASS/FAIL]: `);
      const status = normalizeGateStatus(raw);
      let reason: string | undefined;
      if (status === "FAIL") {
        reason = await rl.question(`Reason for failing "${gate}": `);
      }
      answers.push({ gate, status, reason });
    }
  } finally {
    rl.close();
  }
  return answers;
}

async function readPipedGateAnswers(gates: string[]): Promise<GateAnswer[]> {
  let text = "";
  for await (const chunk of input) {
    text += String(chunk);
  }
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const answers: GateAnswer[] = [];
  for (const gate of gates) {
    const statusLine = lines.shift();
    if (!statusLine) throw new Error(`Missing gate status for "${gate}".`);
    const status = normalizeGateStatus(statusLine);
    let reason: string | undefined;
    if (status === "FAIL") {
      reason = lines.shift();
      if (!reason) throw new Error(`Gate "${gate}" failed and requires a reason.`);
    }
    answers.push({ gate, status, reason });
  }
  return answers;
}

function normalizeGateStatus(value: string): GateStatus {
  const normalized = value.trim().toUpperCase();
  if (normalized === "PASS" || normalized === "P") return "PASS";
  if (normalized === "FAIL" || normalized === "F") return "FAIL";
  throw new Error(`Invalid gate status "${value}". Use PASS or FAIL.`);
}

async function askRuntime(): Promise<Runtime> {
  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question(`Runtime (${RUNTIMES.join("/")}): `);
    return parseRuntime(answer.trim() || "all") ?? "all";
  } finally {
    rl.close();
  }
}

function holyHouseFiles(): Array<{ path: string; content: string }> {
  return [
    [".holyhouse/HARNESS.md", harness()],
    [".holyhouse/GATES.md", gates()],
    [".holyhouse/MEMORY.md", memory()],
    [".holyhouse/DECISIONS.md", decisions()],
    [".holyhouse/STATE.md", state()],
    [".holyhouse/AGENT_CONTRACT.md", agentContract()],
    [".holyhouse/skills/planner.md", skillPlanner()],
    [".holyhouse/skills/executor.md", skillExecutor()],
    [".holyhouse/skills/reviewer.md", skillReviewer()],
    [".holyhouse/skills/gatekeeper.md", skillGatekeeper()],
    [".holyhouse/skills/memory-writer.md", skillMemoryWriter()]
  ].map(([filePath, content]) => ({ path: filePath, content }));
}

function adapterFiles(): Array<{ path: string; content: string }> {
  return [
    { path: ".holyhouse/adapters/gsd2.md", content: gsd2Adapter() },
    { path: ".holyhouse/adapters/claude.md", content: runtimeAdapter("Claude", "Use HolyHouse gates and memory before and after Claude Code sessions.") },
    { path: ".holyhouse/adapters/codex.md", content: runtimeAdapter("Codex", "Use HolyHouse as the repository governance layer for Codex work.") },
    { path: ".holyhouse/adapters/cursor.md", content: runtimeAdapter("Cursor", "Use HolyHouse rules as human governance around Cursor agent activity.") },
    { path: ".holyhouse/adapters/windsurf.md", content: runtimeAdapter("Windsurf", "Use HolyHouse gates and memory around Windsurf agent runs.") }
  ];
}

function runtimeContractFiles(cwd: string, runtime?: Runtime): Array<{ path: string; content: string }> {
  const files: Array<{ path: string; content: string }> = [];
  if (runtime === "claude" || runtime === "all" || existsSync(path.join(cwd, "CLAUDE.md")) || existsSync(path.join(cwd, ".claude"))) {
    files.push({ path: "CLAUDE.md", content: runtimeContractLoader("Claude") });
  }
  if (runtime === "codex" || runtime === "all" || existsSync(path.join(cwd, "AGENTS.md")) || existsSync(path.join(cwd, ".codex"))) {
    files.push({ path: "AGENTS.md", content: runtimeContractLoader("Codex") });
  }
  if (runtime === "cursor" || runtime === "all" || existsSync(path.join(cwd, ".cursor"))) {
    files.push({ path: ".cursor/rules/holyhouse.mdc", content: cursorContractRule() });
  }
  return files;
}

async function writeManagedFile(cwd: string, relativePath: string, content: string, force = false): Promise<WriteResult> {
  const target = path.join(cwd, relativePath);
  const normalizedContent = content.endsWith("\n") ? content : `${content}\n`;
  await mkdir(path.dirname(target), { recursive: true });

  if (!existsSync(target)) {
    await writeFile(target, normalizedContent, "utf8");
    return { path: relativePath, action: "created" };
  }

  const current = await readFile(target, "utf8");
  const next = shouldMergeGeneratedSection(relativePath)
    ? mergeGeneratedSection(current, normalizedContent)
    : normalizedContent;
  if (current === next) {
    return { path: relativePath, action: "unchanged" };
  }

  const backup = await atomicWriteWithBackup(target, next, force);
  return { path: relativePath, action: "updated", backup: path.relative(cwd, backup) };
}

function mergeGeneratedSection(current: string, generated: string): string {
  if (!current.trim()) return generated;
  if (current === generated) return current;

  const section = `${GENERATED_MARKER_START}\n${generated.trimEnd()}\n${GENERATED_MARKER_END}\n`;
  const start = current.indexOf(GENERATED_MARKER_START);
  const end = current.indexOf(GENERATED_MARKER_END);

  if (start >= 0 && end > start) {
    const afterEnd = end + GENERATED_MARKER_END.length;
    return `${current.slice(0, start)}${section}${current.slice(afterEnd).replace(/^\n/, "")}`;
  }

  return `${current.trimEnd()}\n\n${section}`;
}

function shouldMergeGeneratedSection(relativePath: string): boolean {
  return relativePath === "CLAUDE.md" || relativePath === "AGENTS.md";
}

async function atomicWriteWithBackup(target: string, content: string, force: boolean): Promise<string> {
  const tmpPath = `${target}.tmp`;
  const preferred = `${target}.bak`;
  let backup = preferred;
  if (!force) {
    let index = 1;
    while (existsSync(backup)) {
      backup = `${preferred}.${index}`;
      index += 1;
    }
  }
  await writeFile(tmpPath, content, "utf8");
  try {
    await rename(target, backup);
    try {
      await rename(tmpPath, target);
    } catch (error) {
      await rename(backup, target).catch(() => undefined);
      throw error;
    }
    return backup;
  } catch (error) {
    await rmIfExists(tmpPath);
    throw error;
  }
}

async function rmIfExists(filePath: string): Promise<void> {
  try {
    await rm(filePath, { force: true });
  } catch {
    // Best-effort cleanup only; preserve the original write error.
  }
}

function harness(): string {
  return `# HolyHouse Harness

Use this repository as a runtime-agnostic governance layer for AI-assisted development.

## Loop

1. Read \`.holyhouse/STATE.md\`, \`.holyhouse/MEMORY.md\`, and \`.holyhouse/DECISIONS.md\`.
2. Clarify the goal and constraints.
3. Plan with project context before changing code.
4. Execute with discipline: small steps, tests, verification, and rollback awareness.
5. Update memory and documentation before ending work.

## Rule

No agent may treat the current chat or a provider-specific runtime as the only source of truth. Local HolyHouse files are the governance record.
`;
}

function gates(): string {
  return `# Quality Gates

Every meaningful change must pass these gates before being called complete.

## Gates

- Intent gate: the requested outcome is restated and understood.
- Context gate: relevant docs, code, state, and prior decisions were read.
- Plan gate: implementation steps are explicit enough to verify.
- Execution gate: changes are small, scoped, and reversible.
- Verification gate: tests, checks, or manual validation prove the result.
- Documentation gate: memory, decisions, state, or docs are updated when the project learned something.
- Handoff gate: final status includes what changed, what passed, and what remains risky.
`;
}

function memory(): string {
  return `# Memory

Record durable project knowledge here.

## Required Entries

- Stable project facts
- Architectural constraints
- Reusable implementation patterns
- Known risks
- Lessons from completed work
- Open questions that affect future decisions
`;
}

function decisions(): string {
  return `# Decisions

Record decisions that future agents must preserve.

## Format

### YYYY-MM-DD - Decision title

- Context:
- Decision:
- Consequences:
- Revisit when:
`;
}

function state(): string {
  return `# State

This file is the current operating snapshot for AI agents.

## Current Goal

- Not set.

## Active Work

- None.

## Next Step

- Define the next project goal.

## Blockers

- None known.
`;
}

function agentContract(): string {
  return `# Agent Contract

All AI agents working in this repository must follow this contract.

## Completion Rules

- Do not claim completion without explicit verification evidence.
- State what changed, what was verified, and what risk remains.
- If a gate fails in enforced mode, stop and do not continue execution.
- If verification cannot run, record why and mark residual risk.

## Memory Rules

- Write to \`.holyhouse/MEMORY.md\` when a gate fails, a test fails, or a correction occurs.
- Repeated errors must become a heuristic.
- Durable project rules must be recorded as \`PROJECT_RULE\`.
- Memory entries must be specific enough for a future agent to apply.

## Decision Rules

- Write to \`.holyhouse/DECISIONS.md\` when behavior, architecture, scope, or project policy changes.
- Decision entries must include context, decision, consequences, and revisit conditions when known.
- Do not bury decisions only in chat.

## Responsibilities

- Read HolyHouse context before acting.
- Read the relevant skill in \`.holyhouse/skills/\` before playing that role.
- Preserve existing user work.
- Ask only when a risky assumption cannot be resolved locally.
- Prefer project conventions over generic patterns.
- Keep changes scoped to the user's goal.
- Run relevant verification before claiming completion.
- Update persistent memory when work changes project understanding.

## Prohibited

- Treating generated code as complete without verification.
- Overwriting user files without a backup.
- Ignoring \`.holyhouse/DECISIONS.md\`.
- Leaving state ambiguous after a meaningful change.
- Claiming success while gates are failing.
- Skipping memory after failures or corrections.
`;
}

function gsd2Adapter(): string {
  return `# GSD-2 Adapter

HolyHouse Harness does not replace or depend on GSD-2. This adapter is guidance only.

## Boundary

- HolyHouse owns human governance, memory review, quality gates, and forensic analysis.
- GSD-2 may own its own planning and execution state in \`.gsd/\`.
- HolyHouse does not execute GSD commands.
- HolyHouse does not write GSD files.
- Treat this adapter as a manual operating convention, not an integration.

## Workflow

1. Run your GSD-2 workflow.
2. Run \`holyhouse-harness gate\` after meaningful agent execution.
3. Use \`holyhouse-harness memory\` to record durable lessons after execution.
4. Run \`holyhouse-harness forensics\` when intent, memory, or execution state may have drifted.
`;
}

function runtimeAdapter(name: string, guidance: string): string {
  return `# ${name} Adapter

HolyHouse Harness does not depend on ${name}. This adapter is documentation only.

## Guidance

- ${guidance}
- Keep HolyHouse as the human governance, memory, and quality layer.
- Run \`holyhouse-harness gate\` before accepting important changes.
- Run \`holyhouse-harness memory\` when the project learns something durable.
- Run \`holyhouse-harness forensics\` when state, intent, or repeated errors drift.
`;
}

function runtimeContractLoader(name: string): string {
  return `# ${name} HolyHouse Contract Loader

${GENERATED_MARKER_START}
This project uses HolyHouse Harness.

Mandatory files to load before meaningful work:

- \`.holyhouse/AGENT_CONTRACT.md\`
- \`.holyhouse/HARNESS.md\`
- \`.holyhouse/GATES.md\`
- \`.holyhouse/STATE.md\`
- \`.holyhouse/MEMORY.md\`
- \`.holyhouse/DECISIONS.md\`
- relevant role behavior from \`.holyhouse/skills/\`

The HolyHouse agent contract is mandatory and cannot be ignored. Completion requires verification evidence. Gate failures, test failures, and corrections must be recorded through the memory-writer behavior.
${GENERATED_MARKER_END}
`;
}

function cursorContractRule(): string {
  return `---
description: HolyHouse Harness mandatory contract
alwaysApply: true
---

# HolyHouse Harness Contract

${GENERATED_MARKER_START}
Always load and follow:

- \`.holyhouse/AGENT_CONTRACT.md\`
- \`.holyhouse/HARNESS.md\`
- \`.holyhouse/GATES.md\`
- \`.holyhouse/STATE.md\`
- \`.holyhouse/MEMORY.md\`
- \`.holyhouse/DECISIONS.md\`
- relevant role behavior from \`.holyhouse/skills/\`

The contract is mandatory. Do not claim completion without verification evidence. Gate failures, test failures, and corrections must be written to memory.
${GENERATED_MARKER_END}
`;
}

function skillPlanner(): string {
  return roleSkill("Planner", [
    "Clarify intent, constraints, and acceptance criteria.",
    "Identify relevant project context before execution.",
    "Create a verifiable plan with clear handoff criteria."
  ], [
    "Do not plan from chat alone.",
    "Do not skip known decisions or current state.",
    "Plans must include verification evidence expected at completion."
  ], [
    ".holyhouse/HARNESS.md",
    ".holyhouse/STATE.md",
    ".holyhouse/DECISIONS.md",
    ".holyhouse/MEMORY.md",
    ".holyhouse/AGENT_CONTRACT.md"
  ], [
    ".holyhouse/STATE.md",
    ".holyhouse/DECISIONS.md when planning changes policy, scope, or architecture"
  ]);
}

function skillExecutor(): string {
  return roleSkill("Executor", [
    "Apply the approved plan in scoped, reversible steps.",
    "Preserve user work and project conventions.",
    "Collect verification evidence while implementing."
  ], [
    "Do not overwrite existing files without backup.",
    "Do not claim completion without running or explaining verification.",
    "Corrections must trigger memory-writer."
  ], [
    ".holyhouse/STATE.md",
    ".holyhouse/GATES.md",
    ".holyhouse/AGENT_CONTRACT.md",
    ".holyhouse/skills/memory-writer.md"
  ], [
    "project files required by the task",
    ".holyhouse/MEMORY.md when a correction occurs",
    ".holyhouse/STATE.md when active work changes"
  ]);
}

function skillReviewer(): string {
  return roleSkill("Reviewer", [
    "Review changes for correctness, regressions, missing tests, and contract violations.",
    "Check whether evidence supports completion.",
    "Identify repeated error patterns."
  ], [
    "Findings must be concrete and tied to evidence.",
    "Repeated failures must trigger memory-writer.",
    "Do not approve work that violates gates."
  ], [
    ".holyhouse/GATES.md",
    ".holyhouse/MEMORY.md",
    ".holyhouse/DECISIONS.md",
    ".holyhouse/AGENT_CONTRACT.md"
  ], [
    ".holyhouse/MEMORY.md for repeated errors or review lessons"
  ]);
}

function skillGatekeeper(): string {
  return roleSkill("Gatekeeper", [
    "Run the gate checklist honestly.",
    "Block completion when gates fail in enforced mode.",
    "Require reasons for failures."
  ], [
    "A failed gate must write memory.",
    "Enforced mode must fail with a non-zero exit code.",
    "No gate can be marked PASS without evidence."
  ], [
    ".holyhouse/GATES.md",
    ".holyhouse/AGENT_CONTRACT.md",
    ".holyhouse/skills/memory-writer.md"
  ], [
    ".holyhouse/MEMORY.md when any gate fails"
  ]);
}

function skillMemoryWriter(): string {
  return roleSkill("Memory Writer", [
    "Convert failures, corrections, decisions, and durable lessons into structured memory.",
    "Promote repeated error patterns into heuristics.",
    "Keep memory specific and actionable."
  ], [
    "Gate failures use GATE_ADJUSTMENT.",
    "Test failures use ERROR_PATTERN.",
    "Repeated ERROR_PATTERN entries generate HEURISTIC.",
    "Decisions must also update DECISIONS.md."
  ], [
    ".holyhouse/MEMORY.md",
    ".holyhouse/DECISIONS.md",
    ".holyhouse/AGENT_CONTRACT.md"
  ], [
    ".holyhouse/MEMORY.md",
    ".holyhouse/DECISIONS.md for DECISION entries"
  ]);
}

function roleSkill(name: string, responsibilities: string[], rules: string[], reads: string[], writes: string[]): string {
  return `# ${name}

## Responsibilities

${responsibilities.map((item) => `- ${item}`).join("\n")}

## Mandatory Rules

${rules.map((item) => `- ${item}`).join("\n")}

## Files Read

${reads.map((item) => `- ${item}`).join("\n")}

## Files Written

${writes.map((item) => `- ${item}`).join("\n")}
`;
}
