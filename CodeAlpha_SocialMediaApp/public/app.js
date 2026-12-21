const app = document.getElementById('app')
const nav = document.getElementById('nav')

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

let token = localStorage.getItem('token')
let user = JSON.parse(localStorage.getItem('user') || 'null')
let feedMode = 'all'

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
    ? `<a href="#/">Home</a><a href="#/u/${esc(user.username)}">My Profile</a><a href="#" id="logout">Logout</a>`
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
      location.hash = '#/'
      router()
    }
  }
}

function postHtml(p) {
  return `
  <div class="post" data-id="${p.id}">
    <div class="post-head">
      <a href="#/u/${esc(p.username)}">@${esc(p.username)}</a>
      <span class="muted">${esc(p.created_at)}</span>
    </div>
    <p class="text">${esc(p.content)}</p>
    <div class="actions">
      <button class="link-btn like ${p.liked ? 'liked' : ''}">${p.liked ? '♥' : '♡'} <span>${p.likes}</span></button>
      <button class="link-btn toggle-comments">💬 <span>${p.comments}</span></button>
      ${user && user.id === p.user_id ? '<button class="link-btn delete">Delete</button>' : ''}
    </div>
    <div class="comments" hidden></div>
  </div>`
}

function wirePosts(container, reload) {
  container.querySelectorAll('.post').forEach((el) => {
    const id = el.dataset.id

    el.querySelector('.like').onclick = async () => {
      if (!user) return (location.hash = '#/login')
      const data = await api(`/api/posts/${id}/like`, 'POST')
      const btn = el.querySelector('.like')
      btn.classList.toggle('liked', data.liked)
      btn.innerHTML = `${data.liked ? '♥' : '♡'} <span>${data.likes}</span>`
    }

    const del = el.querySelector('.delete')
    if (del) {
      del.onclick = async () => {
        if (confirm('Delete this post?')) {
          await api('/api/posts/' + id, 'DELETE')
          reload()
        }
      }
    }

    el.querySelector('.toggle-comments').onclick = async () => {
      const box = el.querySelector('.comments')
      if (!box.hidden) return (box.hidden = true)
      box.hidden = false
      await loadComments(id, box, el)
    }
  })
}

async function loadComments(id, box, postEl) {
  const comments = await api(`/api/posts/${id}/comments`)
  box.innerHTML =
    (comments.length ? comments.map((c) => `<div class="comment"><b>@${esc(c.username)}</b> ${esc(c.content)}</div>`).join('') : '<p class="muted">No comments yet.</p>') +
    (user
      ? `<form class="comment-form"><input placeholder="Write a comment..." required><button class="btn small">Send</button></form>`
      : '<p class="muted"><a href="#/login">Log in</a> to comment.</p>')
  const form = box.querySelector('form')
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault()
      await api(`/api/posts/${id}/comments`, 'POST', { content: form.querySelector('input').value })
      const counter = postEl.querySelector('.toggle-comments span')
      counter.textContent = Number(counter.textContent) + 1
      loadComments(id, box, postEl)
    }
  }
}

async function showHome() {
  app.innerHTML = `
    ${user ? `
    <form class="box" id="postForm">
      <textarea id="content" rows="3" maxlength="280" placeholder="What's on your mind?"></textarea>
      <div class="count"><span id="chars">0</span>/280</div>
      <p class="error" id="err"></p>
      <button class="btn" style="align-self:flex-end">Post</button>
    </form>
    <div class="tabs">
      <button class="tab ${feedMode === 'all' ? 'active' : ''}" data-mode="all">Everyone</button>
      <button class="tab ${feedMode === 'following' ? 'active' : ''}" data-mode="following">Following</button>
    </div>` : '<div class="box"><b>Welcome to Chirp!</b> <a href="#/register">Create an account</a> to post, like, comment and follow.</div>'}
    <div id="feed">Loading...</div>`

  const feed = document.getElementById('feed')
  async function loadFeed() {
    const posts = await api('/api/posts' + (feedMode === 'following' ? '?feed=following' : ''))
    feed.innerHTML = posts.length ? posts.map(postHtml).join('') : '<p class="muted">No posts to show yet.</p>'
    wirePosts(feed, loadFeed)
  }

  if (user) {
    const content = document.getElementById('content')
    content.oninput = () => (document.getElementById('chars').textContent = content.value.length)
    document.getElementById('postForm').onsubmit = async (e) => {
      e.preventDefault()
      try {
        await api('/api/posts', 'POST', { content: content.value })
        content.value = ''
        document.getElementById('chars').textContent = 0
        document.getElementById('err').textContent = ''
        loadFeed()
      } catch (err) {
        document.getElementById('err').textContent = err.message
      }
    }
    app.querySelectorAll('.tab').forEach((t) => {
      t.onclick = () => {
        feedMode = t.dataset.mode
        showHome()
      }
    })
  }
  loadFeed()
}

async function showProfile(username) {
  try {
    const p = await api('/api/users/' + encodeURIComponent(username))
    const isMe = user && user.id === p.id
    app.innerHTML = `
      <div class="profile">
        <h1>@${esc(p.username)}</h1>
        <p id="bioText">${esc(p.bio) || '<span class="muted">No bio yet.</span>'}</p>
        <div class="stats">
          <span><b id="followers">${p.followers}</b> followers</span>
          <span><b>${p.following}</b> following</span>
          <span><b>${p.posts.length}</b> posts</span>
        </div>
        ${isMe
          ? `<form id="bioForm" style="display:flex;gap:8px"><input id="bio" maxlength="160" placeholder="Update your bio" value="${esc(p.bio)}"><button class="btn small">Save</button></form>`
          : user ? `<button class="btn" id="follow">${p.isFollowing ? 'Unfollow' : 'Follow'}</button>` : ''}
      </div>
      <h2>Posts</h2>
      <div id="feed">${p.posts.length ? p.posts.map(postHtml).join('') : '<p class="muted">No posts yet.</p>'}</div>`
    wirePosts(document.getElementById('feed'), () => showProfile(username))

    const followBtn = document.getElementById('follow')
    if (followBtn) {
      followBtn.onclick = async () => {
        const data = await api(`/api/users/${p.id}/follow`, 'POST')
        followBtn.textContent = data.following ? 'Unfollow' : 'Follow'
        document.getElementById('followers').textContent = data.followers
      }
    }
    const bioForm = document.getElementById('bioForm')
    if (bioForm) {
      bioForm.onsubmit = async (e) => {
        e.preventDefault()
        const data = await api('/api/me', 'PUT', { bio: document.getElementById('bio').value })
        document.getElementById('bioText').textContent = data.bio || 'No bio yet.'
      }
    }
  } catch (err) {
    app.innerHTML = `<p class="error">${esc(err.message)}</p>`
  }
}

function showAuth(mode) {
  const isRegister = mode === 'register'
  app.innerHTML = `
    <form class="box" id="authForm">
      <h2>${isRegister ? 'Create Account' : 'Login'}</h2>
      ${isRegister ? '<input id="username" placeholder="Username" required>' : ''}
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
      if (isRegister) body.username = document.getElementById('username').value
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
  if (hash.startsWith('#/u/')) showProfile(decodeURIComponent(hash.slice(4)))
  else if (hash === '#/login') showAuth('login')
  else if (hash === '#/register') showAuth('register')
  else showHome()
}

window.addEventListener('hashchange', router)
renderNav()
router()
