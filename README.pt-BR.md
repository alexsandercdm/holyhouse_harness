# HolyHouse Harness

**Uma camada de governança de IA agnóstica de runtime para times de software.**
Memória persistente, quality gates, decisões duráveis e um contrato de agente — tudo em arquivos Markdown locais.
Funciona com Claude Code, Codex, Cursor, Windsurf, GSD-2 e qualquer agente de IA.

[![npm](https://img.shields.io/npm/v/holyhouse-harness?color=red&label=NPM)](https://www.npmjs.com/package/holyhouse-harness)
[![npm downloads](https://img.shields.io/npm/dm/holyhouse-harness?color=red&label=DOWNLOADS)](https://www.npmjs.com/package/holyhouse-harness)
[![Tests](https://github.com/alexsandercdm/holyhouse_harness/actions/workflows/test.yml/badge.svg)](https://github.com/alexsandercdm/holyhouse_harness/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/LICENSE-MIT-blue)](LICENSE)
[![Node ≥ 20](https://img.shields.io/badge/NODE-%3E%3D20-green)](package.json)

> 🇺🇸 [English documentation](README.md)

---

## O problema que resolve

Agentes de IA esquecem. Eles repetem erros, ignoram decisões anteriores, sobrescrevem seu trabalho e declaram coisas como prontas sem provar. O HolyHouse Harness dá a cada sessão de agente um registro de governança persistente — para que ele leia o contexto antes de agir, registre o que aprende, e não possa declarar conclusão sem evidência.

---

## Instalação

```sh
npx holyhouse-harness init
```

Sem dependência de runtime. Funciona offline. Nada para configurar além de um único comando.

---

## O que é criado

```
.holyhouse/
  HARNESS.md          ← loop de governança que todo agente deve seguir
  GATES.md            ← checklist de qualidade antes de marcar trabalho como pronto
  MEMORY.md           ← lições persistentes, erros, heurísticas e regras
  DECISIONS.md        ← decisões duráveis que agentes futuros devem preservar
  STATE.md            ← objetivo atual, trabalho ativo, bloqueadores, próximo passo
  AGENT_CONTRACT.md   ← regras obrigatórias de conclusão e memória
  RUNTIME.md          ← runtime de IA detectado (gerado automaticamente)
  skills/
    planner.md        ← como planejar uma tarefa corretamente
    executor.md       ← como executar sem quebrar coisas
    reviewer.md       ← como revisar trabalho em relação aos gates
    gatekeeper.md     ← como executar e aplicar quality gates
    memory-writer.md  ← como converter eventos em memória estruturada
  adapters/
    claude.md         ← guia de integração com Claude Code
    codex.md          ← guia de integração com Codex
    cursor.md         ← guia de integração com Cursor
    windsurf.md       ← guia de integração com Windsurf
    gsd2.md           ← guia de integração com GSD-2
```

Carregadores de contrato na raiz também são criados quando um runtime é detectado:

| Arquivo | Criado quando |
|---------|--------------|
| `CLAUDE.md` | Claude Code detectado ou `--runtime claude` |
| `AGENTS.md` | Codex detectado ou `--runtime codex` |
| `.cursor/rules/holyhouse.mdc` | Cursor detectado ou `--runtime cursor` |

---

## Comandos

```sh
npx holyhouse-harness init [--runtime claude|codex|cursor|windsurf|gsd2|all] [--force]
npx holyhouse-harness doctor
npx holyhouse-harness detect-runtime
npx holyhouse-harness status
npx holyhouse-harness sync [--write]
npx holyhouse-harness gate [--pass-all] [--mode passive|enforced]
npx holyhouse-harness forensics
npx holyhouse-harness memory --type TIPO --title TITULO --body CONTEUDO
npx holyhouse-harness memory --trigger gate_failed|test_failed|correction_applied --body CONTEUDO
npx holyhouse-harness contract-check --evidence TEXTO
```

| Comando | Finalidade |
|---------|-----------|
| `init` | Cria a camada de governança `.holyhouse/` e os adapters de runtime |
| `doctor` | Valida a instalação — verifica cada arquivo obrigatório |
| `detect-runtime` | Detecta o runtime de IA local e escreve `RUNTIME.md` |
| `status` | Resume objetivo atual, trabalho ativo, bloqueadores e contagem de memória |
| `gate` | Executa o checklist de qualidade; gates com falha exigem motivo e escrevem na memória |
| `sync` | Verifica estrutura de memória e decisões; `--write` atualiza `STATE.md` |
| `forensics` | Detecta divergências entre estado, memória, decisões e erros repetidos |
| `memory` | Anexa uma entrada estruturada ao `MEMORY.md` sem sobrescrever |
| `contract-check` | Aplica as regras de conclusão — exige evidência explícita de verificação |

---

## Tipos de memória

| Tipo | Quando usar |
|------|------------|
| `ERROR_PATTERN` | Um erro aconteceu e pode se repetir |
| `DECISION` | Uma escolha foi feita que agentes futuros devem preservar |
| `HEURISTIC` | Uma regra emergiu de experiência repetida |
| `PROJECT_RULE` | Uma restrição permanente sobre como este projeto funciona |
| `GATE_ADJUSTMENT` | Um gate falhou e o motivo deve ser registrado |

Entradas `ERROR_PATTERN` repetidas com o mesmo título são automaticamente promovidas para `HEURISTIC`.

---

## Quality Gates

Toda mudança significativa deve passar por estes gates antes de ser declarada completa:

- **Gate de intenção** — o resultado solicitado é reafirmado e compreendido
- **Gate de contexto** — docs relevantes, código, estado e decisões anteriores foram lidos
- **Gate de plano** — os passos de implementação são explícitos o suficiente para verificar
- **Gate de execução** — as mudanças são pequenas, com escopo definido e reversíveis
- **Gate de verificação** — testes, checagens ou validação manual provam o resultado
- **Gate de documentação** — memória, decisões, estado ou docs são atualizados quando o projeto aprendeu algo
- **Gate de handoff** — o status final inclui o que mudou, o que passou e o que ainda é arriscado

Execute interativamente:

```sh
npx holyhouse-harness gate
```

Ou force saída com código não-zero em caso de falha (útil em CI/scripts):

```sh
npx holyhouse-harness gate --mode enforced
```

---

## Contrato do Agente

`.holyhouse/AGENT_CONTRACT.md` define as regras que todo agente deve seguir:

- Conclusão requer evidência explícita de verificação
- Falhas de gate bloqueiam execução no modo enforced
- Falhas de teste e correções devem ser escritas na memória
- Decisões devem ser registradas em `DECISIONS.md`
- Nenhum agente pode ignorar estado, memória, decisões ou gates existentes do HolyHouse

Verifique conformidade:

```sh
npx holyhouse-harness contract-check --evidence "npm test passou, 25/25"
```

---

## Detecção de Runtime

A detecção é local e offline. Ordem de prioridade:

| Marcador | Runtime |
|----------|---------|
| `.gsd/` | `gsd2` |
| `CLAUDE.md` ou `.claude/` | `claude` |
| `AGENTS.md` ou `.codex/` | `codex` |
| `.cursor/` | `cursor` |
| nenhum encontrado | `unknown` |

---

## Forensics

```sh
npx holyhouse-harness forensics
```

Detecta:

- Decisões repetidas com conteúdo conflitante
- Títulos de memória repetidos (candidatos a consolidação)
- Divergência entre objetivo atual em `STATE.md` e `MEMORY.md`/`DECISIONS.md`
- Marcadores de risco de gate em execuções com falha

---

## Idempotência e backups

Executar `init` em um projeto existente é seguro. Arquivos que não mudaram são deixados intocados (`unchanged`). Arquivos que mudaram são salvos como `.bak` antes de serem substituídos. Use `--force` para sobrescrever sem incrementar o contador de backup.

---

## Requisitos

- Node.js ≥ 20.11
- Sem dependências de runtime

---

## Fluxo recomendado com Claude Code

```sh
# 1. Inicialize o harness no seu projeto
npx holyhouse-harness init --runtime claude

# 2. Antes de cada sessão de agente
npx holyhouse-harness doctor
npx holyhouse-harness status

# 3. Durante o trabalho do agente — registre decisões e erros
npx holyhouse-harness memory --type DECISION --title "Usar TypeScript strict" --body "Todos os arquivos devem usar strict mode."

# 4. Ao final de cada sessão
npx holyhouse-harness gate --mode enforced
npx holyhouse-harness sync --write

# 5. Quando algo parecer errado
npx holyhouse-harness forensics
```

---

## Licença

[MIT](LICENSE) — © 2026 Alexsander Moura — [HolyHouse Labs](mailto:alexsander@holyhouselabs.com)
