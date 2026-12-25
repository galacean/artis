---
name: pre-commit-review
description: "Only when explicitly requested, review staged, unstaged and untracked Git changes for correctness, architecture, design and code quality. Report actionable findings by severity without editing or committing."
allowed-tools: Bash, Read, Grep, Glob, LS
---

# Pre-Commit Review

## Scope

Use this read-only review only when the user explicitly invokes `/pre-commit-review`, `$pre-commit-review` or the skill by name. A general request for a code review does not invoke this skill.

- Review staged, unstaged and untracked files by default. Honor an explicit commit, branch or diff range.
- If a file has staged and unstaged changes, distinguish the commit candidate from additional working tree changes.
- Review changed lines and the direct context needed to verify their impact. Report existing problems only when the change exposes them or makes them reachable.
- Do not edit, delete, format, stage, stash, switch branches or commit. Avoid installs, lockfile changes, watch processes, development servers, deployments, database migrations and other state-changing commands.
- Leave commits to `git-commit` or `quick-commit`. Exit this read-only workflow before implementing a requested fix.

## Validation depth

Use **Standard** mode by default. Inspect the changes, their immediate context and the affected packages. Select the smallest relevant set of checks.

- For Markdown, CSS, static assets or documentation, retain `git diff --check`. Only build if the change affects HTML, build configuration or asset injection, and only where a read-only check is possible.
- For TS or TSX in one package, use its declared no-emit checks, targeted tests and lint on changed files.
- Changes to HTML, entry points, Vite or bundler settings, virtual modules, product configuration or asset paths also call for build verification. Identify any checks that would write files and explain the resulting gap.
- For shared packages, protocol changes, workspace configuration, lockfiles or cross-package paths, widen type checks and tests according to the dependency graph.

Use **Full** mode when the user asks for CI-level validation, multiple workspaces cannot be covered by smaller checks, or failures call for wider investigation. Explain why. Skip commands that would write files or keep running.

Batch independent reads. Check both sides of the index and avoid rereading full diffs when the output is truncated. Start with metadata, then inspect focused diffs with `git diff --unified=3`. Read new untracked files in full. For large CSS, generated files and assets, inspect only relevant details. Run rename detection when deletions, renames or binary changes make the diff ambiguous. Avoid duplicate package and aggregate checks. Keep logs short and include relevant failure locations.

## Evidence

Each finding needs a category, location, observed behavior, impact, severity and recommended action. Support design and quality findings with concrete dependency, ownership, duplication, complexity or maintenance costs. Distinguish observations from assumptions.

- Check whether each untracked file belongs in the proposed change.
- Consider public APIs, reflection, dynamic imports, configuration, code generation and test entry points before calling code dead. Use **Question** or omit it if evidence is insufficient.
- Exclude formatting preferences, personal naming choices and hypothetical risks. Combine duplicate issues and describe a minimal reproducible case.
- Ask about unclear scope without treating it as a confirmed defect.
- Skip generated files, vendored dependencies and build output unless they are explicitly part of the deliverable.

## Severity

- **Block** covers a demonstrated build or type failure, functional regression, data loss, permission or security regression, or a broken required release gate.
- **Should Fix** covers high-confidence problems with correctness, cleanup, contracts, configuration, coupling, abstraction or test coverage that should be addressed before committing.
- **Nice to Fix** covers concrete avoidable maintenance costs, cognitive load or repetition with no immediate behavior change. Explain the benefit.
- **Question** covers semantics, compatibility, scope or architectural tradeoffs that need clarification. Describe the available options and their costs.

## Workflow

### 1. Identify the change set

```sh
git rev-parse --show-toplevel
git status --short
git diff --stat
git diff --cached --stat
git diff --name-status
git diff --cached --name-status
git ls-files --others --exclude-standard
git diff --check
git diff --cached --check
```

With an existing HEAD, use `git diff --find-renames HEAD` if necessary. For an initial commit or a project without HEAD, inspect the index and working tree directly. Confirm deletions, renames, binary files and untracked files individually.

