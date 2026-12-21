const app = document.getElementById('app')
const nav = document.getElementById('nav')

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const money = (n) => '₹' + Number(n).toLocaleString('en-IN')

let token = localStorage.getItem('token')
let user = JSON.parse(localStorage.getItem('user') || 'null')
let cart = JSON.parse(localStorage.getItem('cart') || '[]')

function saveCart() {
  localStorage.setItem('cart', JSON.stringify(cart))
  renderNav()
}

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
  const count = cart.reduce((sum, i) => sum + i.qty, 0)
  nav.innerHTML = `
    <a href="#/">Products</a>
    <a href="#/cart">Cart (${count})</a>
    ${user
      ? `<a href="#/orders">My Orders</a><span>Hi, ${esc(user.name)}</span><a href="#" id="logout">Logout</a>`
      : `<a href="#/login">Login</a><a href="#/register">Register</a>`}
  `
  const logout = document.getElementById('logout')
  if (logout) {
    logout.onclick = (e) => {
      e.preventDefault()
      token = null
      user = null
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      renderNav()
      location.hash = '#/'
    }
  }
}

async function showProducts() {
  app.innerHTML = `
    <h1>Our Products</h1>
    <input class="search" id="search" placeholder="Search products...">
    <div class="grid" id="list">Loading...</div>
  `
  const list = document.getElementById('list')
  async function load(term = '') {
    const products = await api('/api/products?search=' + encodeURIComponent(term))
    list.innerHTML = products.length
      ? products.map((p) => `
        <div class="card">
          <span class="emoji">${esc(p.image)}</span>
          <h3>${esc(p.name)}</h3>
          <p class="price">${money(p.price)}</p>
          <a class="btn small secondary" href="#/product/${p.id}">View Details</a>
          <button class="btn small" data-add="${p.id}">Add to Cart</button>
        </div>`).join('')
      : '<p>No products found.</p>'
    list.querySelectorAll('[data-add]').forEach((b) => {
      b.onclick = () => addToCart(products.find((p) => p.id == b.dataset.add), 1)
    })
  }
  document.getElementById('search').oninput = (e) => load(e.target.value)
  load()
}

function addToCart(product, qty) {
  const existing = cart.find((i) => i.id === product.id)
  if (existing) existing.qty += qty
  else cart.push({ id: product.id, name: product.name, price: product.price, image: product.image, qty })
  saveCart()
}

async function showProduct(id) {
  try {
    const p = await api('/api/products/' + id)
    app.innerHTML = `
      <div class="detail">
        <span class="emoji">${esc(p.image)}</span>
        <div class="info">
          <h1>${esc(p.name)}</h1>
          <p class="price">${money(p.price)}</p>
          <p>${esc(p.description)}</p>
          <p class="muted">${p.stock} in stock</p>
          <input type="number" id="qty" value="1" min="1" max="${p.stock}">
          <button class="btn" id="add">Add to Cart</button>
          <p class="success" id="msg"></p>
          <a href="#/">&larr; Back to products</a>
        </div>
      </div>`
    document.getElementById('add').onclick = () => {
      addToCart(p, Math.max(1, parseInt(document.getElementById('qty').value, 10) || 1))
      document.getElementById('msg').textContent = 'Added to cart!'
    }
  } catch (err) {
    app.innerHTML = `<p class="error">${esc(err.message)}</p>`
  }
}

function showCart() {
  if (cart.length === 0) {
    app.innerHTML = '<h1>Your Cart</h1><p>Your cart is empty. <a href="#/">Start shopping</a></p>'
    return
  }
  const total = cart.reduce((sum, i) => sum + i.price * i.qty, 0)
  app.innerHTML = `
    <h1>Your Cart</h1>
    <table>
      <tr><th>Product</th><th>Price</th><th>Qty</th><th>Subtotal</th><th></th></tr>
      ${cart.map((i) => `
        <tr>
          <td>${esc(i.image)} ${esc(i.name)}</td>
          <td>${money(i.price)}</td>
          <td><input type="number" min="1" value="${i.qty}" data-qty="${i.id}" style="width:65px"></td>
          <td>${money(i.price * i.qty)}</td>
          <td><button class="btn small secondary" data-remove="${i.id}">Remove</button></td>
        </tr>`).join('')}
    </table>
    <p class="total">Total: ${money(total)}</p>
    <textarea id="address" rows="3" placeholder="Delivery address" style="width:100%"></textarea>
    <p class="error" id="err"></p>
    <button class="btn" id="checkout">Place Order</button>
  `
  app.querySelectorAll('[data-qty]').forEach((input) => {
    input.onchange = () => {
      const item = cart.find((i) => i.id == input.dataset.qty)
      item.qty = Math.max(1, parseInt(input.value, 10) || 1)
      saveCart()
      showCart()
    }
  })
  app.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.onclick = () => {
      cart = cart.filter((i) => i.id != btn.dataset.remove)
      saveCart()
      showCart()
    }
  })
  document.getElementById('checkout').onclick = async () => {
    if (!user) {
      location.hash = '#/login'
      return
    }
    try {
      const order = await api('/api/orders', 'POST', {
        items: cart.map((i) => ({ productId: i.id, quantity: i.qty })),
        address: document.getElementById('address').value
      })
      cart = []
      saveCart()
      app.innerHTML = `<h1>Thank you!</h1><p class="success">Order #${order.id} placed. Total ${money(order.total)}.</p><a class="btn" href="#/orders">View My Orders</a>`
    } catch (err) {
      document.getElementById('err').textContent = err.message
    }
  }
}

async function showOrders() {
  if (!user) {
    location.hash = '#/login'
    return
  }
  const orders = await api('/api/orders')
  app.innerHTML =
    '<h1>My Orders</h1>' +
    (orders.length
      ? orders.map((o) => `
        <div class="order">
          <strong>Order #${o.id}</strong> <span class="muted">${esc(o.created_at)}</span>
          <ul>${o.items.map((i) => `<li>${esc(i.image)} ${esc(i.name)} &times; ${i.quantity} &mdash; ${money(i.price * i.quantity)}</li>`).join('')}</ul>
          <p><strong>Total: ${money(o.total)}</strong></p>
          <p class="muted">Deliver to: ${esc(o.address)}</p>
        </div>`).join('')
      : '<p>You have no orders yet.</p>')
}

function showAuth(mode) {
  const isRegister = mode === 'register'
  app.innerHTML = `
    <form class="box" id="authForm">
      <h2>${isRegister ? 'Create Account' : 'Login'}</h2>
      ${isRegister ? '<input id="name" placeholder="Full name" required>' : ''}
      <input id="email" type="email" placeholder="Email" required>
      <input id="password" type="password" placeholder="Password (min 6 characters)" required>
      <p class="error" id="err"></p>
      <button class="btn" type="submit">${isRegister ? 'Register' : 'Login'}</button>
      <p>${isRegister ? 'Already have an account? <a href="#/login">Login</a>' : 'New here? <a href="#/register">Register</a>'}</p>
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
  const hash = location.hash || '#/'
  if (hash.startsWith('#/product/')) showProduct(hash.split('/')[2])
  else if (hash === '#/cart') showCart()
  else if (hash === '#/orders') showOrders()
  else if (hash === '#/login') showAuth('login')
  else if (hash === '#/register') showAuth('register')
  else showProducts()
}

window.addEventListener('hashchange', router)
renderNav()
router()
