const express = require('express')
const Database = require('better-sqlite3')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const path = require('path')

const SECRET = process.env.JWT_SECRET || 'change-this-secret'
const PORT = process.env.PORT || 4000
const db = new Database(process.env.DB_FILE || path.join(__dirname, 'store.db'))

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  price REAL NOT NULL,
  image TEXT,
  stock INTEGER DEFAULT 100
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  total REAL NOT NULL,
  address TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  price REAL NOT NULL
);
`)

if (db.prepare('SELECT COUNT(*) AS n FROM products').get().n === 0) {
  const add = db.prepare('INSERT INTO products (name, description, price, image) VALUES (?, ?, ?, ?)')
  const seed = [
    ['Wireless Headphones', 'Over-ear Bluetooth headphones with deep bass and 30 hour battery life.', 1999, '🎧'],
    ['Smart Watch', 'Track steps, heart rate and sleep. Water resistant with a bright display.', 2499, '⌚'],
    ['Travel Backpack', 'Water resistant 30L backpack with a laptop sleeve and USB charging port.', 999, '🎒'],
    ['Bluetooth Speaker', 'Portable speaker with clear sound and 12 hours of playtime.', 1499, '🔊'],
    ['Running Shoes', 'Lightweight, breathable shoes made for daily running.', 2199, '👟'],
    ['Sunglasses', 'UV protected polarized sunglasses with a durable frame.', 799, '🕶️'],
    ['Coffee Mug', 'Insulated steel mug that keeps drinks hot for 6 hours.', 349, '☕'],
    ['Desk Lamp', 'LED desk lamp with 3 brightness levels and a flexible neck.', 899, '💡']
  ]
  seed.forEach((p) => add.run(...p))
}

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

app.get('/api/products', (req, res) => {
  const q = `%${req.query.search || ''}%`
  res.json(db.prepare('SELECT * FROM products WHERE name LIKE ? ORDER BY id').all(q))
})

app.get('/api/products/:id', (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id)
  if (!product) return res.status(404).json({ error: 'Product not found' })
  res.json(product)
})

app.post('/api/orders', auth, (req, res) => {
  const { items, address } = req.body
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'Your cart is empty' })
  if (!address || !address.trim()) return res.status(400).json({ error: 'Delivery address is required' })

  const getProduct = db.prepare('SELECT * FROM products WHERE id = ?')
  const placeOrder = db.transaction(() => {
    let total = 0
    const lines = items.map((item) => {
      const qty = parseInt(item.quantity, 10)
      const product = getProduct.get(item.productId)
      if (!product) throw new Error('A product in your cart no longer exists')
      if (!(qty > 0)) throw new Error('Invalid quantity')
      if (product.stock < qty) throw new Error(`Only ${product.stock} left of ${product.name}`)
      total += product.price * qty
      return { product, qty }
    })
    const order = db.prepare('INSERT INTO orders (user_id, total, address) VALUES (?, ?, ?)').run(req.user.id, total, address.trim())
    const addItem = db.prepare('INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)')
    const reduceStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?')
    lines.forEach(({ product, qty }) => {
      addItem.run(order.lastInsertRowid, product.id, qty, product.price)
      reduceStock.run(qty, product.id)
    })
    return { id: order.lastInsertRowid, total }
  })

  try {
    res.status(201).json(placeOrder())
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

app.get('/api/orders', auth, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id)
  const itemsStmt = db.prepare(
    'SELECT oi.quantity, oi.price, p.name, p.image FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?'
  )
  res.json(orders.map((o) => ({ ...o, items: itemsStmt.all(o.id) })))
})

app.listen(PORT, () => console.log(`E-commerce store running at http://localhost:${PORT}`))
