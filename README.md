# HolyHouse Harness

**A runtime-agnostic AI governance layer for software teams.**
Persistent memory, quality gates, durable decisions, and an agent contract — all in local Markdown files.
Works with Claude Code, Codex, Cursor, Windsurf, GSD-2, and any AI agent.

[![npm](https://img.shields.io/npm/v/holyhouse-harness?color=red&label=NPM)](https://www.npmjs.com/package/holyhouse-harness)
[![npm downloads](https://img.shields.io/npm/dm/holyhouse-harness?color=red&label=DOWNLOADS)](https://www.npmjs.com/package/holyhouse-harness)
[![Tests](https://github.com/alexsandercdm/holyhouse_harness/actions/workflows/test.yml/badge.svg)](https://github.com/alexsandercdm/holyhouse_harness/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/LICENSE-MIT-blue)](LICENSE)
[![Node ≥ 20](https://img.shields.io/badge/NODE-%3E%3D20-green)](package.json)

> 🇧🇷 [Documentação em Português](README.pt-BR.md)

---

## The problem it solves

AI agents forget. They repeat mistakes, ignore prior decisions, overwrite your work, and call things done without proving it. HolyHouse Harness gives every agent session a persistent governance record — so it reads context before acting, records what it learns, and cannot claim completion without evidence.

---

## Install

```sh
npx holyhouse-harness init
```

No runtime dependency. Works offline. Nothing to configure beyond a single command.

---

## What gets created

```
.holyhouse/
  HARNESS.md          ← governance loop every agent must follow
  GATES.md            ← quality checklist run before marking work done
  MEMORY.md           ← persistent lessons, errors, heuristics, rules
  DECISIONS.md        ← durable decisions future agents must preserve
  STATE.md            ← current goal, active work, blockers, next step
  AGENT_CONTRACT.md   ← mandatory completion and memory rules
  RUNTIME.md          ← detected AI runtime (auto-generated)
  skills/
    planner.md        ← how to plan a task correctly
    executor.md       ← how to execute without breaking things
    reviewer.md       ← how to review work against gates
    gatekeeper.md     ← how to run and enforce quality gates
    memory-writer.md  ← how to convert events into structured memory
  adapters/
    claude.md         ← Claude Code integration guidance
    codex.md          ← Codex integration guidance
    cursor.md         ← Cursor integration guidance
    windsurf.md       ← Windsurf integration guidance
    gsd2.md           ← GSD-2 integration guidance
```

Root-level contract loaders are also created when a runtime is detected:

| File | Created when |
|------|-------------|
| `CLAUDE.md` | Claude Code detected or `--runtime claude` |
| `AGENTS.md` | Codex detected or `--runtime codex` |
| `.cursor/rules/holyhouse.mdc` | Cursor detected or `--runtime cursor` |

---

## Commands

```sh
npx holyhouse-harness init [--runtime claude|codex|cursor|windsurf|gsd2|all] [--force]
npx holyhouse-harness doctor
npx holyhouse-harness detect-runtime
npx holyhouse-harness status
npx holyhouse-harness sync [--write]
npx holyhouse-harness gate [--pass-all] [--mode passive|enforced]
npx holyhouse-harness forensics
npx holyhouse-harness memory --type TYPE --title TITLE --body BODY
npx holyhouse-harness memory --trigger gate_failed|test_failed|correction_applied --body BODY
npx holyhouse-harness contract-check --evidence TEXT
```

| Command | Purpose |
|---------|---------|
| `init` | Creates the `.holyhouse/` governance layer and runtime adapters |
| `doctor` | Validates installation — checks every required file |
| `detect-runtime` | Infers the local AI runtime and writes `RUNTIME.md` |
| `status` | Summarizes current goal, active work, blockers, and memory count |
| `gate` | Runs the quality checklist; failed gates require a reason and write to memory |
| `sync` | Checks memory and decision structure; `--write` updates `STATE.md` |
| `forensics` | Detects drift between state, memory, decisions, and repeated errors |
| `memory` | Appends a structured entry to `MEMORY.md` without overwriting |
| `contract-check` | Enforces completion rules — requires explicit verification evidence |

---

## Memory types

| Type | When to use |
|------|-------------|
| `ERROR_PATTERN` | A mistake happened that could recur |
| `DECISION` | A choice was made that future agents must preserve |
| `HEURISTIC` | A rule emerged from repeated experience |
| `PROJECT_RULE` | A permanent constraint on how this project works |
| `GATE_ADJUSTMENT` | A gate failed and the reason must be recorded |

Repeated `ERROR_PATTERN` entries with the same title are automatically promoted to a `HEURISTIC`.

---

## Quality gates

Every meaningful change must pass these gates before being called complete:

- **Intent gate** — the requested outcome is restated and understood
- **Context gate** — relevant docs, code, state, and prior decisions were read
- **Plan gate** — implementation steps are explicit enough to verify
- **Execution gate** — changes are small, scoped, and reversible
- **Verification gate** — tests, checks, or manual validation prove the result
- **Documentation gate** — memory, decisions, state, or docs are updated when the project learned something
- **Handoff gate** — final status includes what changed, what passed, and what remains risky

Run interactively:

```sh
npx holyhouse-harness gate
```

Or enforce non-zero exit on failure (useful in CI/scripts):

```sh
npx holyhouse-harness gate --mode enforced
```

---

## Agent contract

`.holyhouse/AGENT_CONTRACT.md` defines the rules every agent must follow:

- Completion requires explicit verification evidence
- Gate failures block execution in enforced mode
- Test failures and corrections must be written to memory
- Decisions must be recorded in `DECISIONS.md`
- No agent may ignore existing HolyHouse state, memory, decisions, or gates

Check compliance:

```sh
npx holyhouse-harness contract-check --evidence "npm test passed, 25/25"
```

---

## Runtime detection

Detection is local and offline. Priority order:

| Marker | Runtime |
|--------|---------|
| `.gsd/` | `gsd2` |
| `CLAUDE.md` or `.claude/` | `claude` |
| `AGENTS.md` or `.codex/` | `codex` |
| `.cursor/` | `cursor` |
| none found | `unknown` |

---

## Forensics

```sh
npx holyhouse-harness forensics
```

Detects:

- Repeated decisions with conflicting content
- Repeated memory headings (consolidation candidates)
- Drift between `STATE.md` current goal and `MEMORY.md`/`DECISIONS.md`
- Gate risk markers from failed runs

---

## Idempotency and backups

Running `init` on an existing project is safe. Files that haven't changed are left untouched (`unchanged`). Files that changed are backed up as `.bak` before being replaced. Use `--force` to overwrite without incrementing the backup counter.

---

## Requirements

- Node.js ≥ 20.11
- No runtime dependencies

---

## License

[MIT](LICENSE) — © 2026 Alexsander Moura — [HolyHouse Labs](mailto:alexsander@holyhouselabs.com)
