-- Fully Launched CRM — migration 046
-- Phase 2 Payouts, read-only preview. Nothing here writes payout records,
-- closes periods or locks time: every statement is computed on read.
--
-- Rates: no new rate table. Payouts read the existing deal_settings
--   project_hourly_rate (60, project hours), management_hourly_rate (50,
--   approved management hours) and commission_pct (10), all Admin-edited on
--   Settings > Deal Desk (Luke, Dec 7: one source of truth instead of a
--   duplicate payout_rates table). Sales hours pay $0 (commission-only) and
--   internal hours $0 for now (rate undecided); applied in lib/payouts.ts.
-- payout_settings (one row): cadence weekly / biweekly / monthly (default
--   monthly), the Monday biweekly periods count from, and
--   commission_start_date (default 2026-11-01): payments before it earn no
--   commission (shown as "Before commission rule"). Periods are whole
--   America/Chicago days (computed in lib/payouts.ts). Everyone on the team
--   reads it (each person's own statement needs the cadence); Admin updates.
-- payout_commission_basis(p_from, p_to): the commission credits for paid
--   transactions (client payments: payee is null) dated p_from..p_to
--   inclusive. Security definer because transactions are Admin/Manager only
--   but each person may see their own statement: Admin/Manager get every row
--   (including uncredited ones), everyone else only rows credited to them.
--   Credit: the owner of the project's latest signed / countersigned deal;
--   else the project's salespeople, split equally; else nobody (credited_to
--   null, shown to Admin/Manager to fix). Refunds are negative amounts and
--   credit the same way. related_party is returned so the app can show those
--   lines at $0 ("Related party: no commission"). The percentage, the
--   start-date cutoff and the related-party rule are applied in the app.
--
-- Rollback: supabase/rollbacks/2026-12-07_046_payouts_preview.sql

do $$
begin
  if to_regclass('public.payout_settings') is not null then
    raise exception 'payout_settings already exists; stop';
  end if;
  if exists (select 1 from pg_proc where proname = 'payout_commission_basis') then
    raise exception 'payout_commission_basis already exists; stop';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- payout_settings

create table public.payout_settings (
  id boolean primary key default true check (id),
  cadence text not null default 'monthly'
    check (cadence in ('weekly', 'biweekly', 'monthly')),
  -- Biweekly periods are 14-day blocks counted from this Monday.
  biweekly_anchor date not null default date '2026-01-05'
    check (extract(isodow from biweekly_anchor) = 1),
  -- Client payments dated before this earn no commission.
  commission_start_date date not null default date '2026-11-01',
  updated_by uuid references team_members(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.payout_settings (id) values (true);

alter table public.payout_settings enable row level security;
revoke all on public.payout_settings from public, anon, authenticated;
grant select, update on public.payout_settings to authenticated;

create policy "team read" on public.payout_settings
  for select to authenticated using (public.is_team_member());
create policy "admin update" on public.payout_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- payout_commission_basis

create function public.payout_commission_basis(p_from date, p_to date)
returns table (
  transaction_id uuid,
  paid_date date,
  amount numeric,
  project_id uuid,
  project_name text,
  credited_to uuid,
  share numeric,
  credit_basis text,      -- 'deal' | 'salesperson' | 'none'
  subscription boolean,   -- project has a subscription (commission on those is undecided)
  related_party boolean   -- projects.related_party: no commission
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := public.current_team_member_id();
  sees_all boolean := public.is_admin_or_manager();
begin
  if me is null then
    raise exception 'Only team members can see payouts' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Pick a valid period';
  end if;

  return query
  with paid as (
    select t.id, t.date, t.amount, t.project_id
      from transactions t
     where t.payee is null
       and t.date between p_from and p_to
  ),
  deal_owner as (
    select distinct on (d.project_id) d.project_id, d.owner_id
      from deals d
     where d.status in ('signed', 'countersigned')
       and d.owner_id is not null
     order by d.project_id, coalesce(d.signed_at, d.created_at) desc
  ),
  credits as (
    -- Signed deal owner.
    select pd.id, pd.date, pd.amount, pd.project_id, p.client_name,
           o.owner_id as credited_to, 1::numeric as share, 'deal'::text as basis,
           coalesce(p.subscription, false) as sub, coalesce(p.related_party, false) as rp
      from paid pd
      left join projects p on p.id = pd.project_id
      join deal_owner o on o.project_id = pd.project_id
    union all
    -- No signed deal: salespeople, equal shares.
    select pd.id, pd.date, pd.amount, pd.project_id, p.client_name,
           sp.member_id, 1::numeric / cardinality(sp0.members), 'salesperson',
           coalesce(p.subscription, false), coalesce(p.related_party, false)
      from paid pd
      join projects p on p.id = pd.project_id
      cross join lateral (
        select array_agg(distinct m) as members from unnest(p.salesperson) m
      ) sp0
      cross join lateral unnest(sp0.members) as sp(member_id)
     where not exists (select 1 from deal_owner o where o.project_id = pd.project_id)
    union all
    -- Nobody to credit (no signed deal, no salesperson, or project deleted).
    select pd.id, pd.date, pd.amount, pd.project_id, p.client_name,
           null::uuid, 1::numeric, 'none', coalesce(p.subscription, false),
           coalesce(p.related_party, false)
      from paid pd
      left join projects p on p.id = pd.project_id
     where not exists (select 1 from deal_owner o where o.project_id = pd.project_id)
       and coalesce(cardinality(p.salesperson), 0) = 0
  )
  select c.id, c.date, c.amount, c.project_id, c.client_name,
         c.credited_to, c.share, c.basis, c.sub, c.rp
    from credits c
   where sees_all or c.credited_to = me
   order by c.date, c.id;
end;
$$;

revoke execute on function public.payout_commission_basis(date, date) from public, anon, service_role;
grant execute on function public.payout_commission_basis(date, date) to authenticated;
