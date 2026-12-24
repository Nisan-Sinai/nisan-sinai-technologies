-- The privacy policy promises to keep an enquiry for at most 24 months from the
-- last contact. No column records that contact, so the age counts from arrival,
-- which can only delete sooner. 'qualified' and 'closed' mark enquiries that
-- became business, which the policy keeps for as long as the law requires, so
-- they are left alone.
create or replace function public.purge_old_contact_leads()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  purged integer;
begin
  delete from public.contact_leads
  where created_at < now() - interval '24 months'
    and status in ('new', 'contacted');

  get diagnostics purged = row_count;
  return purged;
end;
$$;

revoke all on function public.purge_old_contact_leads()
  from public, anon, authenticated;

-- Supabase has pg_cron; a plain Postgres does not, and the migration must
-- still apply there. Scheduling again under the same name replaces the job.
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null then
    raise warning 'pg_cron is missing, so purge_old_contact_leads() is not scheduled';
  else
    perform cron.schedule(
      'purge-old-contact-leads',
      '30 3 * * *',
      'select public.purge_old_contact_leads()'
    );
  end if;
end;
$$;
