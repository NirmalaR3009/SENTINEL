# SENTINEL

SENTINEL is a governed control-tower prototype for fictional HR, Finance, and IT agents. It demonstrates how an organisation can discover agents, limit their permissions, run work in the background, isolate team memory, require approvals, and audit every action.

> **Use synthetic data only.** This repository is a local demonstration and is not production-ready for real personal or confidential information.

## Table of Contents

- [Features](#features)
- [Architecture](#architecture)
- [Requirements](#requirements)
- [Installation](#installation)
- [Configuration](#configuration)
- [Run the Application](#run-the-application)
- [Sign-In Accounts](#sign-in-accounts)
- [Using the Dashboard](#using-the-dashboard)
- [Synthetic Tasks](#synthetic-tasks)
- [Safety and Governance](#safety-and-governance)
- [Testing](#testing)
- [Project Structure](#project-structure)
- [Known Limitations](#known-limitations)
- [Adding a Tool](#adding-a-tool)
- [Credits](#credits)

## Features

### Agent Directory

- Searchable agents organised by team
- Agent descriptions, owners, teams, tags, versions, and status
- Published agent scopes visible to authorised users
- Admin-controlled agent publishing

### Background Execution

- Tasks execute outside the HTTP request
- Runs persist in SQLite
- Long-running tasks can pause and resume
- High-risk operations can wait for human approval
- Active runs retain status and replay information

### Long-Term Memory

- Team-scoped memory persisted across sessions
- Non-admin users can only view memory belonging to their team
- Memory entries can be forgotten through the dashboard
- Sensitive evidence is masked before storage

### Security and Accountability

- Short-lived, signed agent badges
- Central Checkpoint validation for tool actions
- Team, action, resource, and argument-limit enforcement
- Shield checks for prompt injection and tampered results
- Append-only, hash-chained Black Box event records
- Recorder integrity verification

### Dashboard

- Theme with persisted light/dark preference
- Live activity and run-status updates without full-page reloads
- Stable Chart.js activity visualisation
- Agent, run, approval, memory, policy, and recorder views

## Architecture

SENTINEL uses a FastAPI application, SQLite persistence, background Python threads, and a browser dashboard.

```text
Browser Dashboard
      |
      | HTTP and session token
      v
FastAPI API
      |
      +--> Agent Directory
      +--> Background Run Runner
      +--> Task Planner
      +--> Checkpoint
      +--> Shield
      +--> Human Approval Service
      +--> Scoped Memory
      +--> Hash-Chained Recorder
      |
      v
SQLite: agents, users, runs, approvals, memory, evidence, and synthetic records
```

The normal task flow is:

1. A user submits a task for an agent from **Overview**.
2. The planner creates a constrained tool plan.
3. The run receives a signed agent badge.
4. Every planned action passes through Checkpoint.
5. Shield inspects task text and tool output.
6. Allowed actions execute; unsafe or out-of-scope actions are blocked.
7. Sensitive operations may pause for approval.
8. The recorder writes the run decisions and evidence in sequence.

## Requirements

- Windows PowerShell or another Python-compatible shell
- Python 3.11 or newer
- `pip` and `venv`
- A modern browser

Optional:

- A compatible chat-completions service for remote task planning
- Ollama or another local planner service

## Installation

Clone or open the project directory, then create and activate an isolated environment:

```powershell
cd "C:\path\to\Vlinder"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

Generate a strong secret and add it to `.env`:

```dotenv
SENTINEL_SECRET=replace-with-a-long-random-secret
```

A development secret is not acceptable for a shared or internet-accessible deployment.

## Configuration

Copy `.env.example` to `.env`, then configure the variables below.

### Required

| Variable | Required | Purpose |
|---|---:|---|
| `SENTINEL_SECRET` | Yes | Master HMAC/JWT key used to sign sessions, agent badges, and tool signatures |

`SENTINEL_SECRET` must contain at least 32 bytes. The application does not accept an empty, placeholder, or short value.

Generate a value locally with Python:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Do not commit or print the generated value to source-control logs.

### Offline Planner

The default mock planner requires no external service:

```dotenv
TASK_PLANNER_MODE=mock
SENTINEL_SECRET=replace-with-a-long-random-secret
```

The mock planner supports simple, read-only lookup tasks.

### Remote Planner

To use a compatible chat-completions endpoint:

```dotenv
TASK_PLANNER_MODE=remote
TASK_PLANNER_URL=http://localhost:11434/v1
TASK_PLANNER_ENGINE=<engine-or-model-name>
TASK_PLANNER_TOKEN=
SENTINEL_SECRET=replace-with-a-long-random-secret
```

Keep credentials in `.env` and never place tokens in browser code or commit `.env` to source control. Restart the server after configuration changes.

The configured service receives only planning context and must return a constrained JSON plan. It cannot call tools directly. Every proposed action is validated again by the local planner and Checkpoint.

## Run the Application

Initialise or refresh the synthetic database:

```powershell
python seed.py
```

Start the server:

```powershell
uvicorn app.main:app --reload
```

Open:

```text
http://127.0.0.1:8000
```

Stop the server with `Ctrl+C`.

## Render Deployment

Use these settings in a Render Web Service:

- **Runtime:** Python
- **Build command:** `pip install -r requirements.txt`
- **Start command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health check path:** `/api/health`

Configure these environment variables in Render under **Environment**:

| Variable | Required | Value |
|---|---:|---|
| `SENTINEL_SECRET` | Yes | A unique random value of at least 32 bytes |
| `TASK_PLANNER_MODE` | No | `mock` for offline planning; `remote` for a chat-completions service |
| `TASK_PLANNER_URL` | When remote | The compatible chat-completions base URL |
| `TASK_PLANNER_ENGINE` | When remote | The remote engine or model identifier |
| `TASK_PLANNER_TOKEN` | When required | The remote planner access token |

To configure Render:

1. Open the service in the Render dashboard.
2. Open **Environment**.
3. Add `SENTINEL_SECRET` as a secret environment variable.
4. Paste a generated value; do not use the placeholder text from `.env.example`.
5. Add remote planner variables only if remote planning is enabled.
6. Save changes and deploy/restart the service.

Do not upload `.env` to Render. Render environment variables are injected into the process, and `python-dotenv` loads `.env` only as a fallback because process variables are not overridden.

### Render Database Note

The application uses `sentinel.db` in the repository directory. Render's default filesystem is ephemeral and the database may be reset during redeploy or instance replacement. Attach and configure a persistent disk, or migrate to managed SQLite/PostgreSQL storage, for durable runs and audit records.

## Sign-In Accounts

These accounts are development-only fixtures:

| Account | Password | Role | Team |
|---|---|---|---|
| `admin` | `admin-demo-pass` | Admin | All |
| `auditor` | `auditor-demo-pass` | Auditor | All |
| `hr_user` | `hr-demo-pass` | Team user | HR |
| `finance_user` | `finance-demo-pass` | Team user | Finance |
| `it_user` | `it-demo-pass` | Team user | IT |

Do not expose these accounts on an untrusted network. Replace them with managed identity and password controls before production use.

## Using the Dashboard

### Overview

- View run, blocked-action, approval, and activity totals
- Start a task for one of the published agents
- Monitor the safety-decision chart
- View recent activity

### Agents

- Browse or search the agent directory
- Review owner, team, version, tags, and badge scopes
- Start work for an agent directly from its card

### Runs

- View run status and task history
- Open replay details
- Download recorded run evidence as JSON

### Approvals

- Review tasks paused for human approval
- Approve or reject within the user's team boundary

### Memory

- View team-scoped memory
- Forget entries where permitted

### Black Box

- Review append-only recorder activity
- Verify the hash chain remains intact

### Policies

- Admins can edit the policy document
- Policy changes affect subsequent Checkpoint decisions

## Excel Import

Use **Import** to load synthetic workbook data into the existing datasets:

- Employees require `id`, `name`, `email`, `phone`, `pan`, `aadhaar`, `salary`, and `team`.
- Expenses require `id`, `claimant`, `amount`, `status`, and `team`.
- Tickets require `id`, `requester`, `title`, and `status`.

The workflow is:

1. Select the team dataset.
2. Download the matching Excel template.
3. Fill in synthetic rows and save as `.xlsx` or `.xlsm`.
4. Upload the workbook and choose **Preview import**.
5. Review valid/invalid rows, then choose **Confirm import**.

Imports are team-scoped. HR users cannot import Finance or IT data, Finance users cannot import HR or IT data, and IT users cannot import HR or Finance data. Admin users may import all datasets. Files are limited to 5 MB, valid rows are previewed, invalid workbooks are rejected, and committed imports are recorded in the audit stream.

## Synthetic Tasks

The database contains fictional records only:

- 20 employees
- 15 expense claims
- 10 IT tickets
- 3 resumes

Example tasks:

```text
Look up employee 2
Find expense 1
Look up ticket 1
Remember that the Finance team is preparing its quarterly review.
```

Use fictional record IDs and synthetic text. Do not enter real employee data, financial information, credentials, or confidential documents.

## Safety and Governance

### Agent Badges

Every run receives a signed identity containing the selected agent and run identifier. The badge is checked before tool execution instead of relying on shared credentials.

### Checkpoint

Checkpoint validates:

- The authenticated user
- The agent badge
- The run identifier
- Team ownership
- Resource and action scope
- Tool arguments and policy limits

### Shield

Shield is designed to detect:

- Prompt-injection instructions in tasks or records
- Attempts to send sensitive information to external recipients
- Cross-team or out-of-scope operations
- Tampered or suspicious tool output

### Evidence and Privacy

Recorded evidence is masked and has an append-only, hash-chained event history. Team members cannot view another team's memory or runs through normal team permissions.

Heuristic redaction is not a complete data-loss-prevention solution.

## Testing

Run the complete regression suite:

```powershell
python -m pytest -q
```

Expected result:

```text
35 passed
```

Tests cover:

- Authentication and API authorisation
- Checkpoint scope decisions
- Signed agent badges
- Team memory isolation
- Prompt-injection and tampering protection
- Event-chain integrity
- Task planner validation
- Human approval and pause/resume behaviour

## Project Structure

```text
app/
  main.py       FastAPI application, persistence, runner, and control plane
  planner.py    Tool-plan creation and validation
  policies.yaml Default policy configuration
static/
  index.html    Dashboard shell
  app.js        Navigation, task submission, polling, and replay
  styles.css    Light/dark responsive dashboard styles
seed.py         Initial synthetic database records
requirements.txt
.env.example
README.md
tests/
  test_sentinel.py
```

## Known Limitations

This prototype uses:

- One Python process and SQLite
- Python threads rather than a durable distributed queue
- Polling rather than WebSockets or server-sent events
- Development-only credentials
- Signed but not centrally managed agent badges
- SQLite rather than encrypted or independently immutable storage
- Heuristic PII masking rather than enterprise DLP

Before production use, add:

- A managed identity provider and MFA
- Durable queue and worker infrastructure
- Secret and key management
- Database and evidence-store encryption
- An external immutable audit store
- Stronger classification and DLP
- Resource-level access controls and approval workflows
- Connector authentication and retry policies
- Per-tool integration tests and operational monitoring

## Adding a Tool

To add a new tool safely:

1. Add its resource, allowed actions, and argument schema to `app/planner.py`.
2. Implement the tool in `perform()` in `app/main.py`.
3. Add only the required scope to the relevant agent in `init_db()` or agent publishing code.
4. Add policy limits and validation where applicable.
5. Add an allow case, deny case, tampering case, and argument-boundary test to `tests/test_sentinel.py`.
6. Update this README and the agent description if the directory-facing behavior changes.

Never grant tools permissions outside the team or operation that requires them.

## Credits

- FastAPI and Uvicorn
- PyJWT
- Pydantic
- pytest and HTTPX
- python-dotenv
- Tailwind CSS CDN
- Chart.js CDN
- Google Fonts Inter
- Python standard-library SQLite, HMAC, and SHA-256
