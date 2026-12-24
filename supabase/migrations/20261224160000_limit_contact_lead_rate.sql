-- The publishable key is public by design, so the form's own checks can be
-- skipped by writing to the Data API directly. This cap applies to every route
-- into the table. PostgREST answers SQLSTATE PT429 with HTTP 429.
create or replace function public.limit_contact_lead_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Serialise inserts so that parallel requests cannot slip past the count.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('public.contact_leads.rate')
  );

  if (
    select count(*)
    from public.contact_leads
    where created_at > now() - interval '1 hour'
  ) >= 30 then
    raise sqlstate 'PT429' using message = 'Too many contact requests';
  end if;

  return new;
end;
$$;

revoke all on function public.limit_contact_lead_rate()
  from public, anon, authenticated;

drop trigger if exists limit_contact_lead_rate on public.contact_leads;
create trigger limit_contact_lead_rate
  before insert on public.contact_leads
  for each row execute function public.limit_contact_lead_rate();
