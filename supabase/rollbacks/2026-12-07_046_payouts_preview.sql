-- Rollback for migration 046_payouts_preview (Dec 7, 2026). 046 only adds
-- objects (payout_settings and payout_commission_basis), and nothing else
-- references them in the database, so this drops both. The app's Payouts
-- pages need them: roll the code back first. Afterwards delete the 046 row
-- from supabase_migrations.schema_migrations.
begin;

do $$
declare n int;
begin
  select count(*) into n from public.payout_settings;
  if n <> 1 then raise exception 'expected 1 payout_settings row, found %', n; end if;
end $$;

drop function public.payout_commission_basis(date, date);
drop table public.payout_settings;

commit;

select to_regclass('public.payout_settings') as payout_settings,
       to_regprocedure('public.payout_commission_basis(date, date)') as basis_fn;
