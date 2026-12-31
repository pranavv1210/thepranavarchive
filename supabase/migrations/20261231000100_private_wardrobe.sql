create table public.wardrobe_categories (
  slug text primary key,
  name text not null,
  display_order integer not null unique,
  check (slug ~ '^[a-z]+(-[a-z]+)*$')
);

create table public.wardrobe_subcategories (
  category text not null references public.wardrobe_categories(slug),
  name text not null,
  display_order integer not null,
  primary key (category, name),
  unique (category, display_order)
);

insert into public.wardrobe_categories (slug, name, display_order) values
  ('tops', 'Tops', 1), ('bottoms', 'Bottoms', 2), ('outerwear', 'Outerwear', 3),
  ('footwear', 'Footwear', 4), ('accessories', 'Accessories', 5),
  ('other-clothing', 'Other Clothing', 6);

insert into public.wardrobe_subcategories (category, name, display_order)
select group_row.category, label.name, label.position
from (values
  ('tops', array['Formal Shirts','Casual Shirts','Polo Shirts','T-Shirts','Oversized T-Shirts','Hoodies','Sweatshirts']),
  ('bottoms', array['Jeans','Chinos','Formal Trousers','Casual Trousers','Cargo Pants','Track Pants','Joggers','Shorts','Night Pants']),
  ('outerwear', array['Jackets','Blazers','Winter Wear','Coats']),
  ('footwear', array['Sneakers','Running Shoes','Formal Shoes','Loafers','Boots','Sandals','Slippers']),
  ('accessories', array['Watches','Sunglasses','Belts','Wallets','Caps','Bags','Other Accessories']),
  ('other-clothing', array['Gym Wear','Innerwear','Ethnic Wear','Sleepwear','Swimwear'])
) as group_row(category, names)
cross join lateral unnest(group_row.names) with ordinality as label(name, position);

create function public.wardrobe_valid_colors(colors text[]) returns boolean
language sql immutable strict set search_path = ''
as $$
  select cardinality(colors) <= 10 and not exists (
    select from unnest(colors) as color where color is null or length(trim(color)) not between 1 and 80
  );
$$;

create table public.wardrobe_items (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  category text not null,
  subcategory text not null,
  primary_color text not null check (length(trim(primary_color)) between 1 and 80),
  secondary_colors text[] not null default '{}' check (public.wardrobe_valid_colors(secondary_colors)),
  brand text check (length(brand) <= 120),
  pattern text check (length(pattern) <= 120),
  fit text check (length(fit) <= 120),
  style text check (length(style) <= 120),
  occasion text check (length(occasion) <= 120),
  season text check (length(season) <= 120),
  material text check (length(material) <= 120),
  description text check (length(description) <= 2000),
  original_image_path text not null unique check (original_image_path like 'originals/%'),
  clean_image_path text not null unique check (clean_image_path like 'catalog/%'),
  thumbnail_image_path text not null unique check (thumbnail_image_path like 'thumbnails/%'),
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_document tsvector not null default '',
  foreign key (category, subcategory) references public.wardrobe_subcategories(category, name)
);

create index wardrobe_items_created_idx on public.wardrobe_items (created_at, id);
create index wardrobe_items_name_idx on public.wardrobe_items (name, id);
create index wardrobe_items_category_idx on public.wardrobe_items (category, subcategory);
create index wardrobe_items_favorite_idx on public.wardrobe_items (created_at, id) where is_favorite;
create index wardrobe_items_search_idx on public.wardrobe_items using gin (search_document);

create function public.wardrobe_update_item_fields() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.search_document := to_tsvector('simple', concat_ws(' ', new.name, replace(new.category, '-', ' '),
    new.subcategory, new.primary_color, array_to_string(new.secondary_colors, ' '), new.brand,
    new.pattern, new.fit, new.style, new.occasion, new.season, new.material, new.description));
  return new;
end;
$$;

create trigger wardrobe_fill_item_fields before insert or update on public.wardrobe_items
for each row execute function public.wardrobe_update_item_fields();

