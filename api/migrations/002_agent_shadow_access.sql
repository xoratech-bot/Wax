create policy agent_all_shadow_purchases on shadow_purchases for select to wax_agent using (true);
grant select on shadow_purchases to wax_agent;
