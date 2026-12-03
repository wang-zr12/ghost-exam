---
inclusion: always
---

# Kiroween 2026 Project Steering Guidelines

This repository is built for **Kiroween 2026** (Submission deadline: **Fri, Dec 4, 2026 at 2:00 PM PT**).

## Mandatory Compliance Rules
- **Keep `/.kiro` tracked**: Never add `.kiro/` to `.gitignore`. Store all specs (`.kiro/specs/`), steering docs (`.kiro/steering/`), and hooks (`.kiro/hooks/`) under `/.kiro`.
- **No Secrets in Repo**: Never hardcode API keys, tokens, or credentials. Always read from environment variables (`.env` is gitignored; document keys in `.env.example`).
- **Open-Source License**: Maintain `LICENSE` at repo root so GitHub displays it in the About section.
- **Disclose Any Pre-Existing Code**: Build everything new during the submission window; explicitly document any third-party libraries or templates used.

## Judging & Product Principles
- **Real Problem, Real Impact**: Focus on a concrete, useful workflow with a clear 30-second pitch.
- **Kiro-Native Workflow**: Use spec-driven development (`requirements.md` -> `design.md` -> `tasks.md`), steering docs, and Kiro hooks so Kiro's role is unmistakable in code and demo.
- **UX ("Scare me, then make it easy")**: Pair playful/spooky Halloween polish with clean, intuitive next-step ergonomics.
- **Demo Readiness**: Optimize the primary happy path to work end-to-end in under 3 minutes with zero dead wait times and pre-seeded/logged-in demo states.
