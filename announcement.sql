-- 在 Supabase SQL Editor 执行一次即可
-- 个人公告：每个用户一句话（≤120 字）
alter table public.profiles add column if not exists announcement text;

alter table public.profiles drop constraint if exists profiles_announcement_len;
alter table public.profiles add constraint profiles_announcement_len
  check (announcement is null or char_length(announcement) <= 120);

grant select (announcement) on public.profiles to anon, authenticated;
grant update (announcement) on public.profiles to authenticated;

comment on column public.profiles.announcement is '个人页公告卡文案，最多 120 字';
