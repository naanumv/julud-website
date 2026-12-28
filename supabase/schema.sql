-- =====================================================================
-- Juloodh website: database, security rules and image storage
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- It is safe to run again: it only creates what is missing.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

-- One row per person who can sign in. Created automatically when an
-- account is added in Supabase Auth (see handle_new_user below).
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  display_name text not null default '',
  bio          text not null default '',
  avatar_url   text,
  role         text not null default 'writer' check (role in ('owner', 'editor', 'writer')),
  can_publish  boolean not null default false,
  created_at   timestamptz not null default now()
);
-- Public profile details. Each one, and the photo, has its own choice of where
-- it shows: 'articles' (on the profile page and with every article),
-- 'profile' (on the profile page only) or 'private' (nowhere). Only what is
-- chosen ever reaches visitors (see the authors view).
alter table public.profiles add column if not exists title         text not null default '';
alter table public.profiles add column if not exists location      text not null default '';
alter table public.profiles add column if not exists website       text not null default '' check (website = '' or website ~ '^https://');
-- What the photo shows, for screen readers. The photo shows on the site only once it has one.
alter table public.profiles add column if not exists avatar_alt    text not null default '';
alter table public.profiles add column if not exists vis_photo    text not null default 'articles' check (vis_photo    in ('articles', 'profile', 'private'));
alter table public.profiles add column if not exists vis_bio      text not null default 'articles' check (vis_bio      in ('articles', 'profile', 'private'));
alter table public.profiles add column if not exists vis_title    text not null default 'articles' check (vis_title    in ('articles', 'profile', 'private'));
alter table public.profiles add column if not exists vis_location text not null default 'private'  check (vis_location in ('articles', 'profile', 'private'));
alter table public.profiles add column if not exists vis_website  text not null default 'profile'  check (vis_website  in ('articles', 'profile', 'private'));
-- Earlier versions had a single on/off switch per detail (show_photo and so
-- on). Carry each choice over once (on = articles, off = private), then
-- remove the old switches.
drop view if exists public.authors;
do $$
declare k text;
begin
  foreach k in array array['photo', 'bio', 'title', 'location', 'website'] loop
    if exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'profiles' and column_name = 'show_' || k) then
      execute format('update public.profiles set vis_%1$s = case when show_%1$s then ''articles'' else ''private'' end', k);
      execute format('alter table public.profiles drop column show_%s', k);
    end if;
  end loop;
end $$;
-- Telegram writing bot: the writer's linked Telegram account, the language the
-- bot speaks to them, and a short one-time code used to link it.
alter table public.profiles add column if not exists telegram_lang         text not null default 'en' check (telegram_lang in ('en', 'dv'));
alter table public.profiles add column if not exists telegram_code         text;
alter table public.profiles add column if not exists telegram_code_expires timestamptz;
-- The Telegram accounts each writer has linked (up to 5 each, for example a
-- phone and a second phone). The name and @username are saved when the
-- account is linked and refreshed whenever it writes to the bot, so the
-- writer can tell their accounts apart; the number always identifies it.
create table if not exists public.telegram_accounts (
  telegram_user_id bigint primary key,
  profile_id       uuid not null references public.profiles (id) on delete cascade,
  first_name       text not null default '',
  last_name        text not null default '',
  username         text not null default '',
  linked_at        timestamptz not null default now(),
  last_seen_at     timestamptz not null default now()
);
create index if not exists telegram_accounts_profile_idx on public.telegram_accounts (profile_id);
-- Earlier versions kept one linked account on the profile: move it over once.
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'profiles' and column_name = 'telegram_user_id') then
    insert into public.telegram_accounts (telegram_user_id, profile_id)
      select telegram_user_id, id from public.profiles where telegram_user_id is not null
      on conflict do nothing;
    alter table public.profiles drop column telegram_user_id;
  end if;
end $$;

