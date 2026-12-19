# OQ Village — engineering review (19 December 2026)

Scope: source review of supplied ZIP (17 files, 15 JS modules, 10 fixture cases); no live Claude runtime or original persisted database supplied. Scores are qualitative assessments, not benchmarks. New edition scores are provisional because browser integration tests remain unexecuted.

| Dimension | Original /10 | Portable /10 | Basis |
|---|---:|---:|---|
| Creative world / information architecture | 9.0 | 9.0 | Evidence mines, differentiated halls, receipts, multiple navigable modes; source review only |
| Decision discipline | 8.5 | 8.5 | Evidence classes, receipts, explicit drafts and independent-looking lenses correctly labeled one worker |
| Code organization | 6.5 | 7.0 | Modules by feature, but global namespace and 100KB+ UI file; portability adapter separated |
| Persistence and portability | 3.0 | 7.5 | Original depended on embedded database; now browser-local fallback, backups, stale-tab detection |
| AI provider independence | 2.5 | 6.0 | Original Claude-only live API; now manual dual-assistant workflow; no automatic provider integration |
| Collaborative development | 3.0 | 7.5 | Shared Git contract, branch/PR protocol, validation workflow; repository not provisioned yet |
| Autonomous execution | 4.5 | 4.5 | Original foreground scheduling, gated by model/store; no demonstrated 24/7 execution |
| Testing and release confidence | 3.0 | 6.0 | No supplied tests; seven passing Node checks, syntax checks, browser suite authored but blocked |
| Privacy / operational safety | 6.0 | 7.5 | Explicit approvals, demo seed, local backups; no auth or encryption, personal roster remains |
| **Mean (equal weight)** | **5.1** | **7.1** | Rounded, subjective. Not a production certification. |

## Findings
1. **Critical portability**: `js/ui.js` uses `window.claude.use('db'|'sample'|'dictation')`. In an ordinary browser original edits were session-only and Claude requests failed. Added explicit local storage fallback and manual model handoff; embedded integration retained, not retested.
2. **Critical shared-state gap**: a static website is not shared state. Source is shareable through Git; case state is exportable. A true shared workspace still requires authenticated backend, per-record revisions, transaction semantics, backups, policy and role permissions. Do not confuse a public URL with shared memory.
3. **Autopilot**: existing scheduler requires foreground page and provider, cools failures and budgets calls. No evidence of durable scheduled steward. Lease fallback favors progress if acquisition fails; change to fail-closed before multi-user automation. UI now prevents enabling without provider; automatic restoration of autopilot removed.
4. **Evidence semantics**: original seed labels fixtures as fixtures and receipts as owner-recorded. The receipt is a human assertion, not independent proof. Keep it gated. Pasted external answers remain drafts and never get a model run receipt.
5. **Maintenance**: global OQ object and script order tightly couple world, UI and runtime. Keep stable interfaces, then extract store, orchestration, and rendering in small tested PRs. Lithuanian lexicon/regression and game physics need targeted fixtures.
6. **Privacy**: original ten cases reflect personal operations even though labeled fixtures. Replaced with four fictional examples, anonymized learner display name; no original case content in portable seed. The roster retains names/theme references and source has personal workflow assumptions; owner should review before publication. Export includes private user data; store is plain localStorage (not encrypted), no public uploads, no assistant auto-sync.
7. **Supply chain**: optional 3D uses externally loaded Three.js r128; Google fonts external. Review dependencies, pin audited hashes or vendor verified copy and add CSP before production; no credentials in client. No independent vulnerability scan conducted.

## Next milestones
- P0: run browser CI and fix regressions, review public content, provision private source repo and authorize assistants.
- P1: explicit shared case schema and versioned authenticated store (optimistic concurrency, durable audit trail, user roles, restore), with private fixtures and clear data retention.
- P2: server-side provider adapters for model calls, per-model cost visibility and strict budget/approval gates, no embedded model keys; only opt in with provider terms/costs reviewed.
- P3: worker queue with leases, retry/idempotency, scheduled execution and cancellation; deployment observability. Do not claim autonomous work until testable receipts exist.
- P4: modularize UI, accessibility, WebGL fallback, benchmark startup and memory, test learner/evidence graph. Preserve world experience.

## Validation
- 16 JavaScript files: node --check succeeded.
- 7 Node tests: passed (storage round trip, stale tab detection, schema rejection, ID integrity, project subpath isolation, script paths and fixture seed checks).
- Playwright browser smoke: attempted; executable unavailable (system Chromium wrapper pointed to a missing binary). CI includes browser installation and smoke test.
- No deployment, 3D rendering, embedded Claude runtime, or live model execution verified.
