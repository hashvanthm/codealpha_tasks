const express = require('express')
const Database = require('better-sqlite3')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const path = require('path')

const SECRET = process.env.JWT_SECRET || 'change-this-secret'
const PORT = process.env.PORT || 4000
const db = new Database(process.env.DB_FILE || path.join(__dirname, 'projects.db'))

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  owner_id INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
  project_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  PRIMARY KEY (project_id, user_id)
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT DEFAULT 'todo',
  assignee_id INTEGER,
  created_by INTEGER NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`)

const STATUSES = ['todo', 'doing', 'done']

const app = express()
app.use(express.json())
app.use(express.static(path.join(__dirname, 'public')))

const makeToken = (u) => jwt.sign({ id: u.id, name: u.name }, SECRET, { expiresIn: '7d' })

function auth(req, res, next) {
  try {
    req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET)
    next()
  } catch {
    res.status(401).json({ error: 'Please log in first' })
  }
}

const isMember = (projectId, userId) =>
  !!db.prepare('SELECT 1 FROM members WHERE project_id = ? AND user_id = ?').get(projectId, userId)

function requireMember(req, res, next) {
  if (!isMember(req.params.id, req.user.id)) return res.status(403).json({ error: 'You are not a member of this project' })
  next()
}

function taskForUser(taskId, userId) {
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId)
  if (!task || !isMember(task.project_id, userId)) return null
  return task
}

app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body
  if (!name || !email || !password) return res.status(400).json({ error: 'All fields are required' })
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' })
  try {
    const hash = bcrypt.hashSync(password, 10)
    const info = db.prepare('INSERT INTO users (name, email, password) VALUES (?, ?, ?)').run(name, email.toLowerCase(), hash)
    const user = { id: info.lastInsertRowid, name }
    res.status(201).json({ token: makeToken(user), user })
  } catch {
    res.status(400).json({ error: 'Email is already registered' })
  }
})

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').toLowerCase())
  if (!row || !bcrypt.compareSync(password || '', row.password)) {
    return res.status(400).json({ error: 'Invalid email or password' })
  }
  const user = { id: row.id, name: row.name }
  res.json({ token: makeToken(user), user })
})

app.get('/api/projects', auth, (req, res) => {
  res.json(
    db.prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
              (SELECT COUNT(*) FROM members m WHERE m.project_id = p.id) AS member_count
       FROM projects p JOIN members m ON m.project_id = p.id
       WHERE m.user_id = ? ORDER BY p.id DESC`
    ).all(req.user.id)
  )
})

app.post('/api/projects', auth, (req, res) => {
  const name = (req.body.name || '').trim()
  if (!name) return res.status(400).json({ error: 'Project name is required' })
  const create = db.transaction(() => {
    const info = db.prepare('INSERT INTO projects (name, description, owner_id) VALUES (?, ?, ?)').run(name, (req.body.description || '').trim(), req.user.id)
    db.prepare('INSERT INTO members (project_id, user_id) VALUES (?, ?)').run(info.lastInsertRowid, req.user.id)
    return info.lastInsertRowid
  })
  res.status(201).json({ id: create(), name })
})

app.get('/api/projects/:id', auth, requireMember, (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id)
  if (!project) return res.status(404).json({ error: 'Project not found' })
  project.members = db.prepare('SELECT u.id, u.name, u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.project_id = ?').all(project.id)
  project.tasks = db.prepare(
    `SELECT t.*, u.name AS assignee_name,
            (SELECT COUNT(*) FROM comments c WHERE c.task_id = t.id) AS comment_count
     FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.project_id = ? ORDER BY t.id`
  ).all(project.id)
  res.json(project)
})

app.post('/api/projects/:id/members', auth, requireMember, (req, res) => {
  const person = db.prepare('SELECT id, name FROM users WHERE email = ?').get((req.body.email || '').toLowerCase())
  if (!person) return res.status(404).json({ error: 'No user found with that email. Ask them to register first.' })
  if (isMember(req.params.id, person.id)) return res.status(400).json({ error: 'Already a member' })
  db.prepare('INSERT INTO members (project_id, user_id) VALUES (?, ?)').run(req.params.id, person.id)
  res.status(201).json(person)
})

app.post('/api/projects/:id/tasks', auth, requireMember, (req, res) => {
  const title = (req.body.title || '').trim()
  if (!title) return res.status(400).json({ error: 'Task title is required' })
  const assignee = req.body.assignee_id ? Number(req.body.assignee_id) : null
  if (assignee && !isMember(req.params.id, assignee)) return res.status(400).json({ error: 'Assignee must be a project member' })
  const info = db.prepare(
    'INSERT INTO tasks (project_id, title, description, assignee_id, created_by) VALUES (?, ?, ?, ?, ?)'
  ).run(req.params.id, title, (req.body.description || '').trim(), assignee, req.user.id)
  res.status(201).json({ id: info.lastInsertRowid })
})

app.patch('/api/tasks/:id', auth, (req, res) => {
  const task = taskForUser(req.params.id, req.user.id)
  if (!task) return res.status(404).json({ error: 'Task not found' })
  const status = req.body.status ?? task.status
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' })
  let assignee = task.assignee_id
  if ('assignee_id' in req.body) {
    assignee = req.body.assignee_id ? Number(req.body.assignee_id) : null
    if (assignee && !isMember(task.project_id, assignee)) return res.status(400).json({ error: 'Assignee must be a project member' })
  }
  db.prepare('UPDATE tasks SET status = ?, assignee_id = ? WHERE id = ?').run(status, assignee, task.id)
  res.json({ ok: true })
})

app.delete('/api/tasks/:id', auth, (req, res) => {
  const task = taskForUser(req.params.id, req.user.id)
  if (!task) return res.status(404).json({ error: 'Task not found' })
  db.prepare('DELETE FROM comments WHERE task_id = ?').run(task.id)
  db.prepare('DELETE FROM tasks WHERE id = ?').run(task.id)
  res.json({ ok: true })
})

app.get('/api/tasks/:id/comments', auth, (req, res) => {
  const task = taskForUser(req.params.id, req.user.id)
  if (!task) return res.status(404).json({ error: 'Task not found' })
  res.json(
    db.prepare('SELECT c.id, c.content, c.created_at, u.name FROM comments c JOIN users u ON u.id = c.user_id WHERE c.task_id = ? ORDER BY c.id').all(task.id)
  )
})

app.post('/api/tasks/:id/comments', auth, (req, res) => {
  const task = taskForUser(req.params.id, req.user.id)
  if (!task) return res.status(404).json({ error: 'Task not found' })
  const content = (req.body.content || '').trim()
  if (!content) return res.status(400).json({ error: 'Comment cannot be empty' })
  const info = db.prepare('INSERT INTO comments (task_id, user_id, content) VALUES (?, ?, ?)').run(task.id, req.user.id, content)
  res.status(201).json({ id: info.lastInsertRowid })
})

app.listen(PORT, () => console.log(`Project management tool running at http://localhost:${PORT}`))
