-- =====================================================================
--  SmokeZone Puffers - shared database (Supabase / PostgreSQL)
--
--  How to use: Supabase dashboard -> SQL Editor -> New query ->
--  paste this WHOLE file -> Run. It is safe to run again later.
--
--  What it gives you
--    * customers register / log in with Supabase Auth
--    * ONE shared list of products and stock for everybody
--    * customer orders are saved here, so the Manager sees them on ANY device
--    * the Manager (role = 'admin') is the ONLY one who can: change products
--      and stock, confirm orders, see every user, every order and the earnings
--    * these rules are enforced HERE in the database (Row Level Security),
--      not just hidden on the screen
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text not null,
  email       text not null,
  role        text not null default 'customer' check (role in ('customer', 'admin')),
  created_at  timestamptz not null default now()
);
create unique index if not exists profiles_username_key on public.profiles (lower(username));
create unique index if not exists profiles_email_key    on public.profiles (lower(email));

create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  sku         text not null default '',
  name        text not null check (length(btrim(name)) > 0),
  category    text not null default 'Other',
  price       numeric(10, 2) not null default 0 check (price >= 0),
  stock       integer not null default 0 check (stock >= 0),
  reorder     integer not null default 3 check (reorder >= 0),
  image       text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.orders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles (id) on delete set null,
  username    text not null,
  email       text not null,
  type        text not null check (type in ('buy', 'reserve')),
  status      text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  items       jsonb not null,            -- [{productId, name, image, unitPrice, qty}]
  pieces      integer not null check (pieces > 0),
  subtotal    numeric(10, 2) not null,
  discount    numeric(10, 2) not null default 0,
  total       numeric(10, 2) not null,
  note        text not null default '',
  paid_at     timestamptz,               -- set when a reservation is marked as bought
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists orders_user_idx    on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx  on public.orders (status);

create table if not exists public.settings (
  key    text primary key,
  value  numeric not null
);
-- pesos taken off every PAIR of two different flavours (300 + 300 = 600 - 100 = 500)
insert into public.settings (key, value) values ('pair_discount', 100) on conflict (key) do nothing;

-- ---------- Starting products (only when the table is empty) ----------
-- Black Wave, Taro Ice Cream and Bacteria Monster are available; the rest are SOLD OUT.
-- The stock of 10 is a placeholder: set the real numbers on the Products page.
insert into public.products (sku, name, category, price, stock, reorder, image)
select v.sku, v.name, 'Disposables', 300, v.stock, 3, 'assets/products/' || v.photo || '.jpg'
from (values
  ('PZ-001', 'Cheer Blast - Lychee',      'cheer-blast',      0),
  ('PZ-002', 'Bacteria Monster - Yakult', 'bacteria-monster', 10),
  ('PZ-003', 'Trouble Purple - Grapes',   'trouble-purple',   0),
  ('PZ-004', 'Yellow Summer - Mango',     'yellow-summer',    0),
  ('PZ-005', 'Very Baguio - Strawberry',  'very-baguio',      0),
  ('PZ-006', 'Taro Ice Cream - Taro',     'taro-ice-cream',   10),
  ('PZ-007', 'Green Tokyo - Matcha',      'green-tokyo',      0),
  ('PZ-008', 'Red Pulp - Watermelon',     'red-pulp',         0),
  ('PZ-009', 'Black Wave - Blackcurrant', 'black-wave',       10),
  ('PZ-010', 'Very More - Mixed Berries', 'very-more',        0)
) as v (sku, name, photo, stock)
where not exists (select 1 from public.products);

-- ---------- Helper: is the signed-in user the Manager? ----------------

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------- Every new sign-up gets a profile (always a customer) ------
-- The role is NEVER taken from what the browser sends.

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  uname text := btrim(coalesce(new.raw_user_meta_data ->> 'username', ''));
begin
  if uname !~ '^[A-Za-z0-9_.-]{3,30}$' then
    raise exception 'Username must be 3-30 letters, numbers, dots, dashes or underscores.';
  end if;
  insert into public.profiles (id, username, email) values (new.id, uname, new.email);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Lets the register page say "username already taken" before creating the account.
create or replace function public.username_available(p_username text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(btrim(p_username)));
$$;

-- ---------- Row Level Security ----------------------------------------

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.orders   enable row level security;
alter table public.settings enable row level security;

