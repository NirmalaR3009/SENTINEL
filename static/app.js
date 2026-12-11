const pages = ['Overview', 'Agents', 'Runs', 'Approvals', 'Memory', 'Black Box', 'Policies'];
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
  const modal = document.createElement('div');
  modal.id = 'login-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:#0f172acc;display:grid;place-items:center;z-index:1000;padding:20px';
  modal.innerHTML = `<form id="login-form" class="card" style="width:min(420px,100%);padding:28px">
    <h2>SENTINEL sign in</h2><p class="muted">Use your demo account credentials.</p>
    <label for="login-user">Account</label><select id="login-user" class="input" style="width:100%;margin:8px 0 16px">
      <option value="admin">Admin</option><option value="auditor">Auditor</option>
      <option value="hr_user">HR team</option><option value="finance_user">Finance team</option><option value="it_user">IT team</option>
    </select>
    <label for="login-password">Password</label><input id="login-password" class="input" type="password" required autocomplete="current-password" style="width:100%;margin:8px 0 16px">
    <p id="login-error" role="alert" class="muted"></p><button class="primary" type="submit">Sign in</button>
  </form>`;
  document.body.append(modal);
  $('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const error = $('#login-error');
    error.textContent = '';
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: $('#login-user').value, password: $('#login-password').value })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Sign in failed');
      controlToken = result.token;
      sessionStorage.setItem('sentinel-session', controlToken);
      modal.remove();
      render();
    } catch (errorValue) {
      error.textContent = errorValue.message;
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
  $('#nav').innerHTML = pages.map(page =>
    `<button class="${page === current ? 'active' : ''}" onclick="go('${page}')">${escapeHtml(page)}</button>`
  ).join('');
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
      content.innerHTML = `<div class="banner">Checkpoint gates every action. Shield inspects tool responses. Decisions are code-enforced. <span id="overview-updated" class="muted">Loading activity…</span></div>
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
