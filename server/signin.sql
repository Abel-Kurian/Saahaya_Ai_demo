-- Signing in. The server may call these functions but can never read a password hash or a session itself.
-- A "key" is what the server works out from a typed password and the salt. Passwords never reach PostgreSQL.

/* Five free tries, then a wait that doubles each time, up to 15 minutes. Forgotten after a day without mistakes. */
create function count_failure(who text) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int; secs int;
begin
  delete from failed_tries where last_try < now() - interval '1 day';
  insert into failed_tries values (who, 1, now(), now())
    on conflict (name) do update set tries = failed_tries.tries + 1, last_try = now() returning tries into n;
  secs := case when n < 5 then 0 else least(900, 30 * 2 ^ least(n - 5, 10))::int end;
  update failed_tries set locked_until = now() + make_interval(secs => secs) where name = who;
  return secs;
end $$;

create function seconds_locked(who text) returns int language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce(max(greatest(0, ceil(extract(epoch from locked_until - now()))))::int, 0) from failed_tries where name = who $$;

/* What is needed to work out the key. For a name that does not exist the salt is empty, and the server does the same work anyway. */
create function sign_in_start(who text, out salt text, out iterations int, out wait int) language sql stable security definer set search_path = public, pg_temp as
$$ select c.salt, c.iterations, seconds_locked(who) from (select 1) one left join accounts a on a.username = who left join credentials c on c.account_id = a.id $$;

create function open_session(account text, token text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from sessions where expires_at < now();
  insert into sessions (token_hash, account_id, expires_at) values (token, account, now() + interval '7 days');
  insert into audit_log (account_id, panchayat_id, action, table_name, row_id) select id, panchayat_id, 'SIGN_IN', 'accounts', id from accounts where id = account;
end $$;

create function sign_in(who text, key text, token text, out result text, out wait int) language plpgsql security definer set search_path = public, pg_temp as $$
declare a accounts;
begin
  -- One at a time per name, so many guesses sent together are still counted one by one.
  perform pg_advisory_xact_lock(hashtext(who));
  wait := seconds_locked(who);
  if wait > 0 then result := 'locked'; return; end if;
  select x.* into a from accounts x join credentials c on c.account_id = x.id where x.username = who and c.hash = key;
  if a.id is null then
    wait := count_failure(who);
    result := case when wait > 0 then 'locked' else 'wrong' end;
    return;
  end if;
  -- Said only to someone who knows the password.
  if a.disabled then result := 'disabled'; return; end if;
  delete from failed_tries where name = who;
  perform open_session(a.id, token);
  result := 'ok';
end $$;

/* A citizen makes their own account by giving their family's card code and phone number. */
create function sign_up(family text, family_phone text, full_name text, new_username text, new_salt text, new_iterations int, new_hash text, token text, out result text, out wait int)
language plpgsql security definer set search_path = public, pg_temp as $$
declare h households; new_id text := 'acc_' || gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtext('+' || family));
  wait := seconds_locked('+' || family);
  if wait > 0 then result := 'locked'; return; end if;
  select * into h from households where id = family and phone = family_phone;
  if h.id is null then
    wait := count_failure('+' || family);
    result := case when wait > 0 then 'locked' else 'no_match' end;
    return;
  end if;
  -- A family whose sign-in was switched off cannot get back in by making another.
  if exists (select 1 from accounts where household_id = h.id and disabled) then result := 'disabled'; return; end if;
  if exists (select 1 from accounts where username = new_username) then result := 'username_taken'; return; end if;
  delete from failed_tries where name = '+' || family;
  insert into accounts (id, panchayat_id, username, name, role, household_id, must_change) values (new_id, h.panchayat_id, new_username, full_name, 'CITIZEN', h.id, false);
  insert into credentials values (new_id, 'pbkdf2-sha256', new_iterations, new_salt, new_hash);
  perform open_session(new_id, token);
  result := 'ok';
end $$;

/* The signed-in person. Each use keeps them signed in for 7 more days, up to 30 days in all. */
create function who_am_i(out id text, out username text, out name text, out role text, out job_title text, out ward text, out household_id text, out panchayat text, out must_change boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update sessions s set expires_at = least(now() + interval '7 days', s.created_at + interval '30 days')
    where s.token_hash = current_setting('app.session', true) and s.expires_at > now() and s.expires_at < now() + interval '6 days';
  select a.id, a.username, a.name, a.role, a.job_title, w.name, a.household_id, p.name, a.must_change
    into id, username, name, role, job_title, ward, household_id, panchayat, must_change
    from accounts a join panchayats p on p.id = a.panchayat_id left join wards w on w.id = a.ward_id where a.id = session_account();
end $$;

create function sign_out() returns void language sql security definer set search_path = public, pg_temp as
$$ delete from sessions where token_hash = current_setting('app.session', true) $$;

/* Changing a password signs the person out everywhere else. */
create function change_password(old_key text, new_salt text, new_iterations int, new_hash text, out result text, out wait int) language plpgsql security definer set search_path = public, pg_temp as $$
declare me text := session_account(); who text;
begin
  select username into who from accounts where id = me;
  if who is null then result := 'wrong'; return; end if;
  perform pg_advisory_xact_lock(hashtext(who));
  wait := seconds_locked(who);
  if wait > 0 then result := 'locked'; return; end if;
  update credentials set salt = new_salt, iterations = new_iterations, hash = new_hash where account_id = me and hash = old_key;
  if not found then
    wait := count_failure(who);
    result := case when wait > 0 then 'locked' else 'wrong' end;
    return;
  end if;
  update accounts set must_change = false where id = me and must_change;
  delete from sessions where account_id = me and token_hash <> current_setting('app.session', true);
  insert into audit_log (account_id, panchayat_id, action, table_name, row_id) select id, panchayat_id, 'PASSWORD', 'accounts', id from accounts where id = me;
  result := 'ok';
end $$;

/* An admin for staff, or a field officer for families in their ward. Signs the person out everywhere. */
create function give_temporary_password(target text, new_salt text, new_iterations int, new_hash text) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from accounts a where a.id = target and a.id <> my_account() and (
      (my_role() = 'ADMIN' and a.role <> 'CITIZEN' and a.panchayat_id = my_panchayat()) or (my_role() = 'ASHA' and a.role = 'CITIZEN' and can_edit(a.household_id)))) then
    return false;
  end if;
  insert into credentials values (target, 'pbkdf2-sha256', new_iterations, new_salt, new_hash)
    on conflict (account_id) do update set salt = excluded.salt, iterations = excluded.iterations, hash = excluded.hash;
  update accounts set must_change = true where id = target;
  delete from sessions where account_id = target;
  delete from failed_tries where name = (select username from accounts where id = target);
  insert into audit_log (account_id, panchayat_id, action, table_name, row_id) select my_account(), panchayat_id, 'PASSWORD', 'accounts', id from accounts where id = target;
  return true;
end $$;

revoke execute on all functions in schema public from public;
grant execute on function sign_in_start(text), sign_in(text, text, text), sign_up(text, text, text, text, text, int, text, text), who_am_i(), sign_out(),
  change_password(text, text, int, text), give_temporary_password(text, text, int, text) to sahaaya_server;