-- profiles: you see yourself; the Manager sees everybody. Nobody edits a profile from the website,
-- so nobody can promote themselves to Manager.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- products: every signed-in user can look; only the Manager can change.
drop policy if exists products_select on public.products;
create policy products_select on public.products for select to authenticated using (true);
drop policy if exists products_insert on public.products;
create policy products_insert on public.products for insert to authenticated with check (public.is_admin());
drop policy if exists products_update on public.products;
create policy products_update on public.products for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists products_delete on public.products;
create policy products_delete on public.products for delete to authenticated using (public.is_admin());

-- orders: you see only your own; the Manager sees all. All changes go through the functions below.
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- settings: everybody signed in can read; only the Manager can change.
drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings for select to authenticated using (true);
drop policy if exists settings_update on public.settings;
create policy settings_update on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Table permissions: the website (anon / authenticated) gets the minimum.
revoke all on public.profiles, public.products, public.orders, public.settings from anon, authenticated;
grant select on public.profiles, public.orders, public.settings to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant update (value) on public.settings to authenticated;

-- ---------- Orders: price is worked out HERE, never trusted from the browser -----
-- (place_order itself is defined further down, in the order-details section)

-- Manager: confirm an order. This is the ONLY thing that takes stock out, and it is all-or-nothing.
create or replace function public.confirm_order(p_id uuid)
returns public.orders
language plpgsql security definer set search_path = ''
as $$
declare
  ord  public.orders;
  rec  record;
  prod public.products;
begin
  if not public.is_admin() then raise exception 'Only the Manager can confirm orders.'; end if;
  select * into ord from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if ord.status <> 'pending' then raise exception 'This order is already %.', ord.status; end if;

  for rec in select value from jsonb_array_elements(ord.items) order by value ->> 'productId' loop
    select * into prod from public.products where id = (rec.value ->> 'productId')::uuid for update;
    if not found then raise exception '% no longer exists.', rec.value ->> 'name'; end if;
    if prod.stock < (rec.value ->> 'qty')::integer then
      raise exception 'Not enough stock for %: only % left, order needs %.',
        prod.name, prod.stock, (rec.value ->> 'qty')::integer;
    end if;
    update public.products set stock = stock - (rec.value ->> 'qty')::integer where id = prod.id;
  end loop;

  update public.orders set status = 'confirmed', decided_at = now() where id = p_id returning * into ord;
  return ord;
end;
$$;

-- Manager can cancel any pending order; a customer only their own pending order.
create or replace function public.cancel_order(p_id uuid)
returns public.orders
language plpgsql security definer set search_path = ''
as $$
declare
  ord public.orders;
begin
  select * into ord from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if not (public.is_admin() or ord.user_id = auth.uid()) then raise exception 'You can only cancel your own orders.'; end if;
  if ord.status <> 'pending' then raise exception 'This order is already %.', ord.status; end if;
  update public.orders set status = 'cancelled', decided_at = now() where id = p_id returning * into ord;
  return ord;
end;
$$;

-- Manager: a confirmed reservation was picked up and paid. Only then does it count as earnings.
create or replace function public.mark_bought(p_id uuid)
returns public.orders
language plpgsql security definer set search_path = ''
as $$
declare
  ord public.orders;
begin
  if not public.is_admin() then raise exception 'Only the Manager can do this.'; end if;
  select * into ord from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if ord.type <> 'reserve' or ord.status <> 'confirmed' then
    raise exception 'Only a confirmed reservation can be marked as bought.';
  end if;
  if ord.paid_at is not null then raise exception 'Already marked as bought.'; end if;
  update public.orders set paid_at = now() where id = p_id returning * into ord;
  return ord;
end;
$$;

-- Manager: change stock by +/- amount without overwriting a change made at the same moment.
create or replace function public.adjust_stock(p_id uuid, p_delta integer)
returns public.products
language plpgsql security definer set search_path = ''
as $$
declare
  prod public.products;
begin
  if not public.is_admin() then raise exception 'Only the Manager can change products and stock.'; end if;
  update public.products set stock = greatest(0, stock + p_delta) where id = p_id returning * into prod;
  if not found then raise exception 'Product not found.'; end if;
  return prod;
end;
$$;

