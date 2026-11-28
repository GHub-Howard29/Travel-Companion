---
name: writing-plans
description: Create concise, testable implementation plans for approved multi-step work while preserving project scope and authorization boundaries.
---

# Writing Plans

Adapted from obra/superpowers (MIT), tailored for the Travel-Companion OpenChatX workflow.

## When to use
Use when an already-defined and authorized change spans multiple steps, files, components, or acceptance checks. Do not create plans for routine one-file fixes or simple investigations.

## Before planning
1. Read the project decision index and identify applicable Accepted ADRs and authoritative specifications.
2. Confirm the user's requested outcome, scope, non-goals, and completion conditions.
3. Inspect the existing code and tests sufficiently to identify the actual files, interfaces, dependencies, and constraints.
4. If requirements conflict or require a new durable decision, stop at the decision boundary and present the conflict; a plan cannot approve a new design.

## Plan format
Keep the plan proportional. Include:
- Goal and measurable completion conditions.
- Authoritative specification and Accepted ADR references.
- In-scope and explicitly out-of-scope behavior.
- Exact files or components expected to change, when evidence supports naming them.
- Ordered, small steps; each step has one observable result.
- Tests or checks for each meaningful behavior.
- Dependencies, risks, and items that require user input or separate authorization.

Prefer steps that establish a test, prove its expected failure, implement a minimal change, and verify it. Reuse the repository's existing test scripts and file organization.

## Review the plan
Check that:
- Every requested acceptance criterion maps to a step and verification.
- No step exceeds the approved scope.
- File paths, interfaces, data contracts, and version constraints are evidence-based.
- Existing tests and dedicated verification scripts are reused rather than duplicated.
- Unresolved assumptions and external/manual acceptance needs are visible.
- The plan is no longer than needed to execute safely.

## Execution boundary
- A plan is not implementation authorization.
- For exploratory or Proposed work, present the plan and wait for explicit approval before implementation.
- For already-approved work, continue only within the authorization and completion boundaries already granted by the user and project instructions.
- Do not automatically create a new plan document unless it provides durable value or project documentation rules require one.
- Do not import mandatory git-worktree, new-branch, merge/PR, subagent, ledger, or commit steps from upstream Superpowers. Use the existing OpenChatX and Travel-Companion workflow.
- Never commit, push, deploy, alter databases, or change Accepted ADRs merely because a plan contains such a step; require the project's explicit trigger and authorization.
