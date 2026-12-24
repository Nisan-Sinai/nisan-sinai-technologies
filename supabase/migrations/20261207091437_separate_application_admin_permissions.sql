-- Already live. The shared Supabase project got these definitions under this
-- version number, when each application there received its own admin check.
-- They are recorded here so that a database built from this folder matches it.
create or replace function public.business_site_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.admin_users
    where email = lower(
      coalesce(
        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email'),
        ''
      )
    )
      and is_active
  );
$$;

revoke all on function public.business_site_is_admin() from public, anon;
grant execute on function public.business_site_is_admin() to authenticated;

drop policy if exists admin_can_read_contact_leads on public.contact_leads;
create policy admin_can_read_contact_leads
on public.contact_leads
for select
to authenticated
using (public.business_site_is_admin());

create or replace function public.set_contact_lead_status(
  lead_id uuid,
  expected_status text,
  next_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.business_site_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if not coalesce(
    (expected_status = 'new' and next_status = 'contacted')
    or (expected_status = 'contacted' and next_status = 'new'),
    false
  ) then
    raise exception 'Invalid lead status transition' using errcode = '22023';
  end if;

  update public.contact_leads
  set status = next_status
  where id = lead_id and status = expected_status;

  return found;
end;
$$;

-- The admin page still asks is_admin() whether to open.
create or replace function public.is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select public.business_site_is_admin();
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
