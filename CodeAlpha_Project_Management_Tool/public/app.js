const app = document.getElementById('app')
const nav = document.getElementById('nav')

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

let token = localStorage.getItem('token')
let user = JSON.parse(localStorage.getItem('user') || 'null')
let pollTimer = null
const openComments = new Set()

const COLUMNS = [
  { key: 'todo', label: 'To Do' },
  { key: 'doing', label: 'In Progress' },
  { key: 'done', label: 'Done' }
]

async function api(url, method = 'GET', body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong')
  return data
}

function renderNav() {
  nav.innerHTML = user
    ? `<a href="#/">My Projects</a><span>Hi, ${esc(user.name)}</span><a href="#" id="logout">Logout</a>`
    : `<a href="#/login">Login</a><a href="#/register">Register</a>`
  const logout = document.getElementById('logout')
  if (logout) {
    logout.onclick = (e) => {
      e.preventDefault()
      token = null
      user = null
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      renderNav()
      location.hash = '#/login'
    }
  }
}

async function showProjects() {
  const projects = await api('/api/projects')
  app.innerHTML = `
    <h1>My Projects</h1>
    <form class="box" id="newProject">
      <h3>Create a project</h3>
      <div class="row">
        <input id="pname" placeholder="Project name" required>
        <input id="pdesc" placeholder="Short description (optional)">
      </div>
      <p class="error" id="err"></p>
      <button class="btn" style="align-self:flex-start">Create Project</button>
    </form>
    <div class="projects">
      ${projects.length ? projects.map((p) => `
        <a class="project-card" href="#/project/${p.id}">
          <h3>${esc(p.name)}</h3>
          <p class="muted">${esc(p.description) || 'No description'}</p>
          <p class="muted">${p.task_count} tasks &middot; ${p.member_count} members</p>
        </a>`).join('') : '<p class="muted">No projects yet. Create your first one above.</p>'}
    </div>`
  document.getElementById('newProject').onsubmit = async (e) => {
    e.preventDefault()
    try {
      const p = await api('/api/projects', 'POST', {
        name: document.getElementById('pname').value,
        description: document.getElementById('pdesc').value
      })
      location.hash = '#/project/' + p.id
    } catch (err) {
      document.getElementById('err').textContent = err.message
    }
  }
}

