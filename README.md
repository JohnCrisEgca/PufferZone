# PufferZone – SmokeZone Puffers Website

A responsive website for SmokeZone Puffers with a dark neon theme that matches the logo (pink, violet, cyan, green and yellow) and an optional light theme.

## Pages

| Page | Manager | Customer |
| --- | --- | --- |
| `index.html` | Login (first page visitors see) | same |
| `register.html` | Create an account (every new account is a **customer**) | same |
| `dashboard.html` | **Coming Soon!** poster, orders waiting, needs restocking, stock by category | **Coming Soon!** poster, available flavours, my recent orders |
| `products.html` | **Products & Stock**: search/filter, add, edit, delete, adjust stock with + / − | **Shop**: each available flavour has **Buy** and **Reserve**; sold-out flavours show SOLD OUT |
| `orders.html` | **Orders**: all orders; **Confirm** (takes the quantity out of stock) or Cancel; **Mark as bought** on a confirmed reservation once paid | **My Orders**: own orders; can cancel a pending one |
| `sales.html` | **Sales & Customers** (Manager only): total earned, who bought and how much, sold per flavour, sales history, users list | not available (sent back to the Dashboard) |

**Earnings** count a confirmed **Buy** order, or a confirmed **Reserve** order after the Manager taps **Mark as bought**. Pending, cancelled and unpaid reservations are not counted (unpaid reservations are shown separately). The Sales page never shows passwords.

Customers can never change products or stock. A Buy or Reserve is only a request; stock only goes down when the Manager confirms it.

## Payment instructions, notifications and photos

- **Payment instructions**: on the Manager's Dashboard, write how customers should pay (for example your GCash number). Customers see it after they order, on **My Orders** while an order is open, and on their Dashboard.
- **Order notifications**: when the Manager confirms or cancels an order (or marks a reservation as paid), the customer sees a banner on any page and a number on the **My Orders** tab. It disappears once they open My Orders. (In-app only; no email or SMS is sent.)
- **Flavour photos**: when adding or editing a product, the Manager taps **Choose photo**. The photo is resized in the browser and saved in Supabase Storage (database mode) or in the browser (demo mode). Only the Manager can upload.

## Account safety, legal pages and 18+ gate
- **Forgot password:** `forgot.html` sends a reset email, `reset.html` sets the new password (see SETUP-DATABASE.md step 7).
- **18+ gate** (`agegate.js`) on the login and register pages, once per device.
- **About & FAQ, Terms, Privacy** pages (`about.html`, `terms.html`, `privacy.html`) and a friendly `404.html`. These are generic templates - review them before relying on them.
- Installable on phones (`manifest.webmanifest`) and share previews (Open Graph tags).

## Orders: delivery, receipts, payment proof, exports
- Every order gets a number (**SZ-0001**), and customers choose **Pick-up** or **Delivery** and give a mobile number (and address for delivery). The Manager sees them on the Orders page (tap the number to call).
- **Receipt** page for every order (`receipt.html`): print it or save it as PDF.
- Customers can **send a payment screenshot**; only that customer and the Manager can open it (private storage).
- **Sales** page: download all orders for Excel/Google Sheets (CSV) and a full JSON backup.
- A GitHub Action keeps the free database from pausing (`.github/workflows/keepalive.yml`).

## Products, search and staff
- Products can have **puffs, nicotine and a description** that customers see; the shop page has **search, sort and category buttons**.
- **Stock history** (Manager and staff): every restock, adjustment and confirmed order is logged automatically.
- **Staff role**: an order-desk account that cannot see sales or change prices (see SETUP-DATABASE.md, 9b).

## Prices

- Every flavour is **₱300**.
- Any **2 different flavours = ₱500** (₱100 off each pair; set by `pairDiscount` in `config.js`).
- Two of the *same* flavour are not a pair (₱600). 3 different = ₱800, 4 different = ₱1,000.
- One order can hold several flavours; the dialog shows the live total and how to get the pair deal.

## Becoming the Manager

*Database mode:* register, then set your role once in the Supabase SQL Editor (see SETUP-DATABASE.md, step 5). The passcode below is for demo mode only.

*Demo mode:*

1. Log in with your own account.
2. On the Dashboard, tap **Manager? Unlock Manager access** (bottom of the page).
3. Enter the Manager passcode. The account becomes the Manager on that device (a **Manager** badge shows at the top).
4. **Lock Manager access on this device** (bottom of the Dashboard) switches back to a customer.

The passcode is stored in `config.js` only as a salted hash, never as plain text. After 5 wrong tries the unlock is paused for 5 minutes.

## Shared database (Supabase)

Fill in `supabaseUrl` and `supabaseKey` in `config.js` (guide: [SETUP-DATABASE.md](SETUP-DATABASE.md)) and the site switches from demo mode to **database mode**:

- accounts, products, stock and orders are shared on every device
- the **Manager** (set once in the database) is the only one who can change products and stock, confirm orders, and see all users, all orders, who bought and the total earned
- the rules are enforced by the database itself (`supabase/schema.sql`, Row Level Security): prices are worked out on the server, customers can only see their own orders, and nobody can promote themselves
- customers log in with their email

Without those two values the site stays in demo mode.

## Files

- `config.js` – database connection (`supabaseUrl`, `supabaseKey`), Manager passcode hash (demo mode) and the optional `managerChatUrl`
- `db.js` – talks to the Supabase database
- `supabase/schema.sql` – database tables, security rules and order functions (fresh setup)
- `supabase/update-2-payment-and-photos.sql` – only for databases created before payment instructions / photo upload existed
- `SETUP-DATABASE.md` – how to connect the database
- `style.css` – shared theme colors and login/register styling
- `dashboard.css` – dashboard, shop and orders styling
- `auth.js` – demo login/register/session and roles (see warning below)
- `store.js` – product and stock data (manager-only changes)
- `orders-store.js` – buy/reserve orders
- `script.js` – login and register forms
- `app.js`, `dashboard.js`, `products.js`, `orders.js`, `sales.js` – signed-in pages
- `assets/logo.jpg`, `assets/products/` (flavour photos), `assets/coming-soon.jpg` (Coming Soon! poster)

## Usage

Open `index.html` in a browser, or host the folder on any static host (this repo is set up for GitHub Pages).

To let customers send their order to you, set `managerChatUrl` in `config.js` to your Messenger link (for example `https://m.me/YourPageName`). Customers then get a **Send to manager** button that copies their order text and opens your chat.

## Important: demo mode (no database connected)

While `supabaseUrl` / `supabaseKey` are empty, accounts, roles, sessions, products and orders are saved **in each visitor's own browser** (localStorage). That means:

- An account created on one device does not exist on another device, so the Sales page only lists the users and orders saved on the Manager's own device.
- **Stock and price changes made by the Manager are not seen by customers**, and **orders placed on a customer's phone are not seen on the Manager's phone**, because nothing is shared between devices.
- The Manager role is only a screen-level switch on that device, so it is **not real security** (this also applies to the Sales page: it is hidden from customers on screen, but not truly secret until a real backend is used): anyone can edit their own browser's storage.
- The 10 flavours on first load are the starting list: Black Wave, Taro Ice Cream and Bacteria Monster are available, and the other 7 show **SOLD OUT**. The stock of 10 for the available flavours is a **placeholder**; set the real numbers on the Products page.

Before using Buy/Reserve with real customers and real stock, connect the database (see above).
