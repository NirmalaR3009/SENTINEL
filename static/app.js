const pages = ['Overview', 'Agents', 'Import', 'Runs', 'Approvals', 'Memory', 'Black Box', 'Policies'];
let current = 'Overview';
let controlToken = sessionStorage.getItem('sentinel-session') || '';
const watchers = new Map();
const $ = selector => document.querySelector(selector);
let overviewChart;
let overviewRefreshInProgress = false;
let runsRefreshInProgress = false;
let runsRefreshTimer;
let replayRunId = '';
let replayEventCount = 0;
let chartDataSignature = '';
let currentUser = null;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const chip = value => `<span class="chip ${escapeHtml(value)}">${escapeHtml(value).replace('_', ' ')}</span>`;

async function api(url, options = {}) {
  const response = await fetch(`/api/${url}`, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${controlToken}` }
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401) showLogin();
    throw new Error(data.detail || `Request failed (${response.status})`);
  }
  return data;
}

function showLogin() {
  controlToken = '';
  sessionStorage.removeItem('sentinel-session');
  if ($('#login-modal')) return;

  const accounts = [
    { username: 'admin', password: 'admin-demo-pass', label: 'Administrator', role: 'Full access' },
    { username: 'auditor', password: 'auditor-demo-pass', label: 'Auditor', role: 'Read & verify' },
    { username: 'hr_user', password: 'hr-demo-pass', label: 'HR team', role: 'HR workspace' },
    { username: 'finance_user', password: 'finance-demo-pass', label: 'Finance team', role: 'Finance workspace' },
    { username: 'it_user', password: 'it-demo-pass', label: 'IT team', role: 'IT workspace' }
  ];

  const modal = document.createElement('div');
  modal.id = 'login-modal';
  modal.innerHTML = `
    <div class="login-shell">
      <aside class="login-brand-panel">
        <div class="login-brand-mark">S</div>
        <p class="login-kicker">ENTERPRISE CONTROL PLANE</p>
        <div class="login-wordmark" aria-label="SENTINEL"><span>SENT</span><strong>INEL</strong></div>
        <p class="login-brand-copy">One operational workspace for governed agents, approvals, policy checkpoints, and audit evidence.</p>
        <div class="login-status"><span></span> SYSTEM OPERATIONAL</div>
      </aside>

      <main class="login-main">
        <form id="login-form" class="login-card" novalidate>
          <div class="login-heading">
            <p class="login-kicker">SECURE ACCESS</p>
            <h2>Sign in to Control Tower</h2>
            <p>Use a temporary account to explore the system.</p>
          </div>

          <div class="login-fields">
            <label for="login-user">Account</label>
            <select id="login-user" required>
              ${accounts.map(account => `<option value="${account.username}">${account.label} — ${account.username}</option>`).join('')}
            </select>

            <label for="login-password">Password</label>
            <div class="password-field">
              <input id="login-password" type="password" required autocomplete="current-password" placeholder="Enter password">
              <button id="toggle-password" type="button" aria-label="Show password">Show</button>
            </div>
          </div>

          <p id="login-error" role="alert" class="login-error"></p>
          <button class="login-submit" type="submit">Enter Control Tower <span>→</span></button>

          <div class="quick-login">
            <div class="quick-login-heading">
              <span>AUTHORIZED TEST ACCOUNTS</span>
              <small>Select to enter</small>
            </div>
            <div class="quick-login-grid">
              ${accounts.map(account => `
                <button type="button" class="quick-account" data-user="${account.username}" data-password="${account.password}">
                  <span class="quick-account-main">${account.label}</span>
                  <span class="quick-account-role">${account.role}</span>
                  <span class="quick-account-fill">Fill & sign in</span>
                </button>
              `).join('')}
            </div>
          </div>
        </form>
      </main>
    </div>
  `;

  document.body.append(modal);

  $('#toggle-password').addEventListener('click', event => {
    const password = $('#login-password');
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    event.currentTarget.textContent = show ? 'Hide' : 'Show';
    event.currentTarget.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });

  document.querySelectorAll('.quick-account').forEach(button => {
    button.addEventListener('click', () => {
      $('#login-user').value = button.dataset.user;
      $('#login-password').value = button.dataset.password;
      $('#login-error').textContent = '';
      $('#login-form').requestSubmit();
    });
  });

  $('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const error = $('#login-error');
    const submit = $('.login-submit');
    error.textContent = '';

    if (!$('#login-password').value) {
      error.textContent = 'Enter a password or choose a temporary account.';
      $('#login-password').focus();
      return;
    }

    submit.disabled = true;
    submit.textContent = 'Verifying access…';

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: $('#login-user').value, password: $('#login-password').value })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Sign in failed');
      controlToken = result.token;
      currentUser = result.user;
      sessionStorage.setItem('sentinel-session', controlToken);
      sessionStorage.setItem('sentinel-user', JSON.stringify(currentUser));
      modal.classList.add('login-success');
      setTimeout(() => {
        modal.remove();
        nav();
        render();
      }, 180);
    } catch (errorValue) {
      error.textContent = errorValue.message;
      submit.disabled = false;
      submit.innerHTML = 'Enter Control Tower <span>→</span>';
    }
  });
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.style.opacity = 1;
  setTimeout(() => element.style.opacity = 0, 2600);
}

function nav() {
  if (!currentUser) {
    try { currentUser = JSON.parse(sessionStorage.getItem('sentinel-user') || 'null'); } catch (_) { currentUser = null; }
  }
  $('#nav').innerHTML = pages.map(page =>
    `<button class="${page === current ? 'active' : ''}" onclick="go('${page}')">${escapeHtml(page)}</button>`
  ).join('');

  const sessionUser = $('#session-user');
  if (sessionUser && currentUser) {
    sessionUser.hidden = false;
    const team = currentUser.team || 'Global';
    sessionUser.innerHTML = `<span class="session-avatar">${escapeHtml(currentUser.username.slice(0, 1).toUpperCase())}</span>
      <span><b>${escapeHtml(currentUser.username)}</b><small>${escapeHtml(currentUser.role)} · ${escapeHtml(team)}</small></span>`;
  } else if (sessionUser) {
    sessionUser.hidden = true;
  }

  const headerUser = $('#header-user');
  if (headerUser && currentUser) {
    const team = currentUser.team || 'Global';
    headerUser.textContent = `${currentUser.username} · ${team.toUpperCase()}`;
  } else if (headerUser) {
    headerUser.textContent = '';
  }
}

function go(page) {
  if (current === 'Overview' && page !== 'Overview' && overviewChart) {
    overviewChart.destroy();
    overviewChart = null;
    chartDataSignature = '';
  }
  if (runsRefreshTimer) {
    clearInterval(runsRefreshTimer);
    runsRefreshTimer = undefined;
  }
  current = page;
  nav();
  $('#title').textContent = page;
  render();
}

function toggleTheme() {
  document.body.classList.toggle('dark');
  localStorage.setItem('sentinel-theme', document.body.classList.contains('dark') ? 'dark' : 'light');
  updateChartTheme();
}

function logout() {
  controlToken = '';
  currentUser = null;
  sessionStorage.removeItem('sentinel-session');
  sessionStorage.removeItem('sentinel-user');

  if (runsRefreshTimer) clearInterval(runsRefreshTimer);
  runsRefreshTimer = undefined;
  watchers.forEach(interval => clearInterval(interval));
  watchers.clear();

  if (overviewChart) {
    overviewChart.destroy();
    overviewChart = null;
  }
  chartDataSignature = '';
  current = 'Overview';
  nav();
  $('#title').textContent = 'Overview';
  $('#content').innerHTML = '';

  showLogin();
}

async function previewImport() {
  const file = $('#import-file')?.files?.[0];
  const table = $('#import-table')?.value;
  if (!file) return toast('Choose an Excel workbook first.');
  const form = new FormData();
  form.append('table', table);
  form.append('file', file);
  try {
    const response = await fetch('/api/imports/preview', {
      method: 'POST',
      headers: { Authorization: `Bearer ${controlToken}` },
      body: form
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || 'Preview failed');
    const rows = result.preview.map(row => `<tr>${Object.values(row).map(value => `<td>${escapeHtml(value)}</td>`).join('')}</tr>`).join('');
    $('#import-preview').innerHTML = `<div class="import-summary"><div><span class="muted">Valid rows</span><b>${result.valid_rows}</b></div><div><span class="muted">Invalid rows</span><b>${result.invalid_rows}</b></div></div>
      ${result.preview.length ? `<div class="table-scroll"><table><thead><tr>${Object.keys(result.preview[0]).map(key => `<th>${escapeHtml(key)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">No valid rows found.</div>'}
      ${result.errors.length ? `<div class="banner">${result.errors.map(error => `Row ${error.row}: ${escapeHtml(error.reason)}`).join('<br>')}</div>` : ''}
      ${result.invalid_rows ? '' : `<button class="primary" onclick="commitImport()">Confirm import</button>`}`;
  } catch (error) {
    toast(error.message);
  }
}

async function commitImport() {
  const file = $('#import-file')?.files?.[0];
  const table = $('#import-table')?.value;
  if (!file) return toast('Choose an Excel workbook first.');
  if (!confirm('Import these records into the selected team dataset?')) return;
  const form = new FormData();
  form.append('table', table);
  form.append('file', file);
  try {
    const response = await fetch('/api/imports/commit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${controlToken}` },
      body: form
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || 'Import failed');
    toast(`${result.imported} records imported successfully`);
    await previewImport();
  } catch (error) {
    toast(error.message);
  }
}

