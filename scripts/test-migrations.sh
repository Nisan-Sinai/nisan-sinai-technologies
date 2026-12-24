#!/usr/bin/env bash
# Applies Supabase migrations to a throwaway database and asserts the contact
# form's security model: anyone may submit a valid lead. Only admins may
# read leads or mark them through the dedicated status function.
set -euo pipefail

: "${DATABASE_URL:?set DATABASE_URL to a throwaway Postgres database}"

psql_q() {
  psql -v ON_ERROR_STOP=1 --quiet --no-psqlrc --tuples-only --no-align \
    "${DATABASE_URL}" "$@"
}

expect_reject() {
  local label="$1" sql="$2"
  if psql -v ON_ERROR_STOP=1 --quiet --no-psqlrc "${DATABASE_URL}" \
      -c "${sql}" >/dev/null 2>&1; then
    echo "FAIL: ${label} was allowed but must be rejected" >&2
    exit 1
  fi
  echo "  ok: ${label} is rejected"
}

expect_value() {
  local label="$1" expected="$2" sql="$3" actual
  actual="$(psql_q -c "${sql}" | tail -n 1 | tr -d '[:space:]')"
  if [[ "${actual}" != "${expected}" ]]; then
    echo "FAIL: ${label}: expected ${expected}, got ${actual}" >&2
    exit 1
  fi
  echo "  ok: ${label} = ${expected}"
}

echo "==> Creating the Supabase roles the migrations grant to"
psql_q -c "do \$\$ begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end \$\$;"

echo "==> Standing in for pg_cron, which a plain Postgres does not have"
psql_q -c "create schema if not exists cron;
  create table if not exists cron.job (jobname text primary key, schedule text, command text);
  create or replace function cron.schedule(job_name text, schedule text, command text)
  returns bigint language sql as \$\$
    insert into cron.job values (job_name, schedule, command)
    on conflict (jobname) do update
      set schedule = excluded.schedule, command = excluded.command;
    select 1::bigint;
  \$\$;"