### 2. Identify project conventions

Read the relevant package metadata, workspace filters, lockfile, scripts, TypeScript references, bundler aliases, environment variables and entry points. Check hooks, CI, ignore rules and path coverage for new packages. Prefer declared project commands and tools. Do not install new tools.

For cross-package imports, type references and `tsconfig` includes, check the provider's `package.json` exports. Flag consumers that reach into another package's `src` directory when a public entry point exists. A workspace alias may resolve that entry to source during development. Verify that types still resolve before the dependency is built.

When the diff changes how Artis connects to a service, calls an API, registers a host, or shares capabilities across hosts, read [App Service review](references/app-service.md). Include changes to proxy settings, pairing, service contracts and deployment paths. Skip this reference for unrelated UI or content changes.

### 3. Review behavior and contracts

1. **Build and interfaces**. Check imports and exports, callers of renamed or deleted paths, types and schemas, API fields, defaults, status codes, error semantics, scripts, workspace filters, lockfiles, TypeScript references, bundling, CI and staged-file checks.
2. **Runtime and safety**. Trace nulls and boundaries, errors, concurrency, retries, cancellation, permissions and failures. Confirm cleanup of listeners, subscriptions, timers, workers, connections, file handles, temporary directories and browser resources. Check compatibility branches for an explicit scope, tests or removal condition.
3. **Architecture and design**. Check ownership, dependency direction, cycles, coupling, implicit global state and duplicate sources of truth. Evaluate abstractions against actual differences and reuse. Check extension points, invariants and observability. For design findings, read the relevant callers or neighboring modules without expanding into unrelated refactoring.
4. **Clarity and maintainability**. Look for deep nesting, repeated work, hidden side effects, unnecessary state, overly broad types and needless wrappers. Follow local naming conventions for SDK, UI, APP, HTML, API, URL, HTTP, XML, CSS, JS, TS, CLI, CPU, GPU, JSON, MCP, ACP, DOM and AI. Preserve established identifiers, brand and platform spellings such as `OpenAI`, `IncomingHttpHeaders`, external protocol fields, and the repository's lower-case first word in camelCase. Explain the cost of any proposed simplification.
5. **Scope and dead code**. Check unused variables, unreachable branches, isolated state, commented-out code, stale TODOs and one-off abstractions. Identify unrelated file moves, broad formatting or generated changes using the user's request and diff history.
6. **Tests**. Check whether tests exercise contracts, edge cases and failures. Consider how fixtures, mocks, snapshots or parameterization could hide mismatches. Flag new paths existing validation cannot reach.

### 4. Run read-only checks

Record the results of both diff checks. Use declared lint, no-emit type checks and targeted tests where safe. Explain any skipped, incomplete or failed checks and the remaining risk. Passing checks do not replace inspection.

## Report

Write findings first, sorted by severity, file and line number. State when a severity has no findings. If no finding is confirmed, say so and summarize coverage and remaining risks. Call out unverified assumptions as questions.

```markdown
## Block
- [Category] path/to/file.ts:42 — Observed behavior, impact, evidence and recommended action.

## Should Fix
- [Category] path/to/file.ts:42 — Observed behavior, impact, evidence and recommended action.

## Nice to Fix
- [Category] path/to/file.ts:42 — Maintenance cost, evidence and suggested improvement.

## Question
- [Design] path/to/file.ts:42 — Decision needed, available options and tradeoffs.

## Overview
- Staged, unstaged and untracked scope, file and line counts.
- Project conventions, package manager and relevant commands.
- Checks run, results and any checks skipped with reasons.

## Configuration and validation
- Build, types, tests, lint, hooks, CI, lockfile and ignore-rule coverage.
```

## Related skills

Leave branching, staging, confirmation and commits to the commit workflows. Do not automatically invoke `execute-plan`, `plan-as-html` or turn review findings into an implementation plan.
