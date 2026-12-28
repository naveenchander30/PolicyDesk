-- PolicyDesk: payment records that can be trusted
--
-- Run this after 002. It is safe to run more than once, and it either finishes
-- completely or changes nothing.

begin;

-- =========================================================================
-- 1. Repair payments that were marked as paid without the amount
--    The phone app only changed the status, so the client still showed as owing
--    the full amount. The date is left empty because nobody recorded it.
-- =========================================================================
update public.payments
set amount_paid = amount_due
where status = 'paid'
  and coalesce(amount_paid, 0) = 0
  and amount_due > 0;

-- =========================================================================
-- 2. A payment is either pending or paid
--    "Overdue" used to be a third status that nothing ever set, so late payments
--    never showed up. The apps now work it out: not paid, and the due date has
--    passed.
-- =========================================================================
update public.payments
set status = 'pending'
where status is null or status = 'overdue';

alter table public.payments
  alter column status set default 'pending',
  alter column status set not null,
  drop constraint if exists payments_status_check;

alter table public.payments
  add constraint payments_status_check check (status in ('pending', 'paid'));

-- =========================================================================
-- 3. Refuse amounts and dates that cannot be right
--    Postgres also accepts "NaN" as an amount, which it counts as greater than
--    zero, and "infinity" as a date. Either one would break every total and list.
--    "not valid" means older rows are left as they are, while every new or
--    changed row is checked.
-- =========================================================================
alter table public.payments
  drop constraint if exists payments_amount_due_positive,
  drop constraint if exists payments_amount_paid_not_negative,
  drop constraint if exists payments_paid_has_amount_and_date,
  drop constraint if exists payments_dates_are_real;

-- 005 adds a mark for older rows that were deleted or corrected and came back as
-- they were. When this file runs again after it, these rows stay allowed.
do $$
declare
  or_older constant text := case when exists (
    select 1 from pg_attribute where attrelid = 'public.payments'::regclass and attname = 'is_from_before' and not attisdropped
  ) then 'is_from_before or ' else '' end;
begin
  execute format($add$
    alter table public.payments
      add constraint payments_amount_due_positive
        check (%1$s(amount_due > 0 and amount_due <> 'NaN')) not valid,
      add constraint payments_amount_paid_not_negative
        check (%1$s(amount_paid >= 0 and amount_paid <> 'NaN')) not valid,
      add constraint payments_paid_has_amount_and_date
        check (%1$s(status <> 'paid' or (coalesce(amount_paid, 0) > 0 and paid_on is not null))) not valid,
      add constraint payments_dates_are_real
        check (%1$s(isfinite(due_date) and isfinite(paid_on))) not valid
  $add$, or_older);
end
$$;

alter table public.policies
  drop constraint if exists policies_premium_positive,
  drop constraint if exists policies_dates_are_real;

alter table public.policies
  add constraint policies_premium_positive
    check (premium_amount > 0 and premium_amount <> 'NaN') not valid,
  add constraint policies_dates_are_real
    check (isfinite(signed_on) and isfinite(expires_on) and isfinite(due_date)) not valid;

commit;