echo "==> Applying migrations"
shopt -s nullglob
migrations=(supabase/migrations/*.sql)
if [[ ${#migrations[@]} -eq 0 ]]; then
  echo "FAIL: no migrations found under supabase/migrations" >&2
  exit 1
fi
for migration in "${migrations[@]}"; do
  echo "  applying $(basename "${migration}")"
  psql_q -f "${migration}"
done

echo "==> Asserting the schema and its guarantees"
psql_q -c "do \$\$
begin
  assert (select relrowsecurity from pg_class where oid = 'public.contact_leads'::regclass),
    'row level security must stay enabled on contact_leads';
  assert exists (
    select from pg_policies
    where schemaname = 'public' and tablename = 'contact_leads' and cmd = 'INSERT'
  ), 'the public insert policy must exist';
  assert exists (
    select from pg_policies
    where schemaname = 'public' and tablename = 'contact_leads'
      and cmd = 'SELECT' and policyname = 'admin_can_read_contact_leads'
  ), 'the admin select policy must exist';
  assert exists (
    select from information_schema.role_table_grants
    where table_name = 'contact_leads'
      and grantee = 'authenticated' and privilege_type = 'SELECT'
  ), 'authenticated needs select so RLS can admit the admin';
  assert not exists (
    select from information_schema.role_table_grants
    where table_name = 'contact_leads'
      and grantee = 'anon'
      and privilege_type in ('SELECT', 'UPDATE', 'DELETE')
  ), 'anon must never hold select, update or delete on contact_leads';
  assert not exists (
    select from information_schema.role_table_grants
    where table_name = 'contact_leads'
      and grantee = 'authenticated'
      and privilege_type in ('UPDATE', 'DELETE')
  ), 'authenticated must never update or delete contact_leads';
end \$\$;"
echo "  ok: RLS, public insert and admin-only read contract present"

echo "==> Exercising the public role"
psql_q -c "set role anon;
  insert into public.contact_leads (name, phone, message)
  values ('בדיקת מיגרציה', '0500000000', 'הודעת בדיקה עבור צינור ה-CI.');"
echo "  ok: a valid lead is accepted"

expect_reject "anonymous reading leads back" \
  "set role anon; select * from public.contact_leads;"

expect_value "non-admin authenticated visible leads" "0" \
  "set role authenticated;
   set request.jwt.claims = '{\"email\":\"someone@example.com\"}';
   select count(*) from public.contact_leads;"

expect_value "admin authenticated visible leads" "1" \
  "set role authenticated;
   set request.jwt.claims = '{\"email\":\"nisan.sinai5@gmail.com\"}';
   select count(*) from public.contact_leads;"

# The admin allow-list is the whole access-control story: anyone who could add
# a row to it, or who kept access after being switched off, would be reading
# every lead in the database.
expect_reject "an authenticated user reading the admin allow-list" \
  "set role authenticated;
   set request.jwt.claims = '{\"email\":\"someone@example.com\"}';
   select * from public.admin_users;"

expect_reject "an authenticated user adding themselves as an admin" \
  "set role authenticated;
   set request.jwt.claims = '{\"email\":\"someone@example.com\"}';
   insert into public.admin_users (email) values ('someone@example.com');"

expect_reject "an anonymous visitor adding an admin" \
  "set role anon; insert into public.admin_users (email) values ('anon@example.com');"

psql_q -c "insert into public.admin_users (email, is_active)
  values ('retired@example.com', false)
  on conflict (email) do update set is_active = false;"
expect_value "a deactivated admin's visible leads" "0" \
  "set role authenticated;
   set request.jwt.claims = '{\"email\":\"retired@example.com\"}';
   select count(*) from public.contact_leads;"
psql_q -c "delete from public.admin_users where email = 'retired@example.com';"

# An address that differs only by case or padding is the same person; a lookup
# that missed that would either lock the admin out or let a near-miss in.
expect_value "an admin signing in with a capitalised address" "1" \
  "set role authenticated;
   set request.jwt.claims = '{\"email\":\"Nisan.Sinai5@Gmail.com\"}';
   select count(*) from public.contact_leads;"

expect_reject "deleting leads" \
  "set role anon; delete from public.contact_leads;"
expect_reject "a lead claiming a foreign source" \
  "set role anon; insert into public.contact_leads (name, phone, message, source)
   values ('מקור זר', '0500000000', 'הודעת בדיקה עבור צינור ה-CI.', 'elsewhere');"
expect_reject "a lead that skips the queue" \
  "set role anon; insert into public.contact_leads (name, phone, message, status)
   values ('דילוג תור', '0500000000', 'הודעת בדיקה עבור צינור ה-CI.', 'closed');"
expect_reject "a message below the minimum length" \
  "set role anon; insert into public.contact_leads (name, phone, message)
   values ('קצר מדי', '0500000000', 'קצר');"

echo "==> Exercising lead status changes"
lead_id="$(psql_q -c "select id from public.contact_leads;")"
admin_claims="set role authenticated; set request.jwt.claims = '{\"email\":\"nisan.sinai5@gmail.com\"}';"
expect_reject "anonymous marking a lead" \
  "set role anon; select public.set_contact_lead_status('${lead_id}', 'new', 'contacted');"
expect_reject "non-admin marking a lead" \
  "set role authenticated; set request.jwt.claims = '{\"email\":\"someone@example.com\"}';
   select public.set_contact_lead_status('${lead_id}', 'new', 'contacted');"
expect_reject "admin updating a lead directly" \
  "${admin_claims} update public.contact_leads set status = 'contacted' where id = '${lead_id}';"
expect_reject "admin requesting an unsupported transition" \
  "${admin_claims} select public.set_contact_lead_status('${lead_id}', 'new', 'closed');"
expect_reject "admin requesting a null status" \
  "${admin_claims} select public.set_contact_lead_status('${lead_id}', 'new', null);"
expect_value "admin marking a lead" "t" \
  "${admin_claims} select public.set_contact_lead_status('${lead_id}', 'new', 'contacted');"
expect_value "stored lead status" "contacted" \
  "${admin_claims} select status from public.contact_leads where id = '${lead_id}';"
expect_value "a stale status change" "f" \
  "${admin_claims} select public.set_contact_lead_status('${lead_id}', 'new', 'contacted');"
expect_value "admin reopening a lead" "t" \
  "${admin_claims} select public.set_contact_lead_status('${lead_id}', 'contacted', 'new');"
expect_value "stored reopened status" "new" \
  "${admin_claims} select status from public.contact_leads where id = '${lead_id}';"

echo "==> Exercising the lead rate limit"
# One lead already exists from the checks above, so 29 more reach the cap of 30.
psql_q -c "set role anon;
  insert into public.contact_leads (name, phone, message)
  select 'בדיקת עומס', '0500000000', 'הודעת בדיקה עבור מגבלת הקצב.'
  from generate_series(1, 29);"
expect_value "leads stored up to the cap" "30" \
  "select count(*) from public.contact_leads;"
expect_reject "a lead beyond the hourly cap" \
  "set role anon; insert into public.contact_leads (name, phone, message)
   values ('מעל המגבלה', '0500000000', 'הודעת בדיקה עבור מגבלת הקצב.');"
psql_q -c "update public.contact_leads set created_at = now() - interval '2 hours';"
psql_q -c "set role anon; insert into public.contact_leads (name, phone, message)
  values ('אחרי ההמתנה', '0500000000', 'הודעת בדיקה עבור מגבלת הקצב.');"
echo "  ok: leads are accepted again once the hour has passed"

echo "==> Exercising the 24-month retention"
expect_value "scheduled purge" "selectpublic.purge_old_contact_leads()" \
  "select command from cron.job where jobname = 'purge-old-contact-leads';"
for role in anon authenticated; do
  expect_reject "${role} running the purge" \
    "set role ${role}; select public.purge_old_contact_leads();"
done
psql_q -c "delete from public.contact_leads;
  insert into public.contact_leads (name, phone, message, status, created_at)
  select status || ' ' || age, '0500000000', 'הודעת בדיקה עבור מחיקת פניות.', status, now() - age::interval
  from unnest(array['new', 'contacted', 'qualified', 'closed']) as status,
    unnest(array['23 months', '25 months']) as age;"
expect_value "old enquiries purged" "2" "select public.purge_old_contact_leads();"
expect_value "enquiries that became business and are kept" "2" \
  "select count(*) from public.contact_leads where created_at < now() - interval '24 months'
     and status in ('qualified', 'closed');"
expect_value "enquiries left in total" "6" "select count(*) from public.contact_leads;"

echo "==> Migration checks passed"