-- Site-wide settings. Exactly one row (id = 1).
create table if not exists public.site_settings (
  id           int primary key default 1 check (id = 1),
  site_name    text not null default 'Juloodh',
  tagline_en   text not null default 'Thoughts, knowledge and news',
  tagline_dv   text not null default '',
  about_en     text not null default '',
  about_dv     text not null default '',
  contact_email text not null default '',
  default_lang text not null default 'en' check (default_lang in ('en', 'dv')),
  social       jsonb not null default '{}'::jsonb,
  updated_at   timestamptz not null default now()
);
alter table public.site_settings add column if not exists logo_url text;
-- What the logo shows, for screen readers. The uploaded logo is used only once it has one.
alter table public.site_settings add column if not exists logo_alt text not null default '';
alter table public.site_settings add column if not exists telegram_on boolean not null default true;
alter table public.site_settings add column if not exists push_on boolean not null default true;
-- Post new articles to the Viber channels too (listed in Site settings).
alter table public.site_settings add column if not exists viber_on boolean not null default true;
-- Set once a channel from the VIBER_AUTH_TOKEN setting has moved into the Viber channel list.
alter table public.site_settings add column if not exists viber_moved boolean not null default false;
-- The name the writing helper in the Telegram bot gives itself (Site settings).
alter table public.site_settings add column if not exists assistant_name text not null default '' check (char_length(assistant_name) <= 30);
-- Set once the single channel of earlier versions has moved into the channel list.
alter table public.site_settings add column if not exists channels_moved boolean not null default false;
alter table public.site_settings add column if not exists contact_phone text not null default '' check (contact_phone ~ '^[+0-9 ()-]{0,25}$');
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

-- Sections (categories). Each gets an automatic layout on the site.
create table if not exists public.sections (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_en        text not null,
  name_dv        text not null default '',
  description_en text not null default '',
  description_dv text not null default '',
  color          text not null default '#0e5a70' check (color ~ '^#[0-9a-fA-F]{6}$'),
  position       int not null default 0,
  in_menu        boolean not null default true,
  created_at     timestamptz not null default now()
);

-- Free pages such as About or Contact, with an optional Dhivehi version.
create table if not exists public.pages (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title      text not null,
  body       text not null default '',
  title_dv   text not null default '',
  body_dv    text not null default '',
  cover_url  text,
  cover_alt  text not null default '',
  published  boolean not null default true,
  in_menu    boolean not null default false,
  in_footer  boolean not null default true,
  position   int not null default 0,
  updated_at timestamptz not null default now()
);

