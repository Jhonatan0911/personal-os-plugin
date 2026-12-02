-- Personal OS · esquema del cerebro en la nube (Postgres + pgvector). Plan 5.0, fase 2.
--
-- Idempotente: se puede correr las veces que haga falta. Lo corre el propio motor (cerebro-nube.js --inicializar)
-- en UNA transacción, con los marcadores ya reemplazados y validados:
--   __ESQUEMA__  nombre del esquema propio (cerebro, o cerebro_prueba… en las pruebas); nunca public
--   __DIM__      dimensión real de los vectores del modelo de embeddings (se mide al inicializar)
--   __VEXT__     esquema donde vive la extensión vector (en Supabase, extensions)
-- Rollback: cerebro-nube-esquema.rollback.sql.
--
-- Qué guarda: una fila por nota (ruta, huella, contenido CIFRADO en el equipo, título y tipo legibles), sus trozos
-- con el embedding (legible: riesgo aceptado), sus enlaces y los dispositivos con su marca de sincronización.
-- Seguridad: RLS activo en todas las tablas y ningún permiso para anon ni authenticated; solo service_role (y el
-- dueño, que es quien conecta por el pooler) llega a los datos.

create schema if not exists __ESQUEMA__;

-- Versión: crece con cada escritura; es la «marca» desde la que cada equipo trae cambios.
create sequence if not exists __ESQUEMA__.version_seq;

create table if not exists __ESQUEMA__.notas (
  ruta         text primary key,
  huella       text not null,
  contenido    text not null,
  titulo       text not null default '',
  tipo         text not null default '',
  borrada      boolean not null default false,
  version      bigint not null,
  dispositivo  text not null,
  actualizado  timestamptz not null default now()
);
create index if not exists notas_version on __ESQUEMA__.notas (version);

create table if not exists __ESQUEMA__.trozos (
  ruta       text not null references __ESQUEMA__.notas (ruta) on delete cascade,
  n          integer not null,
  embedding  __VEXT__.vector(__DIM__) not null,
  primary key (ruta, n)
);
create index if not exists trozos_embedding on __ESQUEMA__.trozos using hnsw (embedding __VEXT__.vector_cosine_ops);

create table if not exists __ESQUEMA__.enlaces (
  origen   text not null references __ESQUEMA__.notas (ruta) on delete cascade,
  destino  text not null,
  tipo     text not null,
  primary key (origen, destino, tipo)
);

create table if not exists __ESQUEMA__.dispositivos (
  id      text primary key,
  nombre  text not null,
  marca   bigint not null default 0,
  visto   timestamptz not null default now()
);

create table if not exists __ESQUEMA__.meta (
  k  text primary key,
  v  text not null
);

alter table __ESQUEMA__.notas        enable row level security;
alter table __ESQUEMA__.trozos       enable row level security;
alter table __ESQUEMA__.enlaces      enable row level security;
alter table __ESQUEMA__.dispositivos enable row level security;
alter table __ESQUEMA__.meta         enable row level security;

-- Ningún permiso para los roles públicos de la Data API; solo service_role. Los roles se comprueban antes de
-- nombrarlos: en un Postgres que no sea Supabase pueden no existir.
revoke all on schema __ESQUEMA__ from public;
revoke all on all tables in schema __ESQUEMA__ from public;
revoke all on all sequences in schema __ESQUEMA__ from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on schema %I from %I', '__ESQUEMA__', r);
      execute format('revoke all on all tables in schema %I from %I', '__ESQUEMA__', r);
      execute format('revoke all on all sequences in schema %I from %I', '__ESQUEMA__', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute format('grant usage on schema %I to service_role', '__ESQUEMA__');
    execute format('grant select, insert, update, delete on all tables in schema %I to service_role', '__ESQUEMA__');
    execute format('grant usage, select on all sequences in schema %I to service_role', '__ESQUEMA__');
  end if;
end $$;

insert into __ESQUEMA__.meta (k, v) values ('version_esquema', '1'), ('dim', '__DIM__') on conflict (k) do nothing;
