# CodeAlpha Task 1: Simple E-commerce Store

A full stack e-commerce site with product listings, a shopping cart, order processing and user login.

## Features
- Product listing with search
- Product details page
- Shopping cart (saved in the browser, change quantity, remove items)
- User registration and login (JWT and bcrypt)
- Order processing with stock check and order history
- SQLite database for users, products and orders

## Tech stack
HTML, CSS, JavaScript, Node.js, Express.js, SQLite (better-sqlite3)

## How to run
npm install
npm start

Open http://localhost:4000. Eight sample products are added automatically on first run.

## API
| Method | Route | Description |
|--------|-------|-------------|
| POST | /api/auth/register | Create an account |
| POST | /api/auth/login | Log in |
| GET | /api/products?search= | List or search products |
| GET | /api/products/:id | Product details |
| POST | /api/orders | Place an order (login required) |
| GET | /api/orders | My orders (login required) |