-- Articles. A post with status 'published' and a future published_at is a
-- scheduled post: the security rules below hide it until that moment, so
-- scheduling works without any timer.
create table if not exists public.posts (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title           text not null default '',
  excerpt         text not null default '',
  body            text not null default '',
  body_text       text not null default '',
  cover_url       text,
  cover_alt       text not null default '',
  section_id      uuid references public.sections (id) on delete set null,
  author_id       uuid references public.profiles (id) on delete set null,
  status          text not null default 'draft' check (status in ('draft', 'review', 'published')),
  published_at    timestamptz,
  lang            text not null default 'en' check (lang in ('en', 'dv')),
  tags            text[] not null default '{}',
  is_breaking     boolean not null default false,
  is_featured     boolean not null default false,
  reading_minutes int not null default 1,
  views           int not null default 0,
  likes           int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- When the article was posted to the Telegram channels (set only by the site's server).
alter table public.posts add column if not exists telegram_sent_at timestamptz;
-- Earlier versions posted to one channel and kept the article's post here.
-- These move once into channel_posts (below) and are not used after that.
alter table public.posts add column if not exists telegram_message_id bigint;
alter table public.posts add column if not exists telegram_photo      text;
alter table public.posts add column if not exists telegram_hash       text;
-- When the article was posted to the Viber channels (set only by the site's
-- server). Viber can't change or remove a post afterwards, so it is posted once.
alter table public.posts add column if not exists viber_sent_at timestamptz;
-- When readers were notified (web push), also set only by the site's server.
alter table public.posts add column if not exists push_sent_at timestamptz;
-- The article read aloud in its writer's own voice (made by the "Read
-- articles aloud" GitHub workflow): the MP3, what it was made from, when
-- each paragraph starts, in seconds, and the voice's name for readers.
alter table public.posts add column if not exists audio_url   text;
alter table public.posts add column if not exists audio_hash  text;
alter table public.posts add column if not exists audio_marks jsonb;
alter table public.posts add column if not exists audio_voice text;
alter table public.posts add column if not exists telegram_audio_id bigint;

-- "My voice": a writer's own short recording and the words in it, given with
-- their agreement, to read their articles aloud. Only the writer sees and
-- changes theirs; the recording itself is kept in the private "voices" store.
create table if not exists public.voices (
  profile_id  uuid primary key references public.profiles (id) on delete cascade,
  clip_path   text not null,
  ref_text    text not null check (length(ref_text) between 2 and 600),
  name        text not null default '' check (length(name) <= 60),
  consent_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists posts_public_idx on public.posts (status, published_at desc);
create index if not exists posts_section_idx on public.posts (section_id);
create index if not exists posts_author_idx on public.posts (author_id);

-- Telegram writing bot: an article being sent in parts. Everything the writer
-- sends between "New article" and "Done" is collected here, in order, so long
-- texts that Telegram splits into several messages become one article.
-- Only the site's server (secret key) reads or writes this table.
create table if not exists public.telegram_sessions (
  telegram_user_id  bigint primary key,
  profile_id        uuid not null references public.profiles (id) on delete cascade,
  chat_id           bigint not null,
  prompt_message_id bigint,
  parts             jsonb not null default '[]'::jsonb,
  expires_at        timestamptz not null default now() + interval '1 hour'
);

-- The Telegram channels the site posts to, set in Site settings by the owner.
-- chat_id is the channel's number (or @name); username its public @name, for
-- links. A channel that is off gets no new articles, but its posts still follow
-- edits and removals. Only the site's server (secret key) reads or writes it.
create table if not exists public.telegram_channels (
  id         uuid primary key default gen_random_uuid(),
  chat_id    text not null unique,
  username   text,
  title      text not null default '',
  active     boolean not null default true,
  position   int not null default 0,
  created_at timestamptz not null default now()
);

-- Each article's post in each channel, so title and photo changes can update
-- it and deleting the article can remove it, with the audio sent under it.
-- Removing a channel from the list forgets its posts (they stay in Telegram).
create table if not exists public.channel_posts (
  post_id    uuid not null references public.posts (id) on delete cascade,
  channel_id uuid not null references public.telegram_channels (id) on delete cascade,
  message_id bigint,
  photo      text,
  hash       text,
  audio_id   bigint,
  sent_at    timestamptz not null default now(),
  primary key (post_id, channel_id)
);

-- The Viber channels the site posts to, set in Site settings by the owner.
-- token is the channel's own key from its Developer Tools: it is secret, so
-- only the site's server (secret key) reads or writes this table, and the
-- owner's screen never gets it back. sender is the superadmin posts are sent as.
create table if not exists public.viber_channels (
  id         uuid primary key default gen_random_uuid(),
  token      text not null unique,
  title      text not null default '',
  sender     text,
  active     boolean not null default true,
  position   int not null default 0,
  created_at timestamptz not null default now()
);

-- Which Viber channels each article was posted to, so each gets it once and a
-- channel that failed is tried again. Only the site's server uses it.
create table if not exists public.viber_posts (
  post_id    uuid not null references public.posts (id) on delete cascade,
  channel_id uuid not null references public.viber_channels (id) on delete cascade,
  sent       boolean not null default false,
  sent_at    timestamptz not null default now(),
  primary key (post_id, channel_id)
);

-- Writing helper conversations in the Studio: the request waiting to be
-- answered, what the helper remembers, and its latest answer. Only the site's
-- server (secret key) reads or writes this table; each writer reaches only
-- their own conversations through it.
create table if not exists public.helper_chats (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  status     text not null default 'done' check (status in ('working', 'done')),
  pending    jsonb,
  state      jsonb not null default '{"post_id": null, "history": []}'::jsonb,
  result     jsonb,
  updated_at timestamptz not null default now()
);

-- Readers who turned on notifications for new articles (web push). Only the
-- site's server (secret key) reads or writes this table.
create table if not exists public.push_subscriptions (
  endpoint   text primary key check (endpoint ~ '^https://'),
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
-- What each reader wants to hear about. sections / writers: the ticked ones,
-- or empty (null) for all, so new sections and writers are included.
-- follows: writers followed from their profile, heard about in any section.
alter table public.push_subscriptions add column if not exists sections uuid[];
alter table public.push_subscriptions add column if not exists writers uuid[];
alter table public.push_subscriptions add column if not exists follows uuid[] not null default '{}';

-- The site's own notification key pair, made by the site's server the first
-- time it is needed. Only the server (secret key) can read it; browsers get
-- the public half from /api/push.
create table if not exists public.push_keys (
  id          int primary key default 1 check (id = 1),
  public_key  text not null,
  private_key text not null,
  created_at  timestamptz not null default now()
);

-- Reader comments. New comments wait for approval.
create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts (id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 60),
  body        text not null check (char_length(body) between 2 and 2000),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  created_at  timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, status);

-- Views per article per day, for the owner's statistics.
create table if not exists public.post_views_daily (
  post_id uuid not null references public.posts (id) on delete cascade,
  day     date not null default current_date,
  views   int not null default 0,
  primary key (post_id, day)
);

-- Public author cards: the name, plus only the details each person switched on.
-- Email, role and hidden details never reach visitors.
-- is_owner lets the site show the owner's photo at the top of every page.
drop view if exists public.authors;
-- The public name is never any part of an email address: a name that is the
-- start of the person's email, or holds an @, is shown as empty, and the site
-- then shows the site name (owner) or "Writer".
create view public.authors as
  select id,
         case when display_name like '%@%'
                or lower(trim(display_name)) = lower(split_part(email, '@', 1))
              then '' else display_name end                  as display_name,
         case when vis_bio      <> 'private' then bio      else '' end as bio,
         case when vis_photo    <> 'private' and avatar_alt <> '' then avatar_url end as avatar_url,
         case when vis_photo    <> 'private' and avatar_alt <> '' then avatar_alt else '' end as avatar_alt,
         case when vis_title    <> 'private' then title    else '' end as title,
         case when vis_location <> 'private' then location else '' end as location,
         case when vis_website  <> 'private' then website  else '' end as website,
         -- Where each detail may show: the site leaves 'profile' details off articles.
         vis_photo, vis_bio, vis_title, vis_location, vis_website,
         role = 'owner'                                      as is_owner
    from public.profiles;

-- ---------------------------------------------------------------------
-- 2. Helper functions used by the security rules
-- ---------------------------------------------------------------------

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner', 'editor') from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.can_publish() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner', 'editor') or can_publish
                   from public.profiles where id = auth.uid()), false)
