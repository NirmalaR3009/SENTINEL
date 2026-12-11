# Changelog

## Real-time model-backed task flow

- Added natural-language task planning through a configurable OpenAI-compatible endpoint, with bounded plan validation and the existing Checkpoint guarding every tool step.
- Added live run/evidence polling to the dashboard and documented local/mock versus configured model use.
- Replaced username-only demo sessions with password-hash verification and team/role checks on task start, approvals, and agent publishing.
- Masked task inputs before storage/model planning, added task-input quarantine, and corrected the HR resume demo scope.
- Updated the audit with current implementation status and production gaps.

## Security hardening audit follow-up

- Added signed demo-user sessions and a protected API boundary (login plus role/team authorization).
- Removed agent-secret serialization; agent JWT keys are derived from `SENTINEL_SECRET` rather than stored per-agent keys.
- Bound badges to a run and added a JWT ID claim; tools independently re-check Checkpoint before execution.
- Redacted PII/salary-bearing evidence before persistence, made event rows SQLite append-only, and restricted run/memory/event access by team.
- Added durable agent version history and startup recovery for queued/running runs.
