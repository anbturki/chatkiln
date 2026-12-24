-- Runs once, when the Postgres for an app is first made.
\getenv app APP_DB_PASSWORD
\getenv owner OWNER_DB_PASSWORD
\getenv manager MANAGER_DB_PASSWORD
\getenv loader LOADER_DB_PASSWORD

create role app_owner login password :'owner';
create database app owner app_owner;

create role pgorchard login createdb password :'manager';
grant app_owner to pgorchard;
grant pg_signal_backend to pgorchard;
create database pgorchard owner pgorchard;
revoke all on database pgorchard from public;

create role pgorchard_loader login password :'loader';
grant pgorchard_loader to app_owner;

-- What a published app signs in as: it reads and writes rows, and cannot change tables.
create role app login password :'app';
revoke connect, temporary on database app, postgres, template1 from public;
grant connect on database app to app, pgorchard_loader;

\connect app
alter default privileges for role app_owner in schema public
  grant select, insert, update, delete on tables to app;
alter default privileges for role app_owner in schema public
  grant usage, select on sequences to app;
