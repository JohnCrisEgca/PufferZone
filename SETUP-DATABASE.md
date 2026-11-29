# Connect the shop database (Supabase) – step by step

Until you do this, the website works in **demo mode** (everything is saved only in each person's own browser).
After this, **everything is shared**: customers' accounts, products, stock and orders live in one database,
and **only your Manager account** can see all users, all orders, who bought, and your total earnings – on any phone or computer.

It is free to start (Supabase free plan). It takes about 10 minutes.

## 1. Create the project
1. Go to <https://supabase.com> → **Start your project** → sign up (GitHub or email).
2. **New project** → name it `smokezone`, choose a region close to you (Southeast Asia / Singapore), set a **database password** and save it somewhere safe → **Create new project**. Wait until it finishes.

## 2. Let customers log in right away
**Authentication → Sign In / Providers → Email** → turn **OFF** "Confirm email" → Save.
(If you leave it ON, every customer must click a link in their email before they can log in.)

## 3. Create the tables and rules
1. **SQL Editor → New query**.
2. Open `supabase/schema.sql` in this repo, copy **everything**, paste it → **Run**. You should see "Success".
   It is safe to run it again later.

> **Already ran an older `schema.sql`?** Paste and run `supabase/update-2-payment-and-photos.sql` once (SQL Editor). It adds payment instructions and photo upload. A fresh setup does not need it.

## 4. Connect the website
1. **Project Settings → API** (or **API Keys**). Copy:
   - **Project URL** (looks like `https://abcdxyz.supabase.co`)
   - the **anon public** key (a long text starting with `eyJ...`) – or the **Publishable** key.
2. In `config.js`, fill in:
   ```js
   supabaseUrl: "https://abcdxyz.supabase.co",
   supabaseKey: "eyJ...your anon / publishable key...",
   ```
3. Save, commit and push (GitHub Pages updates in about a minute).

> The anon / publishable key is meant to be public. **Never** put the `service_role` or "secret" key in the website.

## 5. Make YOUR account the Manager (do this once)
1. Open the website and **register** with your own email.
2. Back in Supabase **SQL Editor**, run (use your email):
   ```sql
   update public.profiles set role = 'admin' where lower(email) = lower('your-email@example.com');
   ```
3. Log out and log in on the website. You now see **Dashboard · Products · Orders · Sales** and the **Manager** badge.

Everyone else who registers is a **customer** and cannot become Manager from the website.

## 6. Quick check
- Register a test customer on another phone, place an order → it appears in **Orders** on your phone.
- **Sales** shows all users, who bought and how much, and **Total earned**.

## 7. Forgot-password emails (one-time settings)
In Supabase go to **Authentication → URL Configuration** and set:
- **Site URL:** `https://johncrisegca.github.io/PufferZone/`
- **Redirect URLs:** add `https://johncrisegca.github.io/PufferZone/reset.html`

Without this, the link in the reset email will not bring customers back to the site.
Note: Supabase's built-in email sender is limited to a few emails per hour. That is fine for a small shop; for more, a custom SMTP sender (for example a free-tier mail service) can be added later under **Authentication → SMTP**.

## 8. Legal pages
`terms.html`, `privacy.html` and `about.html` are a **generic template** written for a small shop in the Philippines. Please read them, adjust them to how you really operate (delivery areas, return rules), and have a professional review them if you can.

## 9. Updating an existing database (run these only if you set up earlier)
Open the Supabase **SQL Editor**, paste the file's contents and press **Run**. Each file is safe to run twice.
- `supabase/update-2-payment-and-photos.sql` - payment instructions + product photos.
- `supabase/update-3-orders-delivery-proof.sql` - order numbers, pick-up/delivery with mobile number and address, payment proof upload (private storage). **Run this right after the website update, otherwise customers cannot place orders.**
- `supabase/update-4-staff-details-history.sql` - staff role, product details (puffs / nicotine / description) and the stock history. Run update 3 first. The website keeps working if you have not run it yet (the new fields and history just stay empty / hidden), but staff accounts will not work until you do.

## 9b. Adding a staff member
Staff are people who help with orders (for example a helper at the shop). They can see every order, confirm or cancel it, mark reservations as bought, open payment proofs and restock (+/-). They **cannot** see Sales or earnings, the users list, change prices or products, or edit the payment instructions.
1. The person creates a normal account on the website (Register).
2. In the Supabase **SQL Editor** run (use their email):
   `update public.profiles set role = 'staff' where lower(email) = lower('their-email@example.com');`
3. They log out and in again. To remove staff access, set the role back to `'customer'`.

## 10. Keep the database awake (automatic)
Free Supabase projects pause after about a week with no activity. The file `.github/workflows/keepalive.yml` pings the database twice a week from GitHub for free. You can also open the repo's **Actions** tab, choose **Keep database awake** and press **Run workflow** to test it. It uses only the public URL and anon key from `config.js`.

## Good to know
- Customers log in with their **email** (the username is just the name shown).
- Old demo accounts/orders saved in browsers are **not** moved to the database; customers register again.
- Set the real stock on the **Products** page (the starting 10 is a placeholder).
- Earnings count a confirmed **Buy**, or a confirmed **Reserve** after you tap **Mark as bought**.
- Supabase free projects pause after about a week with no activity; open the dashboard and click **Restore** if that happens.
- To go back to demo mode, empty `supabaseUrl` and `supabaseKey` in `config.js`.
- Passwords need at least 8 characters with a letter and a number. Customers confirm they are 18+ when they first open the site (saved per device).
