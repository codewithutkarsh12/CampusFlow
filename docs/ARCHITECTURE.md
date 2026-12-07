# CampusFlow architecture

The domain-first client-side modular monolith is intentionally small. `src/domain/types.ts` defines entities; `engine.ts` handles validation, affected-session detection, candidate search and ranking. `src/application/state.ts` is a deterministic state-transition and validation layer. `src/infrastructure/dataset.ts` generates a bounded, synthetic seed. `src/solver.worker.ts` runs the engine away from the main thread; `src/main.ts` renders the interface and coordinates the worker and LocalStorage. The source has no external runtime dependencies.

## Flow

User selection → validated disruption → immutable baseline → freeze unaffected sessions → candidate filtering → bounded search → full independent validation → rank top three → render differences → explicit apply → revalidate plan/recompute cost → persist. Undo restores pending disruption; reset ends it. Monotonic revisions prevent stale-plan replay within a scenario and storage events invalidate plans across tabs on a best-effort basis.

## Search

For each affected session, enumerate compatible faculty, rooms and contiguous slot sequences. Filter with fixed-session occupancy and disruption restrictions. Search the fewest-candidate session first. Occupancy keys index faculty/room/group by slot; recurse with temporary assignments. The lower bound is the cost of chosen assignments plus the least assignment-only costs of remaining sessions. Since extra gap penalties are nonnegative, prune only when the bound is strictly worse than the current third-best total; ties remain eligible. Full validation does not reuse search occupancy state. A time or node budget interrupts search; an incomplete search never reports infeasible. Complexity remains exponential in the worst case, hence the four-session and 20,000-step defaults.

## Decisions

- Pure domain TypeScript and local browser persistence: no paid LLM/API/database or external runtime dependency.
- Native DOM frontend as a deliberate fallback because npm was unreachable. React/Vite migration pending if approved.
- Synthetic data only. No user dataset imports or authentication in this version.
- Worker to protect UI responsiveness. Static files can be served with the supplied Node preview script; public deployment is not authorized.
- One active disruption and bounded scenario history simplify validation and undo. Not a multi-user production administration system.

## Threat model and validation

Untrusted boundaries: form selections, worker results and persisted JSON. Disruption validation, independent full-plan validation, revision matching, bounded workloads, safe text rendering and strict persistence validation mitigate malformed inputs, stale plans, injection and resource exhaustion. State metrics are recomputed on apply. No authentication, private data, or external runtime services. Multi-tab writes remain nontransactional; use a single tab for the demo. Browser behavior and accessibility remain unverified because navigation was blocked in the execution environment.
