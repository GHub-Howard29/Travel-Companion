---
name: systematic-debugging
description: Systematically investigate bugs, failures, and unexpected behavior to identify evidence-backed root causes before proposing fixes.
---

# Systematic Debugging

Adapted from obra/superpowers (MIT), tailored for the Travel-Companion OpenChatX workflow.

## When to use
Use for bugs, failed tests/builds, production anomalies, unexpected UI behavior, performance regressions, and integration problems. Load before proposing a fix.

## Process
1. **Define the observed failure.** Capture the exact symptom, environment, reproduction steps, timestamps, error messages, status codes, and affected scope. Distinguish user observation from verified facts.
2. **Reproduce or improve evidence.** Try to reproduce in the safest relevant environment. If it is intermittent or cannot be reproduced, collect bounded logs, traces, state snapshots, and component-boundary evidence. Do not invent a root cause.
3. **Trace the causal path.** Follow inputs and state through callers, hooks, services, APIs, RPCs, database and UI as relevant. Compare with a working path and recent changes. Read enough source to verify the path; search results alone are not proof.
4. **State a falsifiable hypothesis.** Explain why the evidence supports it and what observation would disprove it. Test one hypothesis at a time with the smallest safe experiment.
5. **Confirm the root cause before implementation.** If evidence is insufficient, report the strongest supported candidate and the missing evidence. Do not label a candidate as confirmed or start speculative repairs.
6. **Fix the cause with minimum scope.** Once implementation is authorized, prefer one focused change. Do not bundle unrelated refactors or fixes.
7. **Verify and record.** Add or update a regression test when appropriate, run the relevant checks, inspect the result, and record findings in the existing authoritative project record.

## Multi-component systems
For APP → Edge Function → RPC → database or other multi-layer paths, identify the boundary where observed and expected state diverge. Use safe diagnostics at each necessary boundary. Never log secrets, tokens, personal trip details, raw provider bodies, or unnecessary personal data. Do not add production instrumentation or change production systems without explicit authorization.

## Retry discipline
A failed hypothesis is evidence; revise the hypothesis rather than stacking guesses. After repeated unsuccessful fixes or evidence of shared architectural coupling, stop patch attempts and present the architectural question with supporting evidence. Do not independently reopen or change an Accepted ADR.

## Project-specific precedence
- Follow root AGENTS.md, relevant Rules, and Accepted ADRs. The decision index and relevant authoritative records remain the source of truth.
- Follow the existing `travel-companion-evidence-efficient` Skill for bounded search, selective reads, and avoiding repeated investigation.
- Investigation is not permission to modify code, data, configuration, or production.
- Preserve the user's requested scope and existing test/database/Git safety rules.
- Separate confirmed facts, hypotheses, recommendations, and unverified items in every report.
