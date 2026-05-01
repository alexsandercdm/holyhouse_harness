# HolyHouse Harness

`holyhouse-harness` is a runtime-agnostic governance layer for AI-assisted software development.

It works with any AI agent because the core depends only on local files and this CLI. It does not require GSD, Claude, Codex, Cursor, Windsurf, a provider API, or an external agent runtime.

```sh
npx holyhouse-harness init
```

## What It Adds

- Persistent human-readable memory in `.holyhouse/MEMORY.md`
- Quality gates in `.holyhouse/GATES.md`
- Decisions in `.holyhouse/DECISIONS.md`
- Current operating state in `.holyhouse/STATE.md`
- A runtime-neutral agent contract in `.holyhouse/AGENT_CONTRACT.md`
- Agent behavior skills in `.holyhouse/skills/`
- Optional documentation adapters in `.holyhouse/adapters/`

## Usage

```sh
npx holyhouse-harness init
npx holyhouse-harness detect-runtime
npx holyhouse-harness doctor
npx holyhouse-harness status
npx holyhouse-harness gate
npx holyhouse-harness gate --mode enforced
npx holyhouse-harness memory --type HEURISTIC --title "Prefer small changes" --body "Keep changes focused and verified."
npx holyhouse-harness memory --trigger test_failed --body "The regression suite failed after changing parsing."
npx holyhouse-harness contract-check --evidence "npm test passed"
npx holyhouse-harness sync
npx holyhouse-harness forensics
```

`--mode passive` observes and records. `--mode enforced` exits with code `1` when a gate fails.

Use `--force` with `init` only when you want generated HolyHouse files refreshed. Existing changed files are backed up with a `.bak` suffix before replacement.

## Runtime Detection

```sh
npx holyhouse-harness detect-runtime
```

Detection is local and offline. It checks for:

- `.gsd/` -> `gsd2`
- `CLAUDE.md` or `.claude/` -> `claude`
- `AGENTS.md` or `.codex/` -> `codex`
- `.cursor/` -> `cursor`
- otherwise -> `unknown`

The result is written to `.holyhouse/RUNTIME.md`:

```yaml
RUNTIME:
  detected: "unknown"
  mode: "agnostic"
  notes: "runtime detectado automaticamente"
```

## Commands

- `init`: creates the `.holyhouse/` core and all adapter docs.
- `detect-runtime`: infers the local runtime and writes `.holyhouse/RUNTIME.md`.
- `doctor`: validates installation, required files, and runtime detection.
- `status`: summarizes `.holyhouse/STATE.md`, `.holyhouse/MEMORY.md`, and `.holyhouse/DECISIONS.md`.
- `gate`: runs a PASS/FAIL checklist; failed gates require a reason and write to memory.
- `memory`: appends a structured memory entry without overwriting existing data. `DECISION` entries also update `.holyhouse/DECISIONS.md`.
- `memory --trigger`: records automatic memory for `gate_failed`, `test_failed`, or `correction_applied`.
- `contract-check`: enforces completion rules, including required verification evidence.
- `forensics`: analyzes inconsistent decisions, repeated errors, state-memory drift, gate risks, and recommendations.
- `sync`: performs generic internal sync checks and suggests adapter guidance when a runtime is detected.

Memory entry types:

- `ERROR_PATTERN`
- `DECISION`
- `HEURISTIC`
- `PROJECT_RULE`
- `GATE_ADJUSTMENT`

## Skills

Skills are real agent behavior specifications. They tell an agent what role it is playing, which files it must read, which files it may write, and which rules are mandatory.

Generated skills:

- `.holyhouse/skills/planner.md`
- `.holyhouse/skills/executor.md`
- `.holyhouse/skills/reviewer.md`
- `.holyhouse/skills/gatekeeper.md`
- `.holyhouse/skills/memory-writer.md`

Agents should load the relevant skill before acting. For example, planning work should load `planner.md`; accepting or blocking work should load `gatekeeper.md`; recording durable lessons should load `memory-writer.md`.

## Contract

`.holyhouse/AGENT_CONTRACT.md` defines mandatory behavior:

- completion requires verification evidence
- gate failures block enforced execution
- failures, test failures, and corrections must update memory
- decisions must be recorded in `.holyhouse/DECISIONS.md`
- agents may not ignore existing HolyHouse state, memory, decisions, or gates

When Claude, Codex, or Cursor project files are present, `init` adds a contract loader so the runtime always points back to HolyHouse. This is still optional adapter behavior, not a provider dependency.

## Auto Memory

HolyHouse memory is cumulative. The CLI automatically records memory when:

- a gate fails
- a test failure is recorded through `memory --trigger test_failed`
- a correction is recorded through `memory --trigger correction_applied`

Repeated `ERROR_PATTERN` entries automatically generate a `HEURISTIC`, turning repeated mistakes into future guidance.

## Adapters

Adapters are documentation and rules only. They do not execute runtime commands and do not write runtime-owned files.

Generated adapters:

- `.holyhouse/adapters/gsd2.md`
- `.holyhouse/adapters/claude.md`
- `.holyhouse/adapters/codex.md`
- `.holyhouse/adapters/cursor.md`
- `.holyhouse/adapters/windsurf.md`

HolyHouse can be used with GSD-2, but it does not depend on GSD-2. The GSD-2 adapter explains how to run HolyHouse gates and memory practices around a GSD workflow without importing `gsd-pi`, executing `gsd`, or modifying `.gsd/`.

## Methodology

HolyHouse Harness is a top-level human governance layer:

- agent-agnostic operation
- local persistent memory
- explicit quality gates
- durable decisions
- current state tracking
- optional runtime adapter guidance
- living documentation
