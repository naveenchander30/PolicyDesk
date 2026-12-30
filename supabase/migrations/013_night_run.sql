-- PolicyDesk: one policy cannot stop the night run
--
-- Every night the database creates the next payments for all agents in one go. Until now a single policy that could
-- not be worked out stopped the run for everybody.

begin;

create or replace function public.ensure_instalments() returns integer
language plpgsql
set search_path = ''
as $$
declare
  next_policy uuid;
  created integer := 0;
begin
  for next_policy in
    select p.id from public.policies p
    where p.auto_instalments and p.status = 'active'
      and (p.owner_id = (select auth.uid()) or (select auth.uid()) is null)
      and p.instalments_from <= public.instalments_until(p)
    order by p.id
  loop
    if (select auth.uid()) is null then
      begin
        created := created + public.create_instalments(next_policy);
      exception when others then
        -- The agent gets the reason when the app asks for this policy.
        raise warning 'No payments were created for policy %: %', next_policy, sqlerrm;
      end;
    else
      created := created + public.create_instalments(next_policy);
      exit when created >= 300;
    end if;
  end loop;
  return created;
end
$$;

comment on function public.ensure_instalments() is 'Goes on after a policy that fails, when it runs for everybody.';

commit;