$$;

-- New account => new profile. The very first account becomes the owner;
-- everyone after that starts as a writer (the owner changes roles in Studio).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    case when exists (select 1 from public.profiles where role = 'owner') then 'writer' else 'owner' end
  );
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep updated_at fresh.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists posts_touch on public.posts;
create trigger posts_touch before update on public.posts
  for each row execute function public.touch_updated_at();
drop trigger if exists pages_touch on public.pages;
create trigger pages_touch before update on public.pages
  for each row execute function public.touch_updated_at();
drop trigger if exists settings_touch on public.site_settings;
create trigger settings_touch before update on public.site_settings
  for each row execute function public.touch_updated_at();

-- Views and likes can only change through the counter functions below,
-- never by editing a post directly. The Telegram mark is set only by the
-- site's server (secret key), so no one can block or repeat a channel post
-- or a reader notification.
create or replace function public.protect_counters() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('app.counter', true), '') <> 'on' then
    new.views := old.views;
    new.likes := old.likes;
  end if;
  if coalesce(auth.role(), '') <> 'service_role' then
    new.telegram_sent_at := old.telegram_sent_at;
    new.telegram_message_id := old.telegram_message_id;
    new.telegram_photo := old.telegram_photo;
    new.telegram_hash := old.telegram_hash;
    new.push_sent_at := old.push_sent_at;
    new.viber_sent_at := old.viber_sent_at;
  end if;
  return new;
end;
$$;
drop trigger if exists posts_protect_counters on public.posts;
create trigger posts_protect_counters before update on public.posts
  for each row execute function public.protect_counters();

