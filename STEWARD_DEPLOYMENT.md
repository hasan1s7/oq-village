# Private steward deployment contract

This is a deployment design, not a running job. The public repository contains application code, documentation and synthetic fixtures only. Do not put case content, operational snapshots, prompts containing personal context, work logs, credentials, or run state into git, issues, pull requests, CI logs, or public artifacts.

## Separate the two jobs

- Repository checks: GitHub can test the code, migrations and adapter against disposable fixtures. It cannot check or advance deployed cases. Don't try to pass cases through GitHub or expose Postgres to make that runner work.
- Village operations: run a distinct, six-hour, single-pass job in a trusted environment with private access to the new Village database. The existing steward keeps its existing scheduler and storage. Start the new Village with synthetic cases; don't import or process an existing live case in both systems. An intentional cutover requires a case-level ownership check and a private backup.
- Load the existing operating policy from private configuration. Do not broaden its allowed external actions or publish the original task definition. The run must stop if private storage or its authorized reasoning runtime is unavailable. Don't treat an attempted run or generated proposal as evidence of completed case work.

## Required adapter behavior

1. Read a consistent, paginated snapshot. Count all eligible cases; work at most six. Order `DECIDE`, `WAITING`, `CHECK`, then other statuses; tie-break by documented deadline, oldest unprocessed input, then ID. Skip completed cases and any case with a fresh open question. Compare UTC instants. A prior steward write does not count as owner input.
2. A question stays fresh if younger than 48 hours or the documented case deadline has not passed. A stale ask is not an answer. A fixture gets at most one open request for true input, never a reasoning run. For real cases use only supplied evidence, label new reasoning as inferred, and write at most one material advancement and one question. Preserve the stronger challenge and subject the proposed move to a concrete counterexample and smallest check.
3. Recheck version, eligibility and inbox immediately before an atomic transaction. Save approved fields, related question and reasoning receipt together, using unique IDs. Keep case completion receipts, the owner's next action and commitments off limits. Do not send or act externally. Abort on a refused or unresolved write; do not claim success on failure. Keep the owner brief and final heartbeat in private storage; idle runs do not replace the brief.
4. The existing shared server intentionally scopes agent tokens to assigned tasks. Do not repurpose owner credentials, expand the public state endpoint, or allow a model to mutate arbitrary state. A private adapter may propose a narrowly typed patch; deterministic code should validate the patch, enforce revision checks and record the write.

## Activation gate

- Verify durable Postgres, private connection and least-privilege role. Configure provider only if private case processing with that provider is approved; use a hard budget and no default external calls. Do not create paid resources automatically.
- Test fresh and stale asks, owner-vs-steward timestamps, six-case ordering, fixtures, duplicate delivery, a concurrent owner edit, and rollback on a rejected write. Prove first with disposable Postgres that one synthetic case advances, one receipt lands, and a retry cannot duplicate it. Check that operational data does not appear in deploy and CI logs.
- Enable a separate schedule only after the private dry run succeeds. Roll back by disabling the new schedule; leave the old steward and the original store alone.
