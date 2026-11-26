# PufferZone – SmokeZone Puffers Website

A responsive website for SmokeZone Puffers with a dark neon theme that matches the logo (pink, violet, cyan, green and yellow) and an optional light theme.

## Pages

| Page | What it does |
| --- | --- |
| `index.html` | Login page (first page visitors see) |
| `register.html` | Create an account (with legal-age confirmation) |
| `dashboard.html` | After login: product count, units in stock, low/out-of-stock counts, inventory value, restock list, stock by category |
| `products.html` | Product list with search, category and stock filters; add, edit and delete products; adjust stock with + / − |

## Files

- `style.css` – shared theme colors and login/register styling
- `dashboard.css` – dashboard and products styling
- `auth.js` – demo login/register/session (see warning below)
- `store.js` – product and stock data (sample products included)
- `script.js` – login and register forms
- `app.js`, `dashboard.js`, `products.js` – signed-in pages
- `assets/logo.jpg` – SmokeZone Puffers logo

## Usage

Open `index.html` in a browser, or host the folder on any static host (this repo is set up for GitHub Pages).

## Important: demo login and data

Right now accounts, sessions, and products are saved **in each visitor's own browser** (localStorage). That means:

- An account created on one device does not exist on another device.
- Products and stock changes are not shared between people or devices.
- Anyone can open the dashboard files directly, so the login is **not real security**.
- The 10 flavours on first load are the starting list: Black Wave, Taro Ice Cream and Bacteria Monster are available, and the other 7 show **SOLD OUT**. The price (₱350) and the stock of 10 for the available flavours are **placeholders**; set the real numbers on the Products page.

Before using this with real customers or real stock, replace `auth.js` and `store.js` with a real backend such as Firebase or Supabase (or your own server). Their function names (`login`, `register`, `all`, `add`, `update`, `remove`, ...) are the only places the pages talk to the data.
