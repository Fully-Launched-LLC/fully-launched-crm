-- Rollback for migration 045_manual_time_entries (Dec 7, 2026).
-- Restores the 015 state: insert/update triggers, approval constraint,
-- time_entry_edits field check, time_entries_net without the pay flags, and
-- drops add_manual_time_entry and the manual columns.
--
-- Refuses to run while manual entries exist: dropping the columns would turn
-- them into ordinary entries that count toward pay. Decide first (delete them,
-- or keep 045), e.g.:
--   delete from time_entries where manual;  -- cascades their edit rows
-- After the rollback, also delete the 045 row from
-- supabase_migrations.schema_migrations.
begin;

do $$
declare n int;
begin
  select count(*) into n from time_entries where manual;
  if n <> 0 then
    raise exception '% manual entries exist; resolve them before rolling back', n;
  end if;
end $$;

drop function public.add_manual_time_entry(uuid, public.time_entry_type, uuid, timestamptz, timestamptz, text, text);

create or replace function public.time_entries_before_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.clock_in := now();
  new.clock_out := null;
  new.approved_by := null;
  new.approved_at := null;
  new.created_at := now();
  return new;
end;
$$;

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
      if new.entry_type <> 'management' then
        raise exception 'Only management entries need approval';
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

delete from time_entry_edits where field = 'manual_add';
alter table time_entry_edits drop constraint time_entry_edits_field_check;
alter table time_entry_edits add constraint time_entry_edits_field_check
  check (field in ('clock_in', 'clock_out'));

drop view time_entries_net;

alter table time_entries drop constraint time_entries_approval_check;
alter table time_entries add constraint time_entries_check1
  check (approved_at is null or entry_type = 'management');
alter table time_entries drop constraint time_entries_manual_check;
alter table time_entries drop column manual_reason;
alter table time_entries drop column manual;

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
  )::integer as net_minutes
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

commit;

select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'time_entries_net' order by ordinal_position;
