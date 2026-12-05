alter table api_sessions enable row level security;

create policy sessions_auth_lookup on api_sessions
  for select to wax_api
  using (
    user_id = app.current_user_id()
    or encode(token_hash, 'hex') = nullif(current_setting('app.session_token_hash', true), '')
  );

create policy sessions_own_insert on api_sessions
  for insert to wax_api
  with check (user_id = app.current_user_id());

create policy sessions_own_update on api_sessions
  for update to wax_api
  using (user_id = app.current_user_id())
  with check (user_id = app.current_user_id());