-- Only signed-in users may call the order functions; nobody anonymous (except the username check).
revoke all on function public.is_admin()                           from public, anon;
revoke all on function public.confirm_order(uuid)                  from public, anon;
revoke all on function public.cancel_order(uuid)                   from public, anon;
revoke all on function public.mark_bought(uuid)                    from public, anon;
revoke all on function public.adjust_stock(uuid, integer)          from public, anon;
revoke all on function public.username_available(text)             from public;
grant execute on function public.is_admin()                        to authenticated;
grant execute on function public.confirm_order(uuid)               to authenticated;
grant execute on function public.cancel_order(uuid)                to authenticated;
grant execute on function public.mark_bought(uuid)                to authenticated;
grant execute on function public.adjust_stock(uuid, integer)       to authenticated;
grant execute on function public.username_available(text)          to anon, authenticated;

-- ---------- Shop info: payment instructions (the Manager writes, customers read) ----------

create table if not exists public.shop_info (
  key         text primary key,
  value       text not null default '',
  updated_at  timestamptz not null default now(),
  constraint shop_info_value_len check (length(value) <= 1000)
);
alter table public.shop_info enable row level security;

drop policy if exists shop_info_select on public.shop_info;
create policy shop_info_select on public.shop_info for select to authenticated using (true);
drop policy if exists shop_info_insert on public.shop_info;
create policy shop_info_insert on public.shop_info for insert to authenticated with check (public.is_admin());
drop policy if exists shop_info_update on public.shop_info;
create policy shop_info_update on public.shop_info for update to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.shop_info from anon, authenticated;
grant select, insert, update on public.shop_info to authenticated;

insert into public.shop_info (key, value) values ('payment_instructions', '') on conflict (key) do nothing;

-- ---------- Product photos (Supabase Storage) ----------
-- Anyone can SEE a photo; only the Manager can add, replace or delete photos.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists product_images_insert on storage.objects;
create policy product_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists product_images_update on storage.objects;
create policy product_images_update on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin()) with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists product_images_delete on storage.objects;
create policy product_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

-- ---------- Order numbers, delivery / pick-up details, payment proof ----------

alter table public.orders add column if not exists order_no   bigint generated by default as identity;
alter table public.orders add column if not exists fulfilment text not null default 'pickup';
alter table public.orders add column if not exists phone      text not null default '';
alter table public.orders add column if not exists address    text not null default '';
alter table public.orders add column if not exists pay_proof  text not null default '';   -- file path in the private payment-proofs bucket
alter table public.orders add column if not exists proof_at   timestamptz;
create unique index if not exists orders_order_no_key on public.orders (order_no);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_fulfilment_check') then
    alter table public.orders add constraint orders_fulfilment_check check (fulfilment in ('pickup', 'delivery'));
  end if;
end $$;

-- place_order now also takes pick-up/delivery, mobile number and address.
-- (The old 3-argument version is removed so the website never calls it by mistake.)
drop function if exists public.place_order(text, jsonb, text);

create or replace function public.place_order(
  p_type text, p_items jsonb, p_note text default '',
  p_fulfilment text default 'pickup', p_phone text default '', p_address text default '')
returns public.orders
language plpgsql security definer set search_path = ''
as $$
declare
  uid      uuid := auth.uid();
  prof     public.profiles;
  it       jsonb;
  pid      uuid;
  q        integer;
  prod     public.products;
  lines    jsonb := '[]'::jsonb;
  seen     uuid[] := '{}';
  pieces   integer := 0;
  most     integer := 0;
  subtotal numeric := 0;
  pairs    integer;
  d        numeric;
  disc     numeric;
  ph       text;
  addr     text;
  ord      public.orders;
