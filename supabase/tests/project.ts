// A Postgres inside this process, set up like a Supabase project.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";

export type Row = Record<string, unknown>;
export type Run = (sql: string, params?: unknown[]) => Promise<Row[]>;

export const readFile = (path: string) => readFileSync(join(import.meta.dirname, "..", path), "utf8");

/** Every migration, in the order of their numbers. */
export const MIGRATIONS = readdirSync(join(import.meta.dirname, "../migrations"))
  .sort()
  .map((name) => readFile(`migrations/${name}`));

const FIRST_TABLES = ["reminder_logs", "payments", "policies", "clients", "insurance_types"];

export async function startPostgres() {
  const db = await PGlite.create({ extensions: { uuid_ossp } });
  // project_admin stands for the role behind Supabase's SQL Editor, which is
  // not a superuser.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role project_admin bypassrls;
    create schema extensions;
    create extension "uuid-ossp" with schema extensions;
    grant usage on schema extensions to public;
  `);

  /** A Supabase project with the first migration, as it was before the access rules. */
  async function createProject({ open }: { open: boolean }) {
    await db.exec(`
      reset all;
      set search_path = public, extensions;
      drop schema if exists public, auth, storage cascade;
      create schema public authorization project_admin;
      create schema auth;
      create table auth.users (id uuid primary key default gen_random_uuid(), email text, created_at timestamptz default now());
      create table auth.identities (user_id uuid references auth.users on delete cascade, provider text not null);
      create function auth.uid() returns uuid language sql stable as
        $$ select (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::uuid $$;
      grant usage on schema public, auth to anon, authenticated, project_admin;
      grant select, references on auth.users to project_admin;
      grant select on auth.identities to project_admin;
    `);

    if (open) {
      await db.exec(`
        alter default privileges for role project_admin in schema public
          grant all on tables to anon, authenticated;
        alter default privileges for role project_admin in schema public
          grant all on functions to anon, authenticated;
      `);
    }

    await runInSqlEditor(MIGRATIONS[0]);

    if (open) {
      for (const table of FIRST_TABLES) {
        await runInSqlEditor(`create policy "Allow everyone" on ${table} using (true) with check (true)`);
      }
    }
  }

  /** The part of Supabase Storage that the migration builds on. */
  async function addStorage() {
    await db.exec(`
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
      alter table storage.objects enable row level security;
      create function storage.foldername(name text) returns text[] language sql immutable as
        $$ select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1] $$;
      grant usage on schema storage to anon, authenticated, project_admin;
      grant all on storage.buckets, storage.objects to anon, authenticated, project_admin;
      alter table storage.objects owner to project_admin;
    `);
  }

  /** The SQL Editor sends a whole file at once. */
  async function runInSqlEditor(sql: string) {
    await db.exec("set role project_admin");
    try {
      return await db.exec(sql);
    } catch (error) {
      await db.exec("rollback");
      throw error;
    } finally {
      await db.exec("reset role");
    }
  }

  /** The data API runs each request in its own transaction, with the role and account of the token it came with. */
  function requestsAs(role: string, account?: string): Run {
    return (sql, params) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)", [
          role,
          JSON.stringify({ role, sub: account })
        ]);
        return (await tx.query<Row>(sql, params)).rows;
      });
  }

  async function createAccount(email: string) {
    const { rows } = await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email]);
    return rows[0].id;
  }

  return { db, createProject, addStorage, runInSqlEditor, requestsAs, createAccount };
}
