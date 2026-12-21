const express = require('express')
const Database = require('better-sqlite3')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const path = require('path')

const SECRET = process.env.JWT_SECRET || 'change-this-secret'
const PORT = process.env.PORT || 4000
const db = new Database(process.env.DB_FILE || path.join(__dirname, 'social.db'))

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  bio TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS likes (
  user_id INTEGER NOT NULL,
  post_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
);
CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL,
  following_id INTEGER NOT NULL,
  PRIMARY KEY (follower_id, following_id)
);
`)

const app = express()
app.use(express.json())
app.use(express.static(path.join(__dirname, 'public')))

const makeToken = (u) => jwt.sign({ id: u.id, username: u.username }, SECRET, { expiresIn: '7d' })

function readToken(req) {
  try {
    return jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET)
  } catch {
    return null
  }
}

function auth(req, res, next) {
  req.user = readToken(req)
  if (!req.user) return res.status(401).json({ error: 'Please log in first' })
  next()
}

function optionalAuth(req, res, next) {
  req.user = readToken(req)
  next()
}

app.post('/api/auth/register', (req, res) => {
  const { username, email, password } = req.body
  if (!username || !email || !password) return res.status(400).json({ error: 'All fields are required' })
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return res.status(400).json({ error: 'Username must be 3-20 letters, numbers or underscores' })
  }
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' })
  try {
    const hash = bcrypt.hashSync(password, 10)
    const info = db.prepare('INSERT INTO users (username, email, password) VALUES (?, ?, ?)').run(username, email.toLowerCase(), hash)
    const user = { id: info.lastInsertRowid, username }
    res.status(201).json({ token: makeToken(user), user })
  } catch {
    res.status(400).json({ error: 'Username or email is already taken' })
  }
})

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').toLowerCase())
  if (!row || !bcrypt.compareSync(password || '', row.password)) {
    return res.status(400).json({ error: 'Invalid email or password' })
  }
  const user = { id: row.id, username: row.username }
  res.json({ token: makeToken(user), user })
})

const POST_SQL = `
SELECT p.id, p.content, p.created_at, u.id AS user_id, u.username,
  (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likes,
  (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments,
  EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
FROM posts p JOIN users u ON u.id = p.user_id`

app.get('/api/posts', optionalAuth, (req, res) => {
  const me = req.user ? req.user.id : 0
  if (req.query.feed === 'following') {
    if (!me) return res.status(401).json({ error: 'Please log in first' })
    return res.json(
      db.prepare(`${POST_SQL} WHERE p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?) OR p.user_id = ? ORDER BY p.id DESC`).all(me, me, me)
    )
  }
  res.json(db.prepare(`${POST_SQL} ORDER BY p.id DESC LIMIT 100`).all(me))
})

app.post('/api/posts', auth, (req, res) => {
  const content = (req.body.content || '').trim()
  if (!content) return res.status(400).json({ error: 'Post cannot be empty' })
  if (content.length > 280) return res.status(400).json({ error: 'Post is too long (max 280 characters)' })
  const info = db.prepare('INSERT INTO posts (user_id, content) VALUES (?, ?)').run(req.user.id, content)
  res.status(201).json(db.prepare(`${POST_SQL} WHERE p.id = ?`).get(req.user.id, info.lastInsertRowid))
})

app.delete('/api/posts/:id', auth, (req, res) => {
  const result = db.prepare('DELETE FROM posts WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id)
  if (!result.changes) return res.status(404).json({ error: 'Post not found' })
  db.prepare('DELETE FROM comments WHERE post_id = ?').run(req.params.id)
  db.prepare('DELETE FROM likes WHERE post_id = ?').run(req.params.id)
  res.json({ ok: true })
})

app.post('/api/posts/:id/like', auth, (req, res) => {
  const post = db.prepare('SELECT id FROM posts WHERE id = ?').get(req.params.id)
  if (!post) return res.status(404).json({ error: 'Post not found' })
  const existing = db.prepare('SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?').get(req.user.id, post.id)
  if (existing) db.prepare('DELETE FROM likes WHERE user_id = ? AND post_id = ?').run(req.user.id, post.id)
  else db.prepare('INSERT INTO likes (user_id, post_id) VALUES (?, ?)').run(req.user.id, post.id)
  const likes = db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id = ?').get(post.id).n
  res.json({ liked: !existing, likes })
})

app.get('/api/posts/:id/comments', (req, res) => {
  res.json(
    db.prepare(
      'SELECT c.id, c.content, c.created_at, u.username FROM comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? ORDER BY c.id'
    ).all(req.params.id)
  )
})

app.post('/api/posts/:id/comments', auth, (req, res) => {
  const content = (req.body.content || '').trim()
  if (!content) return res.status(400).json({ error: 'Comment cannot be empty' })
  const post = db.prepare('SELECT id FROM posts WHERE id = ?').get(req.params.id)
  if (!post) return res.status(404).json({ error: 'Post not found' })
  const info = db.prepare('INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)').run(post.id, req.user.id, content)
  res.status(201).json({ id: info.lastInsertRowid, content, username: req.user.username })
})

app.get('/api/users/:username', optionalAuth, (req, res) => {
  const profile = db.prepare('SELECT id, username, bio FROM users WHERE username = ?').get(req.params.username)
  if (!profile) return res.status(404).json({ error: 'User not found' })
  const me = req.user ? req.user.id : 0
  profile.followers = db.prepare('SELECT COUNT(*) AS n FROM follows WHERE following_id = ?').get(profile.id).n
  profile.following = db.prepare('SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?').get(profile.id).n
  profile.isFollowing = !!db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(me, profile.id)
  profile.posts = db.prepare(`${POST_SQL} WHERE p.user_id = ? ORDER BY p.id DESC`).all(me, profile.id)
  res.json(profile)
})

app.put('/api/me', auth, (req, res) => {
  const bio = (req.body.bio || '').slice(0, 160)
  db.prepare('UPDATE users SET bio = ? WHERE id = ?').run(bio, req.user.id)
  res.json({ bio })
})

app.post('/api/users/:id/follow', auth, (req, res) => {
  const target = Number(req.params.id)
  if (target === req.user.id) return res.status(400).json({ error: 'You cannot follow yourself' })
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(target)) return res.status(404).json({ error: 'User not found' })
  const existing = db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(req.user.id, target)
  if (existing) db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(req.user.id, target)
  else db.prepare('INSERT INTO follows (follower_id, following_id) VALUES (?, ?)').run(req.user.id, target)
  const followers = db.prepare('SELECT COUNT(*) AS n FROM follows WHERE following_id = ?').get(target).n
  res.json({ following: !existing, followers })
})

app.listen(PORT, () => console.log(`Social media app running at http://localhost:${PORT}`))