begin
  if uid is null then raise exception 'Please log in first.'; end if;
  select * into prof from public.profiles where id = uid;
  if not found then raise exception 'Account not found.'; end if;
  if p_type is null or p_type not in ('buy', 'reserve') then raise exception 'Unknown order type.'; end if;
  if p_fulfilment is null or p_fulfilment not in ('pickup', 'delivery') then raise exception 'Please choose pick-up or delivery.'; end if;

  -- Philippine mobile number: 09171234567, +639171234567 or 639171234567 -> stored as 09171234567
  ph := regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g');
  if ph ~ '^\+?63' then ph := '0' || regexp_replace(ph, '^\+?63', ''); end if;
  if ph !~ '^09[0-9]{9}$' then raise exception 'Please enter a valid mobile number, for example 0917 123 4567.'; end if;

  addr := left(btrim(coalesce(p_address, '')), 200);
  if p_fulfilment = 'delivery' then
    if length(addr) < 10 then raise exception 'Please enter your complete delivery address (house no., street, barangay, city).'; end if;
  else
    addr := '';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Please choose at least 1 flavour.';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'Too many flavours in one order.'; end if;
  if (select count(*) from public.orders where user_id = uid and status = 'pending') >= 10 then
    raise exception 'You already have 10 pending orders. Please wait for the Manager to confirm them.';
  end if;

  for it in select value from jsonb_array_elements(p_items) loop
    begin
      pid := (it ->> 'product_id')::uuid;
      q   := (it ->> 'qty')::integer;
    exception when others then
      raise exception 'Invalid order.';
    end;
    if q is null or q < 1 or q > 100 then raise exception 'Invalid quantity.'; end if;
    if pid = any (seen) then raise exception 'Each flavour can only be listed once.'; end if;
    seen := seen || pid;

    select * into prod from public.products where id = pid;
    if not found then raise exception 'That product no longer exists.'; end if;
    if prod.stock <= 0 then raise exception '% is sold out.', prod.name; end if;
    if q > prod.stock then raise exception 'Only % of % available right now.', prod.stock, prod.name; end if;

    lines    := lines || jsonb_build_object('productId', prod.id, 'name', prod.name, 'image', prod.image,
                                            'unitPrice', prod.price, 'qty', q);
    pieces   := pieces + q;
    subtotal := subtotal + q * prod.price;
    most     := greatest(most, q);
  end loop;

  select value into d from public.settings where key = 'pair_discount';
  d     := coalesce(d, 100);
  pairs := least(pieces / 2, pieces - most);          -- pairs of two DIFFERENT flavours
  disc  := least(pairs * d, subtotal);

  insert into public.orders (user_id, username, email, type, items, pieces, subtotal, discount, total, note, fulfilment, phone, address)
  values (uid, prof.username, prof.email, p_type, lines, pieces, subtotal, disc, subtotal - disc,
          left(btrim(coalesce(p_note, '')), 200), p_fulfilment, ph, addr)
  returning * into ord;
  return ord;
end;
$$;

-- Customer: attach a payment screenshot (already uploaded to the private bucket) to their own open order.
create or replace function public.attach_proof(p_id uuid, p_path text)
returns public.orders
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  ord public.orders;
begin
  if uid is null then raise exception 'Please log in first.'; end if;
  select * into ord from public.orders where id = p_id for update;
  if not found or ord.user_id is distinct from uid then raise exception 'Order not found.'; end if;
  if ord.status = 'cancelled' then raise exception 'This order was cancelled.'; end if;
  if ord.paid_at is not null then
    raise exception 'This order is already paid.';
  end if;
  if p_path is null or length(p_path) > 200 or split_part(p_path, '/', 1) <> uid::text or p_path !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]+$' then
    raise exception 'Invalid file.';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'payment-proofs' and name = p_path) then
    raise exception 'Upload the screenshot first.';
  end if;
  update public.orders set pay_proof = p_path, proof_at = now() where id = p_id returning * into ord;
  return ord;
end;
$$;

revoke all on function public.place_order(text, jsonb, text, text, text, text) from public, anon;
revoke all on function public.attach_proof(uuid, text)                         from public, anon;
grant execute on function public.place_order(text, jsonb, text, text, text, text) to authenticated;
grant execute on function public.attach_proof(uuid, text)                         to authenticated;

-- ---------- Payment proof screenshots (PRIVATE bucket) ----------
-- A customer can add files only inside their own folder (<their user id>/...) and read them back;
-- the Manager can read every proof. Nobody else can see them, and the files are not public links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists payment_proofs_insert on storage.objects;
create policy payment_proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists payment_proofs_select on storage.objects;
create policy payment_proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (split_part(name, '/', 1) = auth.uid()::text or public.is_admin()));
drop policy if exists payment_proofs_delete on storage.objects;
create policy payment_proofs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and public.is_admin());

-- =====================================================================
--  LAST STEP (do it ONCE, after you have registered on the website):
--  make YOUR account the Manager. Replace the email with yours, then run:
--
--    update public.profiles set role = 'admin' where lower(email) = lower('your-email@example.com');
--
--  Log out and log in again on the website to see the Manager pages.
-- =====================================================================
