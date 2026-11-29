---
name: verification-before-completion
description: Verify fresh command output and acceptance evidence before reporting work as fixed, passing, or complete.
---

# Verification Before Completion

Adapted from obra/superpowers (MIT), tailored for the Travel-Companion OpenChatX workflow.

## Core rule
Do not claim that a change is fixed, tests pass, a build succeeds, or a task is complete without fresh evidence that directly supports that claim.

## Verification procedure
1. **Translate the claim into proof.** Identify the exact acceptance criteria and the command, test, UI observation, log, or deployment evidence that can establish each one.
2. **Run the appropriate check now.** Use the narrowest meaningful check first, then all broader checks required by AGENTS.md, the relevant ADR, and project test policy.
3. **Inspect the full relevant result.** Check exit code, failure count, warnings, skipped tests, environment and target. Do not rely only on a tool's success wrapper or another agent's statement.
4. **Match evidence to claim.** A unit test does not prove production behavior; HTTP 200 does not prove end-to-end success; build success does not prove Android PWA update handoff; static UI inspection does not prove data persistence.
5. **Check the requested scope.** Verify each acceptance item independently and identify anything not covered.
6. **Report precisely.** State what passed, failed, was not run, or remains unverified. Link findings to the actual command/output or authoritative record where appropriate.

## Evidence freshness
Re-run a check when the code, fixture, environment, configuration, or deployment version relevant to that check has changed. Do not repeat checks whose inputs and environment are unchanged and whose evidence remains valid within the current task.

## Project-specific constraints
- Follow AGENTS.md and all relevant ADR acceptance criteria and dedicated test scripts.
- Respect host-specific Node.js version and PATH requirements.
- Preserve production data boundaries, Supabase migration safety, PWA lifecycle checks, and weather-chain evidence requirements.
- Do not claim full acceptance from partial checks, clean diffs, metadata, or tool success alone.
- Verification is not authorization to commit, push, merge, tag, release, deploy, or modify databases. Follow explicit user instructions and project authorization rules for those actions.
- If evidence cannot be collected safely, report the exact limitation instead of overstating completion.
