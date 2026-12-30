-- Who may see and change what. PostgreSQL enforces this on every query, even if the server's own code has a bug.
-- For each request the server passes on the fingerprint of the sign-in token:  select set_config('app.session', '<fingerprint>', true)
-- Who that is, and their role, ward and family, are looked up here. They are never taken from the request.

-- ---------- Who is asking ----------
create function session_account() returns text language sql stable security definer set search_path = public, pg_temp as
$$ select a.id from sessions s join accounts a on a.id = s.account_id
   where s.token_hash = current_setting('app.session', true) and s.expires_at > now() and not a.disabled $$;
/* Someone who still has a temporary password can do nothing until they choose their own. */
create function my_account() returns text language sql stable security definer set search_path = public, pg_temp as
$$ select id from accounts where id = session_account() and not must_change $$;
create function my_role() returns text language sql stable security definer set search_path = public, pg_temp as
$$ select role from accounts where id = my_account() $$;
create function my_panchayat() returns text language sql stable security definer set search_path = public, pg_temp as
$$ select panchayat_id from accounts where id = my_account() $$;
create function my_ward() returns text language sql stable security definer set search_path = public, pg_temp as
$$ select ward_id from accounts where id = my_account() $$;
create function my_household() returns text language sql stable security definer set search_path = public, pg_temp as
$$ select household_id from accounts where id = my_account() $$;

-- ---------- Which families ----------
/* A field officer changes families in their own ward. */
create function can_edit(family text) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select my_role() = 'ASHA' and exists (select 1 from households where id = family and ward_id = my_ward()) $$;
/* A citizen also reads their own family. */
create function can_see(family text) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce(can_edit(family) or (my_role() = 'CITIZEN' and family = my_household()), false) $$;
/* A Health Inspector records care anywhere in their panchayat. */
create function can_care(person text) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select exists (select 1 from members m join households h on h.id = m.household_id
   where m.id = person and (can_edit(h.id) or (my_role() = 'HI' and h.panchayat_id = my_panchayat()))) $$;
create function family_of(person text) returns text language sql stable security definer set search_path = public, pg_temp as
$$ select household_id from members where id = person $$;

-- ---------- Rules on each table ----------
alter table panchayats enable row level security;
alter table wards enable row level security;
alter table households enable row level security;
alter table members enable row level security;
alter table member_documents enable row level security;
alter table vaccine_doses enable row level security;
alter table pregnancy_visits enable row level security;
alter table follow_ups enable row level security;
alter table readings enable row level security;
alter table schemes enable row level security;
alter table scheme_rules enable row level security;
alter table applications enable row level security;
alter table application_steps enable row level security;
alter table grievances enable row level security;
alter table accounts enable row level security;
alter table credentials enable row level security;
alter table audit_log enable row level security;
alter table sessions enable row level security;
alter table failed_tries enable row level security;

create policy own on panchayats for select using (id = (select my_panchayat()));
create policy own on wards for select using (panchayat_id = (select my_panchayat()));

create policy see on households for select using (
  ((select my_role()) = 'ASHA' and ward_id = (select my_ward())) or ((select my_role()) = 'CITIZEN' and id = (select my_household())));
create policy add on households for insert with check ((select my_role()) = 'ASHA' and ward_id = (select my_ward()));
create policy change on households for update using ((select my_role()) = 'ASHA' and ward_id = (select my_ward()));

create policy see on members for select using (can_see(household_id));
create policy add on members for insert with check (can_edit(household_id));
create policy change on members for update using (can_edit(household_id));

create policy see on member_documents for select using (can_see(family_of(member_id)));
create policy edit on member_documents for all using (can_edit(family_of(member_id)));

create policy see on vaccine_doses for select using (can_see(family_of(member_id)));
create policy edit on vaccine_doses for all using (can_care(member_id));
create policy see on pregnancy_visits for select using (can_see(family_of(member_id)));
create policy edit on pregnancy_visits for all using (can_care(member_id));
create policy see on follow_ups for select using (can_see(family_of(member_id)));
create policy edit on follow_ups for all using (can_care(member_id));
create policy see on readings for select using (can_see(family_of(member_id)));
create policy edit on readings for all using (can_care(member_id));

create policy see on schemes for select using (panchayat_id = (select my_panchayat()));
create policy edit on schemes for all using ((select my_role()) = 'ADMIN' and panchayat_id = (select my_panchayat()));
create policy see on scheme_rules for select using (panchayat_id = (select my_panchayat()));
create policy edit on scheme_rules for all using ((select my_role()) = 'ADMIN' and panchayat_id = (select my_panchayat()));

create policy see on applications for select using (can_see(household_id));
create policy add on applications for insert with check (can_edit(household_id));
create policy change on applications for update using (can_edit(household_id));
create policy see on application_steps for select using (exists (select 1 from applications a where a.id = application_id));
-- A stage undone and reached again gets its new date.
create policy fix on application_steps for update using (exists (select 1 from applications a where a.id = application_id and can_edit(a.household_id)));
create policy add on application_steps for insert with check (exists (select 1 from applications a where a.id = application_id and can_edit(a.household_id)));

