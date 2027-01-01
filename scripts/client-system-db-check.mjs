#!/usr/bin/env node
// Read-only check that the client-system SQL paste has been run: the four bl_ tables exist and are
// locked, and bl_budget_entries has payer_email. It runs the migration's own final SELECT through the
// Supabase management API with read_only on, so it cannot change anything.
//   node scripts/client-system-db-check.mjs
// Reads SUPABASE_PROJECT_REF and SUPABASE_ACCESS_TOKEN from .env.local and never prints them.
// Prints one line: "all good", "not run yet: missing ...", or "missing: ...". Exit 0 / 2 / 1.
import { existsSync, readFileSync } from 'node:fs';

const envFile = new URL('../.env.local', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const ref = process.env.SUPABASE_PROJECT_REF;
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!ref || !token) {
  console.error('Cannot check: SUPABASE_PROJECT_REF and SUPABASE_ACCESS_TOKEN are needed in .env.local.');
  process.exit(3);
}
// SUPABASE_API_URL is only for a local stand-in when testing this script.
const api = (process.env.SUPABASE_API_URL || 'https://api.supabase.com').replace(/\/$/, '');

const sql = readFileSync(new URL('../supabase/migrations/20270101210000_create_bl_client_system.sql', import.meta.url), 'utf8');
const finalCheck = sql.slice(sql.lastIndexOf('SELECT CASE WHEN problems'));
const tables = ['bl_followups', 'bl_upgrades', 'bl_upgrade_fit', 'bl_report_sends'];
// has_table_privilege() errors on a missing table, so ask which exist first.
const existsQuery = `SELECT ${tables.map((t) => `to_regclass('public.${t}') IS NOT NULL AS ${t}`).join(', ')}`;

async function run(query) {
  const res = await fetch(`${api}/v1/projects/${ref}/database/query`, {
    method: 'POST',
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, read_only: true }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Supabase answered ${res.status}${body?.message ? `: ${String(body.message).slice(0, 200)}` : ''}`);
  return body;
}

try {
  const [exists] = await run(existsQuery);
  const missing = tables.filter((t) => !exists?.[t]);
  if (missing.length) {
    console.log(`not run yet: missing ${missing.join(', ')}`);
    process.exit(2);
  }
  const [row] = await run(finalCheck);
  console.log(row?.result ?? 'no answer');
  process.exit(row?.result === 'all good' ? 0 : 1);
} catch (e) {
  console.error(`Could not check: ${e instanceof Error ? e.message : 'unknown error'}`);
  process.exit(3);
}
