<!--
Sync Impact Report
Version: template → 1.0.0 (initial draft).
Added: five repository-derived principles, development constraints, and verification.
Removed: template placeholders and illustrative rules.
Follow-up: ratification date pending. Existing project instructions govern in the interim.
-->

# MacFlow Constitution

## Core Principles

### I. Preserve the Project and Its Data

A change MUST preserve existing project records, user-edited prompts, workspace boundaries, and the behavior of existing entry points outside its approved scope. Compatibility defaults belong at the input boundary. Destructive production operations require the explicit authorization in [AGENTS.md](../../AGENTS.md).

### II. Follow the Real Request Path

Trace the user action through the active application, service, and provider before changing the request contract. Reuse existing settings, data access, APIs, and adapters wherever they preserve correctness. Validate inputs at trust boundaries and verify capability at the component that supplies it.

### III. Make Integrations Reproducible

Keep Huobao changes in the MacFlow integration layer and its preparation pipeline. Treat the pinned upstream checkout as reference input. A prepared build MUST apply the same changes in supported installation paths and preserve existing user data during upgrade.

### IV. Preserve User Intent and Control

User-edited settings and source content remain authoritative. Operations that act on a project MUST use its authorized, current scope. An AI task MUST receive the inputs needed to run in a fresh conversation when its workflow requires independent execution. The UI MUST report missing inputs, unsupported capabilities, and actual results accurately.

### V. Verify the Changed Workflow

Use the repository's existing builds, type checks, and targeted manual verification. Respect the test and check boundaries in [AGENTS.md](../../AGENTS.md). Verify settings and persistence against isolated data. Report functional results separately from build results and state what remains unverified.

## Development Constraints

Follow [AGENTS.md](../../AGENTS.md), [MacFlow development guidance](../../docs/macFlowDevelopment.md), and the [Huobao integration guide](../../docs/huobaoDrama.md). Reuse project components and languages. Keep provider credentials in the existing connection layer and exclude them from saved AI context, diagnostics, and examples.

## Development Workflow

Define the expected behavior and acceptance scenarios in the feature spec. Derive the implementation plan from the pinned source, map work to the requirements, and record actual verification before claiming completion.

## Governance

This document records project practice for Spec Kit. Explicit user instructions and applicable repository rules govern its use. Update principles only when project practice changes, record the rationale, and review affected feature plans. Use major versions for incompatible principle changes, minor versions for new or materially expanded principles, and patch versions for wording and corrections.

**Version**: 1.0.0 | **Ratified**: TODO(RATIFICATION_DATE) | **Last Amended**: 2026-12-02
