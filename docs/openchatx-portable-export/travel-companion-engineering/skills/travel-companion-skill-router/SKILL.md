---
name: travel-companion-skill-router
description: Route Travel-Companion development tasks to the appropriate optional engineering Skills without making them globally mandatory.
---

# Travel-Companion Engineering Skill Router

Use this router only when the active Project is Travel-Companion or the user explicitly asks for these engineering methods.

## Route by task
- Bug, regression, unexpected UI behavior, test/build failure, runtime anomaly, performance issue, or root-cause investigation: load `travel-companion-engineering.systematic-debugging`.
- Authorized implementation of a behavior change or bug fix that can be automated: load `travel-companion-engineering.test-driven-development`.
- Before claiming fixed, passing, built, released, deployed, or complete: load `travel-companion-engineering.verification-before-completion`.
- Approved multi-step work spanning components/files or multiple acceptance checks: load `travel-companion-engineering.writing-plans`.
- Combine only the Skills directly relevant to the current task. Do not load all four by default.

## Existing workflow remains authoritative
1. Follow OpenChatX initialization, Project routing, and Skill search/load gates.
2. Follow root `AGENTS.md`, relevant Rules, and the Engineering Decision Guard.
3. For Travel-Companion engineering tasks, read `docs/decisions/README.md` and the relevant Accepted ADR/specification before design, investigation, implementation, tests, or review.
4. Keep using `skills.travel-companion-evidence-efficient` when code search, debugging, cross-file analysis, review, test investigation, or preparing evidence packages requires its low-token workflow.
5. Use existing OpenChatX Code Reviewer and Subagent capabilities when justified; do not launch parallel agents or duplicate reviews just because upstream Superpowers offers them.
6. Keep the user's explicit scope, authorization, and completion criteria. Discussion is not implementation authority. A plan is not approval. Skills never authorize Git writes, database operations, commit/push, merge, release, or deployment.
7. The project's develop/main policy remains in force. Do not impose Git Worktrees, temporary branches, or a new merge/PR process.

## No unnecessary process
- Do not use brainstorming for a task whose requirements and scope are already defined by the user and Accepted ADRs.
- Do not write a plan document for a small task or simple investigation.
- Do not repeat evidence, tests, file reads, or reviews that are already valid and available.
- When test-first cannot be applied safely or meaningfully, state why and use the strongest appropriate validation; never discard valid existing code solely to comply with a ritual.
