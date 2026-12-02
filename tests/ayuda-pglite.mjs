/* Ayudas comunes de las pruebas con PostgreSQL real (PGlite), sin Supabase: llaves-foraneas.test.mjs y
   medir-p20-p22.test.mjs. No es una prueba (no se registra en ejecutar-pruebas.cjs).
   PGlite no está en las dependencias del proyecto: se usa una copia indicada con CE_PGLITE (la carpeta que contiene
   node_modules/@electric-sql/pglite), igual que tests/rls.test.mjs. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Devuelve null si no hay PGlite (la prueba se omite y lo dice). */
export async function abrirPglite(nombrePrueba) {
  const BASE = process.env.CE_PGLITE ? path.join(process.env.CE_PGLITE, 'node_modules', '@electric-sql', 'pglite', 'dist') : '';
  if (!BASE || !fs.existsSync(path.join(BASE, 'index.js'))) {
    console.log(`OMITIDA: ${nombrePrueba}. Falta PGlite: indique su carpeta con CE_PGLITE.`);
    return null;
  }
  const { PGlite } = await import(pathToFileURL(path.join(BASE, 'index.js')).href);
  const { pgcrypto } = await import(pathToFileURL(path.join(BASE, 'contrib', 'pgcrypto.js')).href);
  const db = new PGlite({ extensions: { pgcrypto } });
  // Lo mínimo de Supabase que necesitan los scripts (igual que tests/rls.test.mjs)
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema extensions; create schema auth; create schema storage;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
    create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    alter table storage.objects enable row level security;
    grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
    grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
  `);
  return db;
}

export const leerScript = nombre => fs.readFileSync(path.join(RAIZ, 'supabase', nombre), 'utf8');
export const leerConsulta = nombre => fs.readFileSync(path.join(RAIZ, 'supabase', 'consultas', nombre), 'utf8');

/* Instalador completo sin los scripts indicados (por ejemplo ['32', '33', '34']): reproduce la base de PRODUCCIÓN
   antes de aplicar esos pasos. Quita del 00 la sección de cada script (entre su marca y la siguiente). */
export function instaladorSin(numeros) {
  let s = leerScript('00_instalar_todo.sql');
  for (const n of numeros) {
    const marca = new RegExp(`-- >{20} ${n}_[^\\n]* <{20}\\n[\\s\\S]*?(?=\\n-- >{20} |\\ncommit;)`);
    if (!marca.test(s)) throw new Error(`El instalador no trae el script ${n}`);
    s = s.replace(marca, '');
  }
  return s;
}

/* Ejecuta un script y devuelve la última fila de su consulta de verificación. */
export async function ejecutarYVerificar(db, sql) {
  const r = await db.exec(sql);
  return r[r.length - 1].rows[0];
}
