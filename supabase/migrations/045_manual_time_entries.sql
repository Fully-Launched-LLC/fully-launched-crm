-- Fully Launched CRM — migration 045
-- Missed time ("forgot to clock in").
--
-- time_entries.manual / manual_reason: an entry added after the fact with
--   add_manual_time_entry() instead of the clock. Always closed, always has a
--   reason. Neither column can change after insert.
-- add_manual_time_entry(): security definer. Caller must be a team member;
--   non-Admins only for themselves and only for days in the last 14
--   (America/Chicago); Admins for anyone, any date. Past times only, end after
--   start, at most 16 hours, no overlap with any of that person's entries
--   (an open one counts up to forever), accomplished >= 5 characters, reason
--   required. Writes one time_entry_edits row (field 'manual_add': old_value
--   = start, new_value = end, reason, edited_by = who added it). An Admin's
--   own manual entry is approved on insert (approved_by = that Admin).
-- Insert trigger bypass: time_entries_before_insert still forces clock_in =
--   now(), clock_out = null, no approval and manual = false on every insert,
--   unless the transaction-local setting fl.manual_entry is 'on' AND the
--   statement is not running as anon/authenticated. Only
--   add_manual_time_entry() sets the flag, and it runs as its owner, so a
--   signed-in user's own insert is forced even if the flag were set.
-- Approval: manual entries, like management entries, count toward pay only
--   once an Admin approves them. The approval check constraint and the update
--   trigger allow approving closed manual entries.
-- time_entries_net gains counts_toward_pay and needs_approval (the one pay
--   rule: management or manual entries need approval). Phase 2 payouts must
--   sum only counts_toward_pay rows.
--
-- Rollback: supabase/rollbacks/2026-12-07_045_manual_time_entries.sql

-- Guard: the constraint we replace must still be the 014 one.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.time_entries'::regclass
       and conname = 'time_entries_check1'
       and pg_get_constraintdef(oid) like '%approved_at IS NULL%entry_type = ''management''%'
  ) then
    raise exception 'time_entries_check1 is not the expected approval check; stop';
  end if;
  if exists (select 1 from pg_proc where proname = 'add_manual_time_entry') then
    raise exception 'add_manual_time_entry already exists; stop';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Columns and constraints

alter table time_entries add column manual boolean not null default false;
alter table time_entries add column manual_reason text;

alter table time_entries add constraint time_entries_manual_check
  check (
    not manual
    or (clock_out is not null and char_length(btrim(coalesce(manual_reason, ''))) > 0)
  );

alter table time_entries drop constraint time_entries_check1;
alter table time_entries add constraint time_entries_approval_check
  check (approved_at is null or entry_type = 'management' or manual);

-- 'manual_add': old_value = start, new_value = end of the added time.
alter table time_entry_edits drop constraint time_entry_edits_field_check;
alter table time_entry_edits add constraint time_entry_edits_field_check
  check (field in ('clock_in', 'clock_out', 'manual_add'));

-- ---------------------------------------------------------------------------
-- Insert trigger: forced to now() unless add_manual_time_entry() is inserting.

create or replace function public.time_entries_before_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_setting('fl.manual_entry', true) = 'on'
     and current_user not in ('anon', 'authenticated') then
    -- add_manual_time_entry() validated everything; keep its values.
    new.manual := true;
    new.created_at := now();
    return new;
  end if;

  new.clock_in := now();
  new.clock_out := null;
  new.approved_by := null;
  new.approved_at := null;
  new.manual := false;
  new.manual_reason := null;
  new.created_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Update trigger: same as 015, plus manual / manual_reason are fixed and
-- closed manual entries can be approved.

create or replace function public.time_entries_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := public.current_team_member_id();
  admin boolean := public.is_admin();
  reason text := nullif(btrim(current_setting('fl.time_edit_reason', true)), '');
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'An entry''s owner can''t be changed';
  end if;
  if new.created_at is distinct from old.created_at then
    new.created_at := old.created_at;
  end if;
  if new.manual is distinct from old.manual
     or new.manual_reason is distinct from old.manual_reason then
    raise exception 'Whether an entry was added manually, and why, can''t be changed';
  end if;

  if not admin
     and old.clock_out is not null
     and (new.entry_type, new.project_id, new.note)
         is distinct from (old.entry_type, old.project_id, old.note) then
    raise exception 'After clocking out, only the accomplishment note can be changed';
  end if;

  if old.clock_out is null
     and new.clock_out is not null
     and new.clock_in = old.clock_in
     and old.user_id = me
     and reason is null then
    new.clock_out := now();
  elsif new.clock_in is distinct from old.clock_in
     or new.clock_out is distinct from old.clock_out then
    if not admin then
      raise exception 'Only Admins can change clock times';
    end if;
    if reason is null then
      raise exception 'A reason is required to change clock times';
    end if;
    if new.clock_in is distinct from old.clock_in then
      insert into time_entry_edits
        (time_entry_id, field, old_value, new_value, reason, edited_by)
      values (old.id, 'clock_in', old.clock_in, new.clock_in, reason, me);
    end if;
    if new.clock_out is distinct from old.clock_out then
      insert into time_entry_edits
        (time_entry_id, field, old_value, new_value, reason, edited_by)
      values (old.id, 'clock_out', old.clock_out, new.clock_out, reason, me);
    end if;
  end if;

  if new.approved_by is distinct from old.approved_by
     or new.approved_at is distinct from old.approved_at then
    if not admin then
      raise exception 'Only Admins can approve entries';
    end if;
    if new.approved_at is not null or new.approved_by is not null then
      if new.entry_type <> 'management' and not new.manual then
        raise exception 'Only management and manually added entries need approval';
      end if;
      if new.clock_out is null then
        raise exception 'Clock out before approving';
      end if;
      new.approved_by := me;
      new.approved_at := now();
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- add_manual_time_entry