-- Count one view of a published article (called by the site).
create or replace function public.track_view(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.counter', 'on', true);
  update public.posts set views = views + 1
   where id = p_id and status = 'published' and published_at <= now();
  if found then
    insert into public.post_views_daily (post_id, day, views) values (p_id, current_date, 1)
    on conflict (post_id, day) do update set views = public.post_views_daily.views + 1;
  end if;
end;
$$;

-- The most read live articles of the last 7 days, for the home page. Gives
-- only article ids and totals, never who read them.
create or replace function public.top_week(p_limit int default 5) returns table (post_id uuid, views bigint)
language sql stable security definer set search_path = public as $$
  select d.post_id, sum(d.views)::bigint as views
    from public.post_views_daily d
    join public.posts p on p.id = d.post_id and p.status = 'published' and p.published_at <= now()
   where d.day >= current_date - 6
   group by d.post_id
   order by 2 desc
   limit least(greatest(p_limit, 1), 20)
$$;

-- Like (+1) or unlike (-1) a published article. Returns the new count.
create or replace function public.react_post(p_id uuid, p_delta int) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_delta not in (-1, 1) then
    raise exception 'delta must be 1 or -1';
  end if;
  perform set_config('app.counter', 'on', true);
  update public.posts set likes = greatest(likes + p_delta, 0)
   where id = p_id and status = 'published' and published_at <= now()
   returning likes into n;
  return coalesce(n, 0);
end;
$$;

-- Telegram writing bot. A signed-in writer asks for a one-time code (valid
-- 15 minutes) and sends it to the bot to link a Telegram account, or unlinks
-- one of their linked accounts.
create or replace function public.telegram_new_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text := upper(substr(md5(gen_random_uuid()::text), 1, 6));
begin
  update public.profiles set telegram_code = c, telegram_code_expires = now() + interval '15 minutes'
   where id = auth.uid();
  if not found then raise exception 'not signed in'; end if;
  return c;
end;
$$;
drop function if exists public.telegram_unlink();
create or replace function public.telegram_unlink(p_account bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.telegram_accounts where telegram_user_id = p_account and profile_id = auth.uid();
  if not found then raise exception 'not your account'; end if;
  delete from public.telegram_sessions where telegram_user_id = p_account;
end;
$$;
-- Adds one part to an article being sent, in a single step, so parts that
-- arrive together are never lost. Only the server may call it.
create or replace function public.telegram_add_part(p_user bigint, p_part jsonb) returns int
language sql security definer set search_path = public as $$
  update public.telegram_sessions set parts = parts || jsonb_build_array(p_part),
         expires_at = now() + interval '1 hour'
   where telegram_user_id = p_user and expires_at > now()
  returning jsonb_array_length(parts)
$$;
revoke execute on function public.telegram_new_code() from public, anon;
revoke execute on function public.telegram_unlink(bigint) from public, anon;
revoke execute on function public.telegram_add_part(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.telegram_new_code() to authenticated;
grant execute on function public.telegram_unlink(bigint) to authenticated;
grant execute on function public.telegram_add_part(bigint, jsonb) to service_role;

grant execute on function public.track_view(uuid) to anon, authenticated;
grant execute on function public.top_week(int) to anon, authenticated;
grant execute on function public.react_post(uuid, int) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Security rules (row level security)
-- ---------------------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.site_settings    enable row level security;
alter table public.sections         enable row level security;
alter table public.pages            enable row level security;
alter table public.posts            enable row level security;
alter table public.comments         enable row level security;
alter table public.post_views_daily enable row level security;
alter table public.telegram_sessions enable row level security;
alter table public.telegram_accounts enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_keys enable row level security;
alter table public.voices enable row level security;
alter table public.telegram_channels enable row level security;
alter table public.channel_posts enable row level security;
alter table public.viber_channels enable row level security;
alter table public.viber_posts enable row level security;
alter table public.helper_chats enable row level security;
revoke all on public.push_keys from anon, authenticated;
revoke all on public.telegram_channels from anon, authenticated;
revoke all on public.channel_posts from anon, authenticated;
revoke all on public.viber_channels from anon, authenticated;
revoke all on public.viber_posts from anon, authenticated;
revoke all on public.helper_chats from anon, authenticated;
-- Linked Telegram accounts: each writer may see their own (to tell them apart
-- and unlink one). Linking and refreshing happen only on the site's server.
revoke insert, update, delete on public.telegram_accounts from anon, authenticated;
grant select on public.telegram_accounts to authenticated;
drop policy if exists telegram_accounts_own on public.telegram_accounts;
create policy telegram_accounts_own on public.telegram_accounts for select
  using (profile_id = auth.uid());

-- Profiles: you see yourself; the owner sees everyone. You may change only
-- your own details, photo and "show publicly" switches. Roles, and the owner's
-- changes to other people's details, go through the owner-only function
-- (netlify/functions/users.mjs), which uses the secret key.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select
  using (id = auth.uid() or public.my_role() = 'owner');
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (display_name, bio, avatar_url, avatar_alt, title, location, website,
               vis_photo, vis_bio, vis_title, vis_location, vis_website) on public.profiles to authenticated;
grant select on public.authors to anon, authenticated;

-- Site settings (including the site logo): everyone reads; only the owner changes.
drop policy if exists settings_read on public.site_settings;
create policy settings_read on public.site_settings for select using (true);
drop policy if exists settings_write on public.site_settings;
create policy settings_write on public.site_settings for update
  using (public.my_role() = 'owner') with check (public.my_role() = 'owner');

-- Sections: everyone reads; only the owner adds, changes or removes.
drop policy if exists sections_read on public.sections;
create policy sections_read on public.sections for select using (true);
drop policy if exists sections_write on public.sections;
create policy sections_write on public.sections for all
  using (public.my_role() = 'owner') with check (public.my_role() = 'owner');

-- Pages: everyone reads published pages; only the owner manages them.
drop policy if exists pages_read on public.pages;
create policy pages_read on public.pages for select
  using (published or public.my_role() = 'owner');
drop policy if exists pages_write on public.pages;
create policy pages_write on public.pages for all
  using (public.my_role() = 'owner') with check (public.my_role() = 'owner');

-- Posts:
--  * everyone reads published posts whose time has come;
--  * writers see and edit their own posts; owner and editors see and edit all;
--  * only people allowed to publish can set status to 'published'.
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select
  using ((status = 'published' and published_at <= now())
         or author_id = auth.uid() or public.is_staff());
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert
  with check (author_id = auth.uid() and public.my_role() is not null
              and (status <> 'published' or public.can_publish()));
drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts for update
  using (author_id = auth.uid() or public.is_staff())
  with check ((author_id = auth.uid() or public.is_staff())
              and (status <> 'published' or public.can_publish()));
drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete
  using ((author_id = auth.uid() and status <> 'published') or public.is_staff());

-- Comments: anyone may send one (it waits as 'pending'); everyone reads
-- approved ones; owner and editors moderate.
drop policy if exists comments_read on public.comments;
create policy comments_read on public.comments for select
  using (status = 'approved' or public.is_staff());
drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments for insert
  with check (status = 'pending'
              and exists (select 1 from public.posts p
                           where p.id = post_id and p.status = 'published' and p.published_at <= now()));
drop policy if exists comments_moderate on public.comments;
create policy comments_moderate on public.comments for update
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments for delete
  using (public.is_staff());

-- Daily views: owner and editors read (written only by track_view).
drop policy if exists views_read on public.post_views_daily;
create policy views_read on public.post_views_daily for select
  using (public.is_staff());

-- ---------------------------------------------------------------------
-- 4. Image storage: a public "media" bucket
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists media_upload on storage.objects;
create policy media_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.my_role() is not null);
drop policy if exists media_change on storage.objects;
create policy media_change on storage.objects for update to authenticated
  using (bucket_id = 'media' and (owner = auth.uid() or public.is_staff()));
drop policy if exists media_remove on storage.objects;
create policy media_remove on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (owner = auth.uid() or public.is_staff()));

-- Voices: each writer reads, adds, changes and removes only their own.
drop policy if exists voices_own on public.voices;
create policy voices_own on public.voices for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
grant select, insert, update, delete on public.voices to authenticated;

-- The recordings: private, each writer in their own folder (their user id).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voices', 'voices', false, 10485760, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do nothing;
drop policy if exists voices_files on storage.objects;
create policy voices_files on storage.objects for all to authenticated
  using (bucket_id = 'voices' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'voices' and (storage.foldername(name))[1] = auth.uid()::text);

-- The finished MP3s: public, written only by the workflow (secret key).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audio', 'audio', true, 52428800, array['audio/mpeg'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 5. Starter sections (only added if there are none yet)
-- ---------------------------------------------------------------------

insert into public.sections (slug, name_en, name_dv, description_en, description_dv, color, position)
select * from (values
  ('breaking-news',     'Breaking news',     'އަވަސް ޚަބަރު',       'What is happening right now.',              'މިވަގުތު ހިނގަމުންދާ ކަންކަން.',            '#d8342c', 0),
  ('environment',       'Environment',       'ތިމާވެށި',            'Our islands, our ocean and our planet.',    'އަހަރެމެންގެ ރަށްތަކާއި، ކަނޑާއި، ދުނިޔެ.',  '#2c8a57', 1),
  ('religion',          'Religion',          'ދީން',                'Faith, reflection and understanding.',     'އީމާންތެރިކަމާއި، ފިކުރާއި، ދެނެގަތުން.', '#3b46a8', 2),
  ('ethics',            'Ethics',            'އަޚްލާޤު',             'Values and how we treat each other.',       'އަގުތަކާއި، އެކަކު އަނެކަކާ މުޢާމަލާތްކުރާ ގޮތް.', '#8b3a78', 3),
  ('general-knowledge', 'General knowledge', 'ޢާންމު މަޢުލޫމާތު',     'Useful things worth knowing.',              'ދެނެގަތުމަށް ބޭނުންތެރި ކަންކަން.',          '#1a6fa8', 4),
  ('advice',            'Advice',            'ނަޞޭޙަތް',             'Practical guidance for everyday life.',     'ކޮންމެ ދުވަހަކު ބޭނުންވާ ލަފާ.',         '#c46a12', 5)
) as s(slug, name_en, name_dv, description_en, description_dv, color, position)
where not exists (select 1 from public.sections);
