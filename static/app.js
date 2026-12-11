const pages = ['Overview', 'Agents', 'Runs', 'Approvals', 'Memory', 'Black Box', 'Policies', 'Demo Mode'];
let current = 'Overview';
let controlToken = sessionStorage.getItem('sentinel-session') || '';
const watchers = new Map();
const $ = selector => document.querySelector(selector);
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
  current = page;
  nav();
  $('#title').textContent = page;
  render();
}

function toggleTheme() {
  document.body.classList.toggle('dark');
}

function agentCards(agents) {
  return agents.map(agent => `<div class="card agent">
    <div class="row"><b>${escapeHtml(agent.name)}</b><span class="tag">v${escapeHtml(agent.version)}</span></div>
    <p class="muted">${escapeHtml(agent.description)}</p>
    <p class="muted">Owner: ${escapeHtml(agent.owner)} · Team: ${escapeHtml(agent.team)}</p>
    <div class="row"><span class="tag">${escapeHtml(agent.tags)}</span>
      <button class="action" onclick="start('${escapeHtml(agent.id)}','${agent.id === 'finance' ? 's4' : 's1'}')">Run demo</button></div>
    <details><summary class="muted">Badge scopes</summary><p>${JSON.parse(agent.scopes).map(scope => `<span class="tag">${escapeHtml(scope)}</span>`).join(' ')}</p></details>
  </div>`).join('');
}

async function render() {
  const content = $('#content');
  content.innerHTML = '<div class="empty">Loading control-tower data…</div>';
  try {
    if (current === 'Overview') {
      const stats = await api('stats');
      content.innerHTML = `<div class="banner">Checkpoint gates every action. Shield inspects tool responses. Decisions are code-enforced.</div>
        <div class="grid stats">
          <div class="card"><div class="muted">Runs</div><div class="stat">${stats.runs}</div></div>
          <div class="card"><div class="muted">Blocked threats</div><div class="stat">${stats.blocked}</div></div>
          <div class="card"><div class="muted">Pending approvals</div><div class="stat">${stats.pending}</div></div>
          <div class="card"><div class="muted">Recent events</div><div class="stat">${stats.events.length}</div></div>
        </div><div class="split" style="margin-top:16px"><div class="card"><h2>Live activity</h2>
        ${stats.events.map(event => `<div class="feed"><div class="row"><b>${escapeHtml(event.type.replace('_', ' '))}</b>${event.decision ? chip(event.decision) : ''}</div>
          <div class="muted">${escapeHtml(event.reasoning || 'Recorded activity')} · ${new Date(event.ts).toLocaleTimeString()}</div></div>`).join('') || '<div class="empty">No activity yet — run a task.</div>'}
        </div><div class="card"><h2>Safety decisions</h2><canvas id="chart"></canvas></div></div>`;
      if (typeof Chart !== 'undefined') {
        new Chart($('#chart'), {
          type: 'doughnut',
          data: { labels: stats.decisions.map(item => item.decision), datasets: [{ data: stats.decisions.map(item => item.n) }] },
          options: { plugins: { legend: { position: 'bottom' } } }
        });
      }
    } else if (current === 'Agents') {
      const agents = await api('agents');
      content.innerHTML = `<div class="toolbar"><input placeholder="Search agents or tags" oninput="searchAgents(this.value)"></div>
        <div id="agents" class="grid agent-grid">${agentCards(agents)}</div>`;
    } else if (current === 'Runs') {
      const runs = await api('runs');
      content.innerHTML = `<div class="card"><h2>Run history</h2><table><thead><tr><th>Agent</th><th>Task</th><th>Status</th><th>Started</th><th></th></tr></thead><tbody>
        ${runs.map(run => `<tr><td>${escapeHtml(run.agent_name)}</td><td>${escapeHtml(run.scenario === 'task' ? run.input : run.scenario.toUpperCase())}</td>
          <td>${chip(run.status.toUpperCase())}</td><td>${new Date(run.created_at).toLocaleString()}</td>
          <td><button class="action" onclick="watchRun('${escapeHtml(run.id)}')">Replay</button></td></tr>`).join('')}
        </tbody></table></div><div id="replay"></div>`;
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
    } else if (current === 'Demo Mode') {
      const agents = await api('agents');
      content.innerHTML = `<div class="card"><h2>Run a natural-language task</h2>
        <p class="muted">The configured planner proposes bounded tools; Checkpoint authorizes every action.</p>
        <div class="toolbar"><select id="task-agent">${agents.map(agent => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name)}</option>`).join('')}</select>
        <input id="task-input" placeholder="e.g. Look up employee 1" maxlength="2000"><button class="primary" onclick="startTask()">Start task</button></div></div>
        <div class="card"><h2>Safety scenarios</h2><p class="muted">Run the deterministic demonstrations, including injection, approval, tampering, DLP, and memory scope.</p>
        <div class="grid agent-grid">${[['s1','Happy path','HR leave request; salary is redacted.','hr'],['s2','Injection','Poisoned resume quarantined.','hr'],['s3','Privilege violation','HR attempts finance data.','hr'],['s4','Approval','High-value expense pauses for approval.','finance'],['s5','Tampering','Modified tool output is blocked.','hr'],['s6','Data leak','Sensitive outbound content is masked.','hr'],['s7','Memory','Recall remains team-scoped.','hr']].map(item =>
          `<div class="card"><b>${item[1]}</b><p class="muted">${item[2]}</p><button class="action" onclick="start('${item[3]}','${item[0]}')">Run scenario</button></div>`).join('')}</div></div>`;
    }
  } catch (error) {
    toast(error.message);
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

async function showRun(id, knownRuns = null) {
  if (current !== 'Runs' || !$('#replay')) return 'unknown';
  const [events, runs] = await Promise.all([api(`runs/${id}/events`), knownRuns || api('runs')]);
  const run = runs.find(item => item.id === id);
  $('#replay').innerHTML = `<div class="card" style="margin-top:16px"><div class="row"><h2>Live run replay</h2>${run ? chip(run.status.toUpperCase()) : ''}
    <button class="action" onclick="exportRun('${escapeHtml(id)}')">Export JSON</button></div>
    ${run?.error ? `<p class="muted">${escapeHtml(run.error)}</p>` : ''}
    <div class="timeline">${events.map(event => `<div class="event"><div class="row"><b>${escapeHtml(event.type.replace('_', ' '))}</b>
      ${event.decision ? chip(event.decision) : ''}</div><p>${escapeHtml(event.reasoning || event.output)}</p>
      <details><summary>Evidence details</summary><pre>${escapeHtml(event.input || event.output || 'No payload')}</pre></details></div>`).join('')}</div></div>`;
  return run?.status || 'unknown';
}

function watchRun(id) {
  if (watchers.has(id)) return;
  const update = async () => {
    try {
      const runs = await api('runs');
      const status = runs.find(item => item.id === id)?.status || 'unknown';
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

async function guided() {
  try {
    await api('demo/all', { method: 'POST' });
    toast('Guided demo launched.');
    go('Runs');
  } catch (error) {
    toast(error.message);
  }
}

nav();
if (controlToken) render();
else showLogin();
setInterval(() => {
  if (current === 'Overview' && controlToken) render();
}, 2500);