function agentCards(agents) {
  return agents.map(agent => `<div class="card agent">
    <div class="row"><b>${escapeHtml(agent.name)}</b><span class="tag">v${escapeHtml(agent.version)}</span></div>
    <p class="muted">${escapeHtml(agent.description)}</p>
    <p class="muted">Owner: ${escapeHtml(agent.owner)} · Team: ${escapeHtml(agent.team)}</p>
    <div class="row"><span class="tag">${escapeHtml(agent.tags)}</span>
      <button class="action" onclick="startWithAgent('${escapeHtml(agent.id)}')">Start task</button></div>
    <details><summary class="muted">Badge scopes</summary><p>${JSON.parse(agent.scopes).map(scope => `<span class="tag">${escapeHtml(scope)}</span>`).join(' ')}</p></details>
  </div>`).join('');
}

async function render() {
  const content = $('#content');
  try {
    if (current === 'Overview') {
      const agents = await api('agents');
      content.innerHTML = `<div class="overview-header"><div><p class="section-kicker">CONTROL ROOM</p><h2>Operational overview</h2></div><span id="overview-updated" class="overview-updated">Loading live status…</span></div>
        <div class="grid stats">
          <div class="card"><div class="muted">Runs</div><div class="stat" id="stat-runs">—</div></div>
          <div class="card"><div class="muted">Blocked actions</div><div class="stat" id="stat-blocked">—</div></div>
          <div class="card"><div class="muted">Pending approvals</div><div class="stat" id="stat-pending">—</div></div>
          <div class="card"><div class="muted">Recent events</div><div class="stat" id="stat-events">—</div></div>
        </div><div class="split" style="margin-top:16px"><div class="card"><h2>Live activity</h2><div id="activity-feed"></div>
        </div><div class="card"><h2>Safety decisions</h2><canvas id="chart"></canvas></div></div>
        <div class="card task-card"><h2>Start a task</h2><p class="muted">Choose an agent and describe the work. It runs in the background and appears in Runs.</p>
        <div class="toolbar"><select id="task-agent" aria-label="Select agent">${agents.map(agent => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name)} · ${escapeHtml(agent.team)}</option>`).join('')}</select>
        <input id="task-input" aria-label="Task description" placeholder="Describe the work to perform" maxlength="2000">
        <button class="primary" onclick="startTask()">Start task</button></div><p class="muted">Use fictional/sample records only. Do not enter real personal data.</p></div>`;
      await refreshOverview();
    } else if (current === 'Agents') {
      const agents = await api('agents');
      content.innerHTML = `<div class="toolbar"><input placeholder="Search agents or tags" oninput="searchAgents(this.value)"></div>
        <div id="agents" class="grid agent-grid">${agentCards(agents)}</div>`;
    } else if (current === 'Import') {
      const available = currentUser?.role === 'admin'
        ? '<option value="employees">Employees — HR</option><option value="expenses">Expenses — Finance</option><option value="tickets">Tickets — IT</option>'
        : currentUser?.team === 'hr'
          ? '<option value="employees">Employees — HR</option>'
          : currentUser?.team === 'finance'
            ? '<option value="expenses">Expenses — Finance</option>'
            : currentUser?.team === 'it'
              ? '<option value="tickets">Tickets — IT</option>'
              : '';
      content.innerHTML = `<div class="overview-header"><div><p class="section-kicker">DATA CONTROL</p><h2>Import data</h2></div><span class="overview-updated">XLSX · 5 MB maximum</span></div>
        <div class="grid import-layout"><div class="card"><h2>Select workbook</h2><p class="muted">Preview and validate spreadsheet rows before they enter the team dataset.</p>
        <div class="import-fields"><label>Dataset</label><select id="import-table">${available}</select>
        <label>Excel workbook</label><input id="import-file" type="file" accept=".xlsx,.xlsm"></div>
        <button class="primary" onclick="previewImport()">Preview import</button>
        <div class="template-links"><a href="/api/imports/template/${currentUser?.team === 'hr' ? 'employees' : currentUser?.team === 'finance' ? 'expenses' : currentUser?.team === 'it' ? 'tickets' : 'employees'}" download>Download team template</a></div></div>
        <div class="card"><h2>Validation preview</h2><div id="import-preview"><div class="empty">Choose a workbook to preview rows.</div></div></div></div>`;
    } else if (current === 'Runs') {
      const runs = await api('runs');
      content.innerHTML = `<div class="card"><h2>Run history</h2><table><thead><tr><th>Agent</th><th>Task</th><th>Status</th><th>Started</th><th></th></tr></thead><tbody>
        ${runs.map(run => `<tr data-run-id="${escapeHtml(run.id)}"><td>${escapeHtml(run.agent_name)}</td><td>${escapeHtml(run.scenario === 'task' ? run.input : run.scenario.toUpperCase())}</td>
          <td data-run-status>${chip(run.status.toUpperCase())}</td><td>${new Date(run.created_at).toLocaleString()}</td>
          <td><button class="action" onclick="watchRun('${escapeHtml(run.id)}')">Replay</button></td></tr>`).join('')}
        </tbody></table></div><div id="replay"></div>`;
      await refreshRunsStatus();
      runsRefreshTimer = setInterval(refreshRunsStatus, 2000);
    } else if (current === 'Approvals') {
      const approvals = await api('approvals');
      content.innerHTML = `<div class="card"><h2>Human approvals inbox</h2>${approvals.length ? approvals.map(item =>
        `<div class="feed"><div class="row"><div><b>High-risk action</b><p class="muted">${escapeHtml(item.reason)} · ${escapeHtml(item.context)}</p></div>
        <div><button class="action" onclick="decision('${escapeHtml(item.id)}','approve')">Approve</button>
        <button class="action danger" onclick="decision('${escapeHtml(item.id)}','reject')">Reject</button></div></div></div>`).join('') :
        '<div class="empty">No decisions awaiting you.</div>'}</div>`;
    } else if (current === 'Memory') {
      const memories = await api('memory');
      content.innerHTML = `<div class="card"><div class="row"><h2>Scoped long-term memory</h2><span class="muted">Team memories stay within their boundary</span></div>
        <table><thead><tr><th>Team</th><th>Key</th><th>Safe value</th><th>Created</th><th></th></tr></thead><tbody>
        ${memories.map(item => `<tr><td>${escapeHtml(item.scope_id)}</td><td>${escapeHtml(item.key)}</td><td>${escapeHtml(item.value)}</td>
          <td>${new Date(item.created_at).toLocaleString()}</td><td><button class="action danger" onclick="forget('${escapeHtml(item.id)}')">Forget</button></td></tr>`).join('')}
        </tbody></table></div>`;
    } else if (current === 'Black Box') {
      content.innerHTML = `<div class="card"><div class="row"><div><h2>Black Box Recorder</h2><p class="muted">Append-only, hash-chained evidence.</p></div>
        <button class="action" onclick="verify()">Verify chain integrity</button></div><div id="verify"></div></div>`;
    } else if (current === 'Policies') {
      const policy = await api('policy');
      content.innerHTML = `<div class="card"><h2>Policy editor</h2><p class="muted">Changes take effect on the next checkpoint.</p>
        <textarea id="policy">${escapeHtml(policy.text)}</textarea><br><button class="primary" onclick="savePolicy()">Save policy</button></div>`;
    }
  } catch (error) {
    toast(error.message);
  }
}

function eventFeed(event) {
  const element = document.createElement('div');
  element.className = 'feed';
  element.dataset.eventId = event.id;
  element.innerHTML = `<div class="row"><b>${escapeHtml(event.type.replace('_', ' '))}</b>${event.decision ? chip(event.decision) : ''}</div>
    <div class="muted">${escapeHtml(event.reasoning || 'Recorded activity')} · ${new Date(event.ts).toLocaleTimeString()}</div>`;
  return element;
}

async function refreshOverview() {
  if (current !== 'Overview' || overviewRefreshInProgress || !controlToken) return;
  overviewRefreshInProgress = true;
  try {
    const stats = await api('stats');
    if (current !== 'Overview') return;
    $('#stat-runs').textContent = stats.runs;
    $('#stat-blocked').textContent = stats.blocked;
    $('#stat-pending').textContent = stats.pending;
    $('#stat-events').textContent = stats.events.length;
    $('#overview-updated').textContent = `Updated ${new Date().toLocaleTimeString()}`;

    const feed = $('#activity-feed');
    const existing = new Map([...feed.querySelectorAll('[data-event-id]')].map(node => [node.dataset.eventId, node]));
    const nodes = stats.events.map(event => existing.get(event.id) || eventFeed(event));
    if (!nodes.length) {
      if (!feed.querySelector('.empty')) feed.innerHTML = '<div class="empty">No activity yet — run a task.</div>';
    } else {
      feed.querySelector('.empty')?.remove();
      nodes.forEach((node, index) => {
        const currentNode = feed.children[index];
        if (currentNode !== node) feed.insertBefore(node, currentNode || null);
      });
    }

    if (typeof Chart !== 'undefined') {
      const labels = stats.decisions.map(item => item.decision);
      const values = stats.decisions.map(item => item.n);
      const signature = JSON.stringify([labels, values]);
      if (!overviewChart && $('#chart')) {
        overviewChart = new Chart($('#chart'), {
          type: 'doughnut',
          data: { labels, datasets: [{ data: values }] },
          options: {
            animation: false,
            responsiveAnimationDuration: 0,
            transitions: { active: { animation: { duration: 0 } }, resize: { animation: { duration: 0 } } },
            plugins: { legend: { position: 'bottom', labels: { color: getComputedStyle(document.body).getPropertyValue('--text-color').trim() } } }
          }
        });
        chartDataSignature = signature;
      } else if (overviewChart && signature !== chartDataSignature) {
        overviewChart.data.labels = labels;
        overviewChart.data.datasets[0].data = values;
        overviewChart.update('none');
        chartDataSignature = signature;
      }
    }
  } catch (error) {
    toast(error.message);
  } finally {
    overviewRefreshInProgress = false;
  }
}

function updateChartTheme() {
  if (!overviewChart) return;
  const textColor = getComputedStyle(document.body).getPropertyValue('--text-color').trim();
  overviewChart.options.plugins.legend.labels.color = textColor;
  overviewChart.update('none');
}

async function refreshRunsStatus() {
  if (current !== 'Runs' || runsRefreshInProgress || !controlToken) return;
  runsRefreshInProgress = true;
  try {
    const runs = await api('runs');
    if (current !== 'Runs') return;
    for (const run of runs) {
      const statusCell = document.querySelector(`tr[data-run-id="${run.id}"] [data-run-status] .chip`);
      const label = run.status.toUpperCase();
      if (statusCell && statusCell.textContent !== label.replace('_', ' ')) {
        statusCell.className = `chip ${escapeHtml(label)}`;
        statusCell.textContent = label.replace('_', ' ');
      }
    }
  } catch (error) {
    toast(error.message);
  } finally {
    runsRefreshInProgress = false;
  }
}

async function searchAgents(query) {
  const agents = await api(`agents?q=${encodeURIComponent(query)}`);
  $('#agents').innerHTML = agentCards(agents);
}

async function start(agent, scenario, input = '') {
  try {
    const result = await api('runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agent_id: agent, scenario, input })
    });
    toast('Run started; live replay is updating.');
    go('Runs');
    setTimeout(() => watchRun(result.id), 300);
  } catch (error) {
    toast(error.message);
  }
}

function startTask() {
  const task = $('#task-input').value.trim();
  if (!task) return toast('Enter a task description first.');
  start($('#task-agent').value, 'task', task);
}

function startWithAgent(agentId) {
  go('Overview');
  const select = $('#task-agent');
  if (select) select.value = agentId;
}

async function showRun(id, knownRuns = null) {
  if (current !== 'Runs' || !$('#replay')) return 'unknown';
  const [events, runs] = await Promise.all([api(`runs/${id}/events`), knownRuns || api('runs')]);
  const run = runs.find(item => item.id === id);
  if (replayRunId !== id) {
    replayRunId = id;
    replayEventCount = 0;
    $('#replay').innerHTML = `<div class="card" style="margin-top:16px"><div class="row"><h2>Live run replay</h2><span id="replay-status"></span>
      <button class="action" onclick="exportRun('${escapeHtml(id)}')">Export JSON</button></div>
      <p id="replay-error" class="muted"></p><div id="replay-timeline" class="timeline"></div></div>`;
  }
  $('#replay-status').innerHTML = run ? chip(run.status.toUpperCase()) : '';
  $('#replay-error').textContent = run?.error || '';
  const timeline = $('#replay-timeline');
  for (const event of events.slice(replayEventCount)) {
    const element = document.createElement('div');
    element.className = 'event';
    element.innerHTML = `<div class="row"><b>${escapeHtml(event.type.replace('_', ' '))}</b>${event.decision ? chip(event.decision) : ''}</div>
      <p>${escapeHtml(event.reasoning || event.output)}</p><details><summary>Evidence details</summary><pre>${escapeHtml(event.input || event.output || 'No payload')}</pre></details>`;
    timeline.appendChild(element);
    replayEventCount += 1;
  }
  return run?.status || 'unknown';
}

function watchRun(id) {
  if (watchers.has(id)) return;
  const update = async () => {
    try {
      const runs = await api('runs');
      const status = runs.find(item => item.id === id)?.status || 'unknown';
      await refreshRunsStatus();
      if (current === 'Runs') await showRun(id, runs);
      if (['completed', 'blocked', 'failed'].includes(status)) {
        clearInterval(watchers.get(id));
        watchers.delete(id);
      }
    } catch (error) {
      toast(error.message);
    }
  };
  update();
  watchers.set(id, setInterval(update, 1000));
}

async function exportRun(id) {
  try {
    const data = await api(`runs/${encodeURIComponent(id)}/export`);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = `sentinel-run-${id}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  } catch (error) {
    toast(error.message);
  }
}

async function decision(id, decisionValue) {
  try {
    await api(`approvals/${id}/${decisionValue}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    toast(`Approval ${decisionValue}d`);
    render();
  } catch (error) {
    toast(error.message);
  }
}

async function forget(id) {
  try {
    await api(`memory/${id}`, { method: 'DELETE' });
    toast('Memory forgotten');
    render();
  } catch (error) {
    toast(error.message);
  }
}

async function verify() {
  try {
    const result = await api('integrity');
    $('#verify').innerHTML = `<div class="banner">${result.valid ? 'Integrity verified' : 'Integrity failed'} — ${result.checked} events checked.</div>`;
  } catch (error) {
    toast(error.message);
  }
}

async function savePolicy() {
  try {
    const result = await api('policy', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: $('#policy').value }) });
    toast(result.ok ? 'Policy saved' : 'Policy was not saved');
  } catch (error) {
    toast(error.message);
  }
}

nav();
if (localStorage.getItem('sentinel-theme') === 'dark') document.body.classList.add('dark');
if (controlToken) render();
else showLogin();
setInterval(() => {
  if (current === 'Overview' && controlToken) refreshOverview();
}, 5000);
