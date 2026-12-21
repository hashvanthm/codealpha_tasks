# CodeAlpha Task 2: Social Media Platform

A mini social media app where users can post, comment, like and follow each other.

## Features
- User registration and login (JWT and bcrypt)
- User profiles with bio, follower and following counts
- Create and delete posts (up to 280 characters)
- Comments on posts
- Like and unlike posts
- Follow and unfollow users, with an "Everyone" and "Following" feed
- SQLite database for users, posts, comments, likes and follows

## Tech stack
HTML, CSS, JavaScript, Node.js, Express.js, SQLite (better-sqlite3)

## How to run
npm install
npm start

Open http://localhost:4000, register two accounts and try following each other.

## API
| Method | Route | Description |
|--------|-------|-------------|
| POST | /api/auth/register, /api/auth/login | Account access |
| GET | /api/posts?feed=following | Feed |
| POST | /api/posts | Create a post |
| DELETE | /api/posts/:id | Delete your post |
| POST | /api/posts/:id/like | Like or unlike |
| GET, POST | /api/posts/:id/comments | Read or add comments |
| GET | /api/users/:username | Profile and posts |
| PUT | /api/me | Update your bio |
| POST | /api/users/:id/follow | Follow or unfollow |
