# SENTINEL Control Tower compliance audit

Audit date: 2026-12-11. Scope: source inspection of the FastAPI application, browser dashboard, test suite, and documented configuration. The build is a functional synthetic-data demo, not a production-ready governed agent platform.

## Requirement assessment

| Requirement | Status | What is implemented | Remaining gap |
|---|---|---|---|
| Agent Directory | Mostly implemented | Searchable HR, Finance, and IT agents show owner, team, version, description, and scopes. Admins can publish a version; versions are listed. | No create-agent workflow, signature/approval for publishing, or rollback. |
| Background Runner | Partial | Runs execute in background threads, persist status/steps, resume queued/running runs at startup, and pause for human approval. | In-process single-worker locking is not a durable queue. No retry/backoff, worker coordination, or robust failure recovery. |
| Long-term Memory | Partial | SQLite stores team-scoped memory; tool reads/writes pass Checkpoint; memory values are masked. User-facing reads/deletes are team-filtered. | No encryption at rest, retention policy, or production identity/consent lifecycle. |
| Agent Badges | Partial | Each run receives a short-lived signed badge bound to its agent and run; Checkpoint rejects mismatched run IDs and scope/team violations. | Agent signing keys are derived from one server secret; `jti` is not single-use and there is no revocation list. |
| Checkpoint | Partial | Every implemented tool action re-checks badge, run, scope, team, and policy. API routes also enforce signed sessions and team/role rules. | This is not yet a single shared policy-enforcement layer for all data paths; route authorization and tool Checkpoint are separate mechanisms. |
| Shield | Partial | Task input and tool output are scanned for a small set of injection/tamper patterns; email, phone, PAN, Aadhaar-like IDs, and salary fields are heuristically masked. | Heuristics are bypassable and do not replace a DLP classifier. There are no live third-party connectors or independent tool-response signatures. |
| Black Box Recorder | Partial | Evidence is redacted before persistence, event rows have SQLite update/delete blockers, and per-run hashes can be verified. | SQLite administrators can still replace/rebuild the database. No external immutable archive; recorded rationale is not private model chain-of-thought. |
| Sensitive-data demonstration | Partial / demo-safe | Only synthetic records are seeded; tool output and evidence mask selected sensitive fields. Configured model planning receives the masked task, not employee/expense database rows. | Masking is heuristic. Review and obtain consent before sending any real task text to an external model. |
| Real-time agent behavior | Implemented for the demo | Natural-language task input is planned by a configurable OpenAI-compatible provider, validated against an agent-specific tool allow-list, then executed in the background. The dashboard polls live status/evidence. | Default is the offline mock planner. A real model requires provider configuration; no external-provider live test was run. Polling is not push-based streaming. |
| API identity and access | Improved, demo-only | Password hashes and signed sessions replace username-only login; routes scope runs, approvals, and memory to roles/teams. | Demo usernames/passwords are intentionally public in the README; no SSO, MFA, rate limiting, or production user provisioning. Do not expose this demo server to an untrusted network. |

## What changed in the real-time update

- Added the natural-language task form and asynchronous task-run flow.
- Added an OpenAI-compatible planner configured by `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_API_KEY`; the default `mock` mode needs no network or key.
- Limited generated plans to known tools, allowed agent scopes, bounded IDs/values, and eight steps. Checkpoint still independently authorizes each operation.
- Masked task text before storing it or sending it to the planner, and quarantined suspicious task input before planning.
- Added dashboard polling for overview activity and active run evidence/status.
- Replaced username-only API login with password verification and role/team-aware sessions. Restricted agent publishing, approvals, and task start by role/team.
- Corrected the HR resume scope so the poisoned-resume demo reaches Shield rather than being denied before the demonstration.

## Evidence and validation

- Targeted test suite: **35 passed**.
- Dashboard JavaScript syntax check: passed with `node --check static/app.js`.
- The tests use a temporary SQLite database; the existing demo database is not reset by the test fixture.
- Local Ollama (`qwen3:1.7b`) completed an end-to-end synthetic employee lookup; the provider adapter is also covered by a mocked OpenAI-compatible response. No third-party model was called.
- The default planner remains deterministic and supports only simple read-only requests; set `LLM_PROVIDER=openai-compatible` for model-backed planning.

## Recommended next work for production

1. Replace demo passwords with SSO/OIDC, MFA, user provisioning, session revocation, and login rate limits.
2. Move runs to a durable queue/worker system with retries, cancellation, leases, and crash-safe approval recovery.
3. Use independent per-agent signing identities, single-use/revocable capabilities, and one policy-enforcement gateway for tools and data APIs.
4. Add robust DLP/classification and encryption at rest; make provider data-sharing and retention explicit.
5. Export audit events to an independently protected append-only store and add end-to-end integration tests for real connectors and configured model providers.