create table public.wardrobe_uploads (
  id uuid primary key,
  replace_id uuid,
  metadata jsonb not null,
  files jsonb not null,
  paths jsonb not null,
  state text not null default 'pending' check (state in ('pending', 'saved', 'cancelled')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index wardrobe_uploads_expiry_idx on public.wardrobe_uploads (expires_at) where state = 'pending';
create index wardrobe_uploads_original_path_idx on public.wardrobe_uploads ((paths->>'original'));

create table public.wardrobe_cleanup (
  id bigint generated always as identity primary key,
  paths text[] not null,
  run_after timestamptz not null
);
create index wardrobe_cleanup_due_idx on public.wardrobe_cleanup (run_after, id);

alter table public.wardrobe_categories enable row level security;
alter table public.wardrobe_subcategories enable row level security;
alter table public.wardrobe_items enable row level security;
alter table public.wardrobe_uploads enable row level security;
alter table public.wardrobe_cleanup enable row level security;

revoke all on public.wardrobe_categories, public.wardrobe_subcategories, public.wardrobe_items,
  public.wardrobe_uploads, public.wardrobe_cleanup from anon, authenticated, public;
grant select on public.wardrobe_categories, public.wardrobe_subcategories to service_role;
grant select, insert, update, delete on public.wardrobe_items, public.wardrobe_uploads,
  public.wardrobe_cleanup to service_role;
grant usage, select on sequence public.wardrobe_cleanup_id_seq to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe', 'wardrobe', false, 20971520,
  array['image/jpeg','image/png','image/webp','image/avif','image/gif','image/bmp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function public.wardrobe_queue_cleanup(objects text[], expiry timestamptz) returns void
language plpgsql set search_path = ''
as $$
begin
  insert into public.wardrobe_cleanup (paths, run_after) values (objects, now());
  if expiry + interval '1 hour' > now() then
    insert into public.wardrobe_cleanup (paths, run_after) values (objects, expiry + interval '1 hour');
  end if;
end;
$$;

create function public.wardrobe_open_upload(ticket_id uuid, replacement uuid, details jsonb,
                                            descriptors jsonb, object_paths jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare ticket public.wardrobe_uploads;
begin
  insert into public.wardrobe_uploads (id, replace_id, metadata, files, paths, expires_at)
    values (ticket_id, replacement, details, descriptors, object_paths, now() + interval '125 minutes')
    on conflict (id) do nothing;

  select * into strict ticket from public.wardrobe_uploads where id = ticket_id for update;
  if ticket.files <> descriptors or ticket.replace_id is distinct from replacement then
    raise exception 'This upload ID is already in use' using errcode = '23505';
  end if;
  if ticket.state = 'saved' then return to_jsonb(ticket); end if;
  if ticket.state <> 'pending' or ticket.expires_at <= now() then
    raise exception 'This upload has expired' using errcode = '22023';
  end if;

  if replacement is not null and not exists (select from public.wardrobe_items where id = replacement) then
    raise exception 'The item no longer exists' using errcode = 'P0002';
  end if;
  if not exists (
    select from public.wardrobe_subcategories where category = details->>'category' and name = details->>'subcategory'
  ) then
    raise exception 'Choose a subcategory in the selected category' using errcode = '23503';
  end if;

  update public.wardrobe_uploads set metadata = details, expires_at = now() + interval '125 minutes'
    where id = ticket_id returning * into ticket;
  return to_jsonb(ticket);
end;
$$;

create function public.wardrobe_finalize_upload(ticket_id uuid, verified_metadata jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  ticket public.wardrobe_uploads;
  new_item public.wardrobe_items;
  old_item public.wardrobe_items;
  old_expiry timestamptz;
  details jsonb;
begin
  select * into strict ticket from public.wardrobe_uploads where id = ticket_id for update;
  if ticket.state = 'saved' then
    select * into strict new_item from public.wardrobe_items where id = coalesce(ticket.replace_id, ticket.id);
    return to_jsonb(new_item);
  end if;
  if ticket.state <> 'pending' or ticket.expires_at <= now() then
    raise exception 'This upload has expired' using errcode = '22023';
  end if;
  if ticket.metadata <> verified_metadata then
    raise exception 'Upload metadata changed during verification' using errcode = '23505';
  end if;

  details := ticket.metadata || jsonb_build_object(
    'id', coalesce(ticket.replace_id, ticket.id),
    'original_image_path', ticket.paths->>'original',
    'clean_image_path', ticket.paths->>'catalog',
    'thumbnail_image_path', ticket.paths->>'thumbnail'
  );

  if ticket.replace_id is not null then
    select * into strict old_item from public.wardrobe_items where id = ticket.replace_id for update;
    select expires_at into old_expiry from public.wardrobe_uploads where paths->>'original' = old_item.original_image_path;
    perform public.wardrobe_queue_cleanup(
      array[old_item.original_image_path, old_item.clean_image_path, old_item.thumbnail_image_path], old_expiry
    );
    update public.wardrobe_items as item set
      name = value.name, category = value.category, subcategory = value.subcategory,
      primary_color = value.primary_color, secondary_colors = value.secondary_colors, brand = value.brand,
      pattern = value.pattern, fit = value.fit, style = value.style, occasion = value.occasion,
      season = value.season, material = value.material, description = value.description,
      original_image_path = value.original_image_path, clean_image_path = value.clean_image_path,
      thumbnail_image_path = value.thumbnail_image_path
    from jsonb_populate_record(null::public.wardrobe_items, details) as value
    where item.id = ticket.replace_id returning item.* into new_item;
  else
    insert into public.wardrobe_items (
      id, name, category, subcategory, primary_color, secondary_colors, brand, pattern, fit, style,
      occasion, season, material, description, original_image_path, clean_image_path, thumbnail_image_path,
      is_favorite
    )
    select id, name, category, subcategory, primary_color, secondary_colors, brand, pattern, fit, style,
      occasion, season, material, description, original_image_path, clean_image_path, thumbnail_image_path,
      is_favorite
    from jsonb_populate_record(null::public.wardrobe_items, details)
    returning * into new_item;
  end if;

  update public.wardrobe_uploads set state = 'saved', metadata = '{}' where id = ticket_id;
  return to_jsonb(new_item);
end;
$$;

create function public.wardrobe_cancel_upload(ticket_id uuid) returns boolean
language plpgsql set search_path = ''
as $$
declare ticket public.wardrobe_uploads;
begin
  select * into ticket from public.wardrobe_uploads where id = ticket_id for update;
  if not found or ticket.state <> 'pending' then return false; end if;
  update public.wardrobe_uploads set state = 'cancelled', metadata = '{}' where id = ticket_id;
  perform public.wardrobe_queue_cleanup(
    array[ticket.paths->>'original', ticket.paths->>'catalog', ticket.paths->>'thumbnail'], ticket.expires_at
  );
  return true;
end;
$$;

create function public.wardrobe_delete_item(item_id uuid) returns boolean
language plpgsql set search_path = ''
as $$
declare
  deleted public.wardrobe_items;
  expiry timestamptz;
begin
  delete from public.wardrobe_items where id = item_id returning * into deleted;
  if not found then return false; end if;
  select expires_at into expiry from public.wardrobe_uploads where paths->>'original' = deleted.original_image_path;
  perform public.wardrobe_queue_cleanup(
    array[deleted.original_image_path, deleted.clean_image_path, deleted.thumbnail_image_path], expiry
  );
  return true;
end;
$$;

create function public.wardrobe_expire_uploads() returns integer
language plpgsql set search_path = ''
as $$
declare
  ticket_id uuid;
  expired_count integer := 0;
begin
  for ticket_id in
    select id from public.wardrobe_uploads
    where state = 'pending' and expires_at <= now()
    order by expires_at limit 100 for update skip locked
  loop
    if public.wardrobe_cancel_upload(ticket_id) then expired_count := expired_count + 1; end if;
  end loop;
  return expired_count;
end;
$$;

revoke execute on function public.wardrobe_valid_colors(text[]), public.wardrobe_update_item_fields(),
  public.wardrobe_queue_cleanup(text[], timestamptz), public.wardrobe_open_upload(uuid, uuid, jsonb, jsonb, jsonb),
  public.wardrobe_finalize_upload(uuid, jsonb), public.wardrobe_cancel_upload(uuid),
  public.wardrobe_delete_item(uuid), public.wardrobe_expire_uploads() from public, anon, authenticated;

grant execute on function public.wardrobe_valid_colors(text[]),
  public.wardrobe_queue_cleanup(text[], timestamptz), public.wardrobe_open_upload(uuid, uuid, jsonb, jsonb, jsonb),
  public.wardrobe_finalize_upload(uuid, jsonb), public.wardrobe_cancel_upload(uuid),
  public.wardrobe_delete_item(uuid), public.wardrobe_expire_uploads() to service_role;

create function public.wardrobe_broadcast_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'changed', 'wardrobe:changes', true);
  return null;
end;
$$;

revoke execute on function public.wardrobe_broadcast_change() from public, anon, authenticated;

create trigger wardrobe_item_changed after insert or update or delete on public.wardrobe_items
for each statement execute function public.wardrobe_broadcast_change();

create policy "archive viewer can receive wardrobe invalidations"
on realtime.messages for select to authenticated
using (
  realtime.topic() = 'wardrobe:changes'
  and extension = 'broadcast'
  and auth.jwt()->'archive_watch' = 'true'::jsonb
);
