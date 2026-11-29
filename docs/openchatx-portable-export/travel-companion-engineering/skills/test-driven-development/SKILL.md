---
name: test-driven-development
description: Use focused regression tests and a verified red-green-refactor cycle when implementing bug fixes or behavior changes.
---

# Test-Driven Development

Adapted from obra/superpowers (MIT), tailored for the Travel-Companion OpenChatX workflow.

## When to use
Use when implementing a bug fix, feature, or behavior change that can be meaningfully covered by automated tests.

## RED — establish the failing test
1. Read the relevant spec, Accepted ADR, existing tests, and current implementation.
2. Identify the user-visible or contract-level behavior that should change.
3. Add the smallest regression test that demonstrates the missing or incorrect behavior.
4. Run that test before implementation. Confirm it fails for the intended behavioral reason, not because of a typo, fixture problem, missing dependency, or environment fault.
5. Record the exact command and failure result.

## GREEN — minimal implementation
1. Implement only what is necessary to satisfy the failing test and authorized scope.
2. Preserve existing interfaces, data contracts, ADR boundaries, and compatibility requirements.
3. Run the focused test again and confirm it passes.
4. Run the relevant existing regression suite and report any pre-existing failures separately.

## REFACTOR
Refactor only after the relevant tests pass. Keep behavior unchanged and re-run the affected checks after refactoring.

## Exceptions and practical adaptation
Test-first is preferred, not a reason to damage working code or manufacture tests:
- For configuration-only, generated, disposable prototype, or UI/manual-only behavior with no viable automated seam, explain why a red test is unavailable and choose the strongest relevant validation.
- For timing, external-service, browser, Android PWA, or production-only behavior, use an appropriate isolated reproduction, contract test, integration test, or explicitly recorded manual acceptance evidence.
- If the existing test architecture cannot express the behavior safely, inspect and explain the limitation before changing test infrastructure.
- Never delete existing implementation solely because it was written before a test. Never add mocks that only test mock behavior when real behavior can be exercised safely.

## Project-specific constraints
- Follow AGENTS.md, the decision index, relevant Accepted ADRs, and the existing test scripts.
- Do not duplicate tests already owned by dedicated project verification scripts.
- Do not expand the task into test-framework refactoring or unrelated coverage.
- A passing focused test does not replace required build, regression, PWA, weather, or deployment checks.
- TDD does not authorize commit, push, merge, release, deployment, or database operations.
- Distinguish the test's actual evidence and coverage from claims it cannot establish.
