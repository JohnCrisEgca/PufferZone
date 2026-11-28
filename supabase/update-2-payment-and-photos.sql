-- =====================================================================
--  UPDATE 2 - payment instructions + product photo upload
--
--  Already ran schema.sql before? Paste ONLY this file in the Supabase SQL Editor
--  and press Run. (A fresh setup does not need it: schema.sql already includes it.)
--  Safe to run more than once.
-- =====================================================================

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