create policy see on grievances for select using (
  can_see(household_id) or ((select my_role()) = 'ADMIN' and exists (select 1 from wards w where w.id = ward_id and w.panchayat_id = (select my_panchayat()))));
create policy add on grievances for insert with check (can_see(household_id) and status = 'Open');
create policy change on grievances for update using (
  (select my_role()) = 'ADMIN' and exists (select 1 from wards w where w.id = ward_id and w.panchayat_id = (select my_panchayat())));

-- An admin looks after staff accounts. A field officer looks after accounts for families in their ward.
create policy self on accounts for select using (id = (select my_account()));
create policy staff on accounts for all using ((select my_role()) = 'ADMIN' and role <> 'CITIZEN' and panchayat_id = (select my_panchayat()));
create policy families on accounts for all using ((select my_role()) = 'ASHA' and role = 'CITIZEN' and can_edit(household_id));

-- Nobody switches off their own account, so there is always an admin left.
create policy not_self on accounts as restrictive for update using (id <> (select my_account()));

create policy own on audit_log for select using ((select my_role()) = 'ADMIN' and panchayat_id = (select my_panchayat()));

-- ---------- What the inspector and admin get instead of family records ----------
/* The Health Inspector needs to reach people whose care is late, but not their caste, income or disability. */
create view care_people with (security_barrier) as
  select m.id, m.household_id, m.name, m.dob, m.gender, m.is_pregnant, m.due_date, m.chronic_conditions, m.is_bedridden, m.carer_name,
         h.head_name, h.phone, w.name as ward
  from members m join households h on h.id = m.household_id join wards w on w.id = h.ward_id
  where my_role() = 'HI' and h.panchayat_id = my_panchayat();

/* Counts only, no names. */
create view ward_totals with (security_barrier) as
  select w.name as ward,
         (select count(*) from households h where h.ward_id = w.id) as families,
         (select count(*) from members m join households h on h.id = m.household_id where h.ward_id = w.id) as people,
         (select count(*) from applications a join households h on h.id = a.household_id where h.ward_id = w.id and a.status <> 'paid') as open_applications,
         (select count(*) from grievances g where g.ward_id = w.id and g.status <> 'Resolved') as open_grievances
  from wards w where my_role() in ('ADMIN', 'HI') and w.panchayat_id = my_panchayat();

-- ---------- Kept by the database itself ----------
/* A higher version each time, so syncing can tell when two people changed the same record. */
create function bump() returns trigger language plpgsql as
$$ begin new.version := old.version + 1; new.updated_at := now(); return new; end $$;
create trigger bump before update on households for each row execute function bump();
create trigger bump before update on members for each row execute function bump();
create trigger bump before update on follow_ups for each row execute function bump();
create trigger bump before update on applications for each row execute function bump();
create trigger bump before update on grievances for each row execute function bump();

create function write_audit() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  was jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  now_is jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(now_is, was);
  family text := coalesce(r->>'household_id', family_of(r->>'member_id'), (select household_id from applications where id = r->>'application_id'));
begin
  insert into audit_log (account_id, panchayat_id, action, table_name, row_id, columns) values (
    session_account(),
    coalesce(r->>'panchayat_id', (select panchayat_id from households where id = family)),
    tg_op, tg_table_name,
    concat_ws('/', coalesce(r->>'id', r->>'member_id', r->>'application_id', r->>'scheme_id'), r->>'type', r->>'dose_id', r->>'visit_no',
      case tg_table_name when 'scheme_rules' then r->>'version' when 'application_steps' then r->>'status' end),
    case when tg_op = 'UPDATE' then array(select key from jsonb_each(now_is) where value is distinct from was->key and key not in ('version', 'updated_at')) end);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['households', 'members', 'member_documents', 'vaccine_doses', 'pregnancy_visits', 'follow_ups', 'readings', 'schemes', 'scheme_rules',
    'applications', 'application_steps', 'grievances', 'accounts'] loop
    execute format('create trigger audit after insert or update or delete on %I for each row execute function write_audit()', t);
  end loop;
end $$;

-- ---------- What the server's login may attempt at all ----------
-- No deleting of families, people, applications, complaints, accounts or rules, and no access to passwords.
revoke execute on all functions in schema public from public;
grant usage on schema public to sahaaya_server;
grant execute on function session_account(), my_account(), my_role(), my_panchayat(), my_ward(), my_household(), can_edit(text), can_see(text), can_care(text), family_of(text) to sahaaya_server;
grant select on all tables in schema public to sahaaya_server;
revoke all on credentials, sessions, failed_tries from sahaaya_server;
grant insert, update on households, members, applications, schemes to sahaaya_server;
grant insert, update, delete on member_documents, vaccine_doses, pregnancy_visits, follow_ups to sahaaya_server;
grant insert on readings, application_steps, scheme_rules, grievances, accounts to sahaaya_server;
grant update (reached_on) on application_steps to sahaaya_server;
grant update (effective_to) on scheme_rules to sahaaya_server;
grant update (status, assigned_to, closed_on, resolution) on grievances to sahaaya_server;
grant update (name, job_title, ward_id, disabled) on accounts to sahaaya_server;
