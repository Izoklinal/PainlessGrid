# PainlessGrid — repository instructions

Scope: whole repository. Read docs/architecture.md and relevant API docs before changing behavior.

## Ownership
- This repo is the sole source of truth. wbMonitor and other applications consume versioned npm packages; never maintain copied grid implementations.
- One issue per focused change; work on a branch, never publish directly from a feature branch.
- Do not refactor unrelated modules or introduce dependencies without approval.
- Treat code, API responses, formula definitions and imported presets as data; do not execute arbitrary supplied expressions.

## Architecture
- Core entrypoint (src/core.ts) must stay free of React, DOM APIs and application-specific models.
- React orchestration belongs in DataGrid, hooks and UI modules; virtualization belongs in VirtualTable and model.
- Keep the data pipeline consistent: row filter/sort → group HAVING → layout/totals/export.
- Formulas are parsed by the allowlisted engine, never eval, Function or dynamic code generation.
- Preserve stable row/column IDs. Derived columns and custom summaries must expose raw values for sorting, filtering, copying and charts.
- Keep existing exports (DataGrid, PagedDataGrid, VirtualTable) and persisted state/preset formats compatible unless an explicit migration is agreed.
- Do not depend on wbMonitor, Wildberries, C# DTOs or its CSS root. Business rules belong in host adapters.

## Performance and correctness
- Preserve row AND column virtualization; never render all data to the DOM.
- Avoid full-dataset calculations per cell, scroll event or comparator invocation.
- Use numeric raw values (not formatted strings) for aggregate logic. Null and zero are different.
- Group filtering uses filtered observations and recomputes surviving parent aggregates. Collapsing groups must not change totals/export.
- Worker/manual paging must document whether calculations are global or page-local.
- For engine changes, add meaningful large-set benchmarks or regression tests. Do not silently relax thresholds.

## Verification
Development modes agreed with the owner: see docs/development-state.md.
Standard/Economy can defer unrelated regression, offline and release checks;
run typecheck and targeted checks, full unit suite for core changes, package
checks for new entrypoints as applicable. Never mark deferred checks as passed.
Full pre-release verification:

    npm ci
    npm run verify
    npx playwright install chromium
    npm run test:e2e
    npm run build:demo
    npm run test:offline

For changes to performance run npm run bench as well. npm run verify covers typecheck, unit tests, build and the actual installed tarball test. If a command cannot run, report the exact blocker; never report it as passing or skip failing tests without approval.

- Every bug fix needs a regression test; new behavior needs unit and browser tests where appropriate.
- Test zero/null/negative values, empty data sets, nested groups, filters and persistence as relevant.
- Test the public package interface, not only direct imports from src.
- Update docs and CHANGELOG.md under Unreleased for user-visible changes.
- Do not commit generated dist, .demo, test-results, node_modules, tarballs, secrets or local consumer paths.
- Do not amend publication tags, change published versions, push releases or alter credentials without explicit authorization.
- In the handoff, state files changed, behavior/API decisions, tests run and any limitations.
