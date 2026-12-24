-- Runs once, when the gateway's Postgres is first made.
\getenv password MODELS_DB_PASSWORD
create role models login password :'password';
create database models owner models;