create function public.add_manual_time_entry(
  p_user_id uuid,
  p_entry_type public.time_entry_type,
  p_project_id uuid,
  p_clock_in timestamptz,
  p_clock_out timestamptz,
  p_accomplished text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := public.current_team_member_id();
  admin boolean := public.is_admin();
  tz constant text := 'America/Chicago';
  clash record;
  saved record;
begin
  if me is null then
    raise exception 'Only team members can add time' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'Pick who this time is for';
  end if;
  if not admin and p_user_id <> me then
    raise exception 'You can only add missed time for yourself' using errcode = '42501';
  end if;
  if not exists (select 1 from team_members where id = p_user_id) then
    raise exception 'That team member doesn''t exist';
  end if;
  if p_entry_type is null then
    raise exception 'Pick an entry type';
  end if;
  if p_project_id is not null and not exists (select 1 from projects where id = p_project_id) then
    raise exception 'That project doesn''t exist';
  end if;
  if p_clock_in is null or p_clock_out is null then
    raise exception 'Start and end times are required';
  end if;
  if p_clock_out <= p_clock_in then
    raise exception 'The end time must be after the start time';
  end if;
  if p_clock_out > now() then
    raise exception 'Missed time has to be in the past. To track time from now on, clock in.';
  end if;
  if p_clock_out - p_clock_in > interval '16 hours' then
    raise exception 'That''s longer than 16 hours. One entry can be at most 16 hours.';
  end if;
  if not admin
     and (p_clock_in at time zone tz)::date < (now() at time zone tz)::date - 14 then
    raise exception 'That''s more than 14 days ago. Ask an Admin to add it.';
  end if;
  if char_length(btrim(coalesce(p_accomplished, ''))) < 5 then
    raise exception 'Say what you accomplished (at least 5 characters).';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Give a reason for adding this time.';
  end if;

  -- Two adds for the same person run one at a time, so both can't pass the
  -- overlap check. (A clock-in starts at now(), after any manual entry ends.)
  perform pg_advisory_xact_lock(hashtextextended('time_entries:' || p_user_id::text, 0));

  select clock_in, clock_out into clash
    from time_entries
   where user_id = p_user_id
     and clock_in < p_clock_out
     and coalesce(clock_out, 'infinity'::timestamptz) > p_clock_in
   order by clock_in
   limit 1;
  if found then
    raise exception 'That overlaps an entry from % to % (Central time). Pick times that don''t overlap.',
      to_char(clash.clock_in at time zone tz, 'Mon FMDD FMHH12:MI AM'),
      case when clash.clock_out is null then 'now (still clocked in)'
           else to_char(clash.clock_out at time zone tz, 'Mon FMDD FMHH12:MI AM') end;
  end if;

  perform set_config('fl.manual_entry', 'on', true);
  insert into time_entries
    (user_id, entry_type, project_id, clock_in, clock_out, accomplished,
     manual, manual_reason, approved_by, approved_at)
  values
    (p_user_id, p_entry_type, p_project_id, p_clock_in, p_clock_out, btrim(p_accomplished),
     true, btrim(p_reason),
     case when admin then me end, case when admin then now() end)
  returning id, clock_in, clock_out into saved;
  perform set_config('fl.manual_entry', '', true);

  -- If the trigger ever stopped honoring the bypass, fail loudly instead of
  -- leaving an open entry at now().
  if saved.clock_in <> p_clock_in or saved.clock_out is distinct from p_clock_out then
    raise exception 'Could not save the times entered';
  end if;

  insert into time_entry_edits
    (time_entry_id, field, old_value, new_value, reason, edited_by)
  values (saved.id, 'manual_add', p_clock_in, p_clock_out, btrim(p_reason), me);

  return saved.id;
end;
$$;

revoke execute on function public.add_manual_time_entry(uuid, public.time_entry_type, uuid, timestamptz, timestamptz, text, text)
  from public, anon, service_role;
grant execute on function public.add_manual_time_entry(uuid, public.time_entry_type, uuid, timestamptz, timestamptz, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Net view: recreated (e.* picks up the new columns) with the pay flags.

drop view time_entries_net;
create view time_entries_net
with (security_invoker = true)
as
select
  e.*,
  floor(extract(epoch from coalesce(e.clock_out, now()) - e.clock_in) / 60)::integer
    as duration_minutes,
  coalesce(a.adjustment_minutes, 0)::integer as adjustment_minutes,
  coalesce(a.deduction_count, 0)::integer as deduction_count,
  greatest(
    0,
    floor(extract(epoch from coalesce(e.clock_out, now()) - e.clock_in) / 60)::integer
      + coalesce(a.adjustment_minutes, 0)
  )::integer as net_minutes,
  ((e.entry_type = 'management' or e.manual) and e.approved_at is null) as needs_approval,
  not ((e.entry_type = 'management' or e.manual) and e.approved_at is null) as counts_toward_pay
from time_entries e
left join (
  select
    time_entry_id,
    sum(minutes) as adjustment_minutes,
    count(*) filter (where minutes < 0) as deduction_count
  from time_adjustments
  group by time_entry_id
) a on a.time_entry_id = e.id;

revoke all on time_entries_net from public, anon, authenticated;
grant select on time_entries_net to authenticated;
