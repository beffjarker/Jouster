# CLAUDE.md — Jouster

Claude Code instructions for this repo. The single source of truth is the existing Copilot instruction set in
`.github/`; this file imports it rather than duplicating it, so edits there apply to both tools.

## Always-loaded instructions

@.github/copilot-instructions.md
@.github/instructions/ai-verification.instructions.md
@.github/instructions/nx.instructions.md
@.github/instructions/terminal-shell.instructions.md

`nx.instructions.md` is gitignored (local only); if it is absent, the import above is skipped.

Developer-specific instructions are loaded from `CLAUDE.local.md` (gitignored), mirroring
`.github/instructions/personal.instructions.md`. If it is missing, continue with the shared instructions only.

## Path-scoped instructions

Copilot's `applyTo` globs are mirrored in `.claude/rules/`, which load only when matching files are in play:

| Rule file | Applies to | Source |
| --- | --- | --- |
| `angular.md` | Angular components/services/templates/styles | `angular-code.review.instructions.md` |
| `testing.md` | `**/*.ts` | `testing-best-practices.instructions.md` |
| `cypress.md` | `**/*-e2e/**` | `cypress-ui.instructions.md`, `cypress-api.instructions.md` |
| `formly.md` | `formly-elements/`, waste-profile wizard | `formly-testing.instructions.md`, `formly.components.instructions.md` |
| `uwp.md` | `unified-wp*`, `uwp*` | `uwp.instructions.md`, `cypress-unified-wp.instructions.md` |
| `sm-api.md` | `sm-api*` | `sm-api-proxy.instructions.md`, `sm-api-e2e-testing.instructions.md` |

## On-demand references (read when relevant)

- `.github/instructions/ai-usage-guide.md` — full AI verification policy and confidence framework
- `.github/instructions/development.md` — development workflows and procedures
- `.github/instructions/literary-content-patterns.instructions.md` — when writing mocks, fixtures or test content
- `.github/instructions/mathematical-concepts.instructions.md` — when writing mocks, models or geometric logic
- `CONTRIBUTING.md`, `README.md`, `STARTUP-GUIDE.md`

## Claude Code adaptations

The imported files were written for GitHub Copilot. Where they conflict with how Claude Code works, these apply:

- **Shells:** the `Bash` tool is Git Bash and the `PowerShell` tool is Windows PowerShell 5.1. Use the syntax of
  the tool being called; ignore the "default to cmd.exe" rule.
- **Terminal output:** tool output is returned directly, so redirecting to `tmp/` is only needed for very large
  output (write to `tmp/<descriptive-name>.txt` and read it with the Read tool).
- **Tool names:** Copilot's `read_file` / `list_dir` / `file_search` / `grep_search` / semantic search map to
  Claude Code's Read / Glob / Grep tools (or an Explore subagent for broad searches).
- **Commit trailer:** use the Claude `Co-Authored-By` trailer, not the Copilot one.
- **Commits, pushes, Rally and Confluence writes** still require explicit user approval, as stated in the
  imported rules.