function taskHtml(t, members) {
  const idx = COLUMNS.findIndex((c) => c.key === t.status)
  return `
  <div class="task" data-id="${t.id}">
    <h4>${esc(t.title)}</h4>
    ${t.description ? `<p>${esc(t.description)}</p>` : ''}
    <select class="assignee">
      <option value="">Unassigned</option>
      ${members.map((m) => `<option value="${m.id}" ${m.id === t.assignee_id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
    </select>
    <div class="actions">
      ${idx > 0 ? '<button class="btn small light move" data-dir="-1">&larr;</button>' : ''}
      ${idx < 2 ? '<button class="btn small light move" data-dir="1">&rarr;</button>' : ''}
      <button class="btn small light toggle">Comments (${t.comment_count})</button>
      <button class="btn small danger remove">Delete</button>
    </div>
    <div class="task-comments" hidden></div>
  </div>`
}

async function showProject(id) {
  let project
  try {
    project = await api('/api/projects/' + id)
  } catch (err) {
    app.innerHTML = `<p class="error">${esc(err.message)}</p><a href="#/">Back to projects</a>`
    return
  }

  app.innerHTML = `
    <a href="#/">&larr; All projects</a>
    <h1>${esc(project.name)}</h1>
    <p class="muted">${esc(project.description)}</p>

    <div class="box members">
      <h3>Team</h3>
      ${project.members.map((m) => `<span>${esc(m.name)}</span>`).join('')}
      <form class="row" id="addMember">
        <input id="memberEmail" type="email" placeholder="Add teammate by email" required>
        <button class="btn small">Add</button>
      </form>
      <p class="error" id="memberErr"></p>
    </div>

    <form class="box" id="addTask">
      <h3>Add a task</h3>
      <div class="row">
        <input id="ttitle" placeholder="Task title" required>
        <input id="tdesc" placeholder="Description (optional)">
        <select id="tassignee">
          <option value="">Unassigned</option>
          ${project.members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}
        </select>
      </div>
      <p class="error" id="taskErr"></p>
      <button class="btn" style="align-self:flex-start">Add Task</button>
    </form>

    <div class="board">
      ${COLUMNS.map((c) => `
        <div class="column">
          <h3>${c.label} (${project.tasks.filter((t) => t.status === c.key).length})</h3>
          ${project.tasks.filter((t) => t.status === c.key).map((t) => taskHtml(t, project.members)).join('')}
        </div>`).join('')}
    </div>`

  document.getElementById('addMember').onsubmit = async (e) => {
    e.preventDefault()
    try {
      await api(`/api/projects/${id}/members`, 'POST', { email: document.getElementById('memberEmail').value })
      showProject(id)
    } catch (err) {
      document.getElementById('memberErr').textContent = err.message
    }
  }

  document.getElementById('addTask').onsubmit = async (e) => {
    e.preventDefault()
    try {
      await api(`/api/projects/${id}/tasks`, 'POST', {
        title: document.getElementById('ttitle').value,
        description: document.getElementById('tdesc').value,
        assignee_id: document.getElementById('tassignee').value
      })
      showProject(id)
    } catch (err) {
      document.getElementById('taskErr').textContent = err.message
    }
  }

  app.querySelectorAll('.task').forEach((el) => {
    const tid = el.dataset.id
    const task = project.tasks.find((t) => t.id == tid)

    el.querySelector('.assignee').onchange = async (e) => {
      await api('/api/tasks/' + tid, 'PATCH', { assignee_id: e.target.value })
      showProject(id)
    }
    el.querySelectorAll('.move').forEach((btn) => {
      btn.onclick = async () => {
        const next = COLUMNS[COLUMNS.findIndex((c) => c.key === task.status) + Number(btn.dataset.dir)]
        await api('/api/tasks/' + tid, 'PATCH', { status: next.key })
        showProject(id)
      }
    })
    el.querySelector('.remove').onclick = async () => {
      if (confirm('Delete this task?')) {
        await api('/api/tasks/' + tid, 'DELETE')
        showProject(id)
      }
    }

    const box = el.querySelector('.task-comments')
    el.querySelector('.toggle').onclick = () => {
      if (openComments.has(tid)) {
        openComments.delete(tid)
        box.hidden = true
      } else {
        openComments.add(tid)
        loadComments(tid, box, id)
      }
    }
    if (openComments.has(tid)) loadComments(tid, box, id)
  })
}

async function loadComments(tid, box, projectId) {
  const comments = await api(`/api/tasks/${tid}/comments`)
  box.hidden = false
  box.innerHTML =
    (comments.length ? comments.map((c) => `<div class="c"><b>${esc(c.name)}:</b> ${esc(c.content)}</div>`).join('') : '<p class="muted">No comments yet.</p>') +
    `<form><input placeholder="Write a comment..." required><button class="btn small">Send</button></form>`
  box.querySelector('form').onsubmit = async (e) => {
    e.preventDefault()
    await api(`/api/tasks/${tid}/comments`, 'POST', { content: box.querySelector('input').value })
    showProject(projectId)
  }
}

function showAuth(mode) {
  const isRegister = mode === 'register'
  app.innerHTML = `
    <form class="box narrow" id="authForm">
      <h2>${isRegister ? 'Create Account' : 'Login'}</h2>
      ${isRegister ? '<input id="name" placeholder="Full name" required>' : ''}
      <input id="email" type="email" placeholder="Email" required>
      <input id="password" type="password" placeholder="Password (min 6 characters)" required>
      <p class="error" id="err"></p>
      <button class="btn">${isRegister ? 'Register' : 'Login'}</button>
      <p>${isRegister ? 'Already registered? <a href="#/login"><b>Login</b></a>' : 'New here? <a href="#/register"><b>Register</b></a>'}</p>
    </form>`
  document.getElementById('authForm').onsubmit = async (e) => {
    e.preventDefault()
    try {
      const body = { email: document.getElementById('email').value, password: document.getElementById('password').value }
      if (isRegister) body.name = document.getElementById('name').value
      const data = await api('/api/auth/' + mode, 'POST', body)
      token = data.token
      user = data.user
      localStorage.setItem('token', token)
      localStorage.setItem('user', JSON.stringify(user))
      renderNav()
      location.hash = '#/'
    } catch (err) {
      document.getElementById('err').textContent = err.message
    }
  }
}

function router() {
  clearInterval(pollTimer)
  const hash = location.hash || '#/'
  if (hash === '#/register') return showAuth('register')
  if (hash === '#/login') return showAuth('login')
  if (!user) {
    location.hash = '#/login'
    return
  }
  if (hash.startsWith('#/project/')) {
    const id = hash.split('/')[2]
    showProject(id)
    // refresh the board every 5 seconds so teammates see changes (skipped while typing)
    pollTimer = setInterval(() => {
      const el = document.activeElement
      if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return
      showProject(id)
    }, 5000)
  } else {
    showProjects()
  }
}

window.addEventListener('hashchange', router)
renderNav()
router()
