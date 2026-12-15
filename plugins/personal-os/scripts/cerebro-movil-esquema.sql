-- Personal OS · buzón del celular (plan 5.0, «el cerebro en el celular», F1).
--
-- Ya no lo usa ningún cliente: desde el celular se usa el bot de Telegram (telegram.js), que no pasa por Supabase.
-- Se sigue creando para no cambiar la base de quienes ya la tienen; inicializar y su rollback no se tocan.
--
-- Idempotente. Lo corre cerebro-nube-pg.py --op inicializar después del esquema del cerebro, en la MISMA transacción.
-- Marcador: __ESQUEMA__ (cerebro, o cerebro_prueba… en las pruebas). Rollback: cerebro-movil-esquema.rollback.sql.
--
-- Qué guarda: dispositivos emparejados (su llave pública y el HASH de su token), códigos de emparejamiento de un solo
-- uso (solo su hash) y los mensajes, CIFRADOS de punta a punta (ECDH P-256 + AES-256-GCM entre el celular y el PC).
-- La base nunca ve una pregunta ni una respuesta en claro.
--
-- Seguridad:
--   · Las tablas viven en el esquema privado: RLS activo y ningún permiso para anon ni authenticated.
--   · El celular solo llega por 4 funciones de public (emparejar, enviar, recibir, estado), SECURITY DEFINER, que
--     exigen el token del dispositivo y su estado activo. Límite de 30 mensajes cada 10 min y 64 KB por mensaje.
--   · Las funciones del PC (pc_*) solo las ejecuta service_role.
--   · search_path vacío en todas: cada objeto va con su esquema.

create table if not exists __ESQUEMA__.movil_codigos (
  codigo_hash   text primary key,
  expira        timestamptz not null,
  usado         timestamptz,
  creado        timestamptz not null default now()
);

create table if not exists __ESQUEMA__.movil_dispositivos (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  llave_publica   text not null,
  token_hash      text not null,
  estado          text not null default 'ACT' check (estado in ('ACT', 'INA')),
  creado          timestamptz not null default now(),
  visto           timestamptz not null default now(),
  inactivado      timestamptz
);

create table if not exists __ESQUEMA__.movil_mensajes (
  id           bigint generated always as identity primary key,
  dispositivo  uuid not null references __ESQUEMA__.movil_dispositivos (id) on delete cascade,
  direccion    text not null check (direccion in ('entrada', 'salida')),
  responde_a   bigint references __ESQUEMA__.movil_mensajes (id) on delete cascade,
  nonce        text not null check (length(nonce) between 8 and 64),
  cifrado      text not null check (length(cifrado) <= 65536),
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'procesando', 'listo', 'error')),
  creado       timestamptz not null default now(),
  actualizado  timestamptz not null default now()
);
create index if not exists movil_mensajes_disp on __ESQUEMA__.movil_mensajes (dispositivo, id);
create index if not exists movil_mensajes_pend on __ESQUEMA__.movil_mensajes (estado, id) where direccion = 'entrada';

create table if not exists __ESQUEMA__.movil_latido (
  id       integer primary key check (id = 1),
  visto    timestamptz not null,
  version  text not null default ''
);

alter table __ESQUEMA__.movil_codigos      enable row level security;
alter table __ESQUEMA__.movil_dispositivos enable row level security;
alter table __ESQUEMA__.movil_mensajes     enable row level security;
alter table __ESQUEMA__.movil_latido       enable row level security;

-- ── interno: valida el dispositivo y su token (no expuesto) ─────────────────────────────────────────
create or replace function __ESQUEMA__.movil_validar(p_dispositivo uuid, p_token text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from __ESQUEMA__.movil_dispositivos d
                 where d.id = p_dispositivo and d.estado = 'ACT'
                   and d.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex'));
$$;

-- ── lo que llama el celular (anon) ──────────────────────────────────────────────────────────────────
create or replace function public.__ESQUEMA___movil_emparejar(p_codigo text, p_nombre text, p_llave text, p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if length(coalesce(p_llave, '')) not between 80 and 200 or length(coalesce(p_token, '')) < 32 then
    raise exception 'datos de emparejamiento inválidos';
  end if;
  update __ESQUEMA__.movil_codigos set usado = now()
   where codigo_hash = encode(sha256(convert_to(coalesce(p_codigo, ''), 'UTF8')), 'hex') and usado is null and expira > now();
  if not found then raise exception 'código inválido o vencido'; end if;
  insert into __ESQUEMA__.movil_dispositivos (nombre, llave_publica, token_hash)
  values (left(coalesce(nullif(trim(p_nombre), ''), 'celular'), 60), p_llave, encode(sha256(convert_to(p_token, 'UTF8')), 'hex'))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.__ESQUEMA___movil_enviar(p_dispositivo uuid, p_token text, p_nonce text, p_cifrado text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not __ESQUEMA__.movil_validar(p_dispositivo, p_token) then raise exception 'dispositivo no autorizado'; end if;
  if (select count(*) from __ESQUEMA__.movil_mensajes
       where dispositivo = p_dispositivo and direccion = 'entrada' and creado > now() - interval '10 minutes') >= 30 then
    raise exception 'demasiados mensajes: espera unos minutos';
  end if;
  insert into __ESQUEMA__.movil_mensajes (dispositivo, direccion, nonce, cifrado)
  values (p_dispositivo, 'entrada', p_nonce, p_cifrado) returning id into v_id;
  update __ESQUEMA__.movil_dispositivos set visto = now() where id = p_dispositivo;
  return v_id;
end $$;

create or replace function public.__ESQUEMA___movil_recibir(p_dispositivo uuid, p_token text, p_desde bigint)
returns table (id bigint, direccion text, responde_a bigint, nonce text, cifrado text, estado text, creado timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not __ESQUEMA__.movil_validar(p_dispositivo, p_token) then raise exception 'dispositivo no autorizado'; end if;
  update __ESQUEMA__.movil_dispositivos set visto = now() where movil_dispositivos.id = p_dispositivo;
  return query
    select m.id, m.direccion, m.responde_a, m.nonce, m.cifrado, m.estado, m.creado
      from __ESQUEMA__.movil_mensajes m
     where m.dispositivo = p_dispositivo and (m.id > coalesce(p_desde, 0) or (m.direccion = 'entrada' and m.estado <> 'listo'))
     order by m.id
     limit 200;
end $$;

create or replace function public.__ESQUEMA___movil_estado(p_dispositivo uuid, p_token text)
returns json language plpgsql security definer set search_path = '' as $$
begin
  if not __ESQUEMA__.movil_validar(p_dispositivo, p_token) then raise exception 'dispositivo no autorizado'; end if;
  return (select json_build_object('pc_visto', l.visto, 'version', l.version) from __ESQUEMA__.movil_latido l where l.id = 1);
end $$;

-- ── lo que llama el PC (service_role) ───────────────────────────────────────────────────────────────
create or replace function public.__ESQUEMA___movil_pc_codigo(p_codigo_hash text, p_minutos integer)
returns void language sql security definer set search_path = '' as $$
  delete from __ESQUEMA__.movil_codigos where expira < now() - interval '1 day';
  insert into __ESQUEMA__.movil_codigos (codigo_hash, expira)
  values (p_codigo_hash, now() + make_interval(mins => greatest(1, least(coalesce(p_minutos, 10), 60))));
$$;

create or replace function public.__ESQUEMA___movil_pc_pendientes(p_limite integer)
returns table (id bigint, dispositivo uuid, llave_publica text, nonce text, cifrado text, creado timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  -- Lo que quedó «procesando» más de 10 min (el PC se apagó a mitad) vuelve a la cola.
  update __ESQUEMA__.movil_mensajes set estado = 'pendiente', actualizado = now()
   where direccion = 'entrada' and estado = 'procesando' and actualizado < now() - interval '10 minutes';
  return query
    with tomados as (
      select m.id from __ESQUEMA__.movil_mensajes m
        join __ESQUEMA__.movil_dispositivos d on d.id = m.dispositivo and d.estado = 'ACT'
       where m.direccion = 'entrada' and m.estado = 'pendiente'
       order by m.id
       limit greatest(1, least(coalesce(p_limite, 5), 20))
       for update of m skip locked)
    update __ESQUEMA__.movil_mensajes m set estado = 'procesando', actualizado = now()
      from tomados t, __ESQUEMA__.movil_dispositivos d
     where m.id = t.id and d.id = m.dispositivo
    returning m.id, m.dispositivo, d.llave_publica, m.nonce, m.cifrado, m.creado;
end $$;

create or replace function public.__ESQUEMA___movil_pc_responder(p_entrada bigint, p_nonce text, p_cifrado text, p_estado text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_disp uuid; v_id bigint;
begin
  if p_estado not in ('listo', 'error') then raise exception 'estado inválido'; end if;
  update __ESQUEMA__.movil_mensajes set estado = p_estado, actualizado = now()
   where id = p_entrada and direccion = 'entrada' returning dispositivo into v_disp;
  if v_disp is null then raise exception 'mensaje de entrada inexistente'; end if;
  insert into __ESQUEMA__.movil_mensajes (dispositivo, direccion, responde_a, nonce, cifrado, estado)
  values (v_disp, 'salida', p_entrada, p_nonce, p_cifrado, 'listo') returning id into v_id;
  return v_id;
end $$;

create or replace function public.__ESQUEMA___movil_pc_latido(p_version text)
returns void language sql security definer set search_path = '' as $$
  insert into __ESQUEMA__.movil_latido (id, visto, version) values (1, now(), left(coalesce(p_version, ''), 40))
  on conflict (id) do update set visto = excluded.visto, version = excluded.version;
$$;

create or replace function public.__ESQUEMA___movil_pc_dispositivos()
returns table (id uuid, nombre text, estado text, creado timestamptz, visto timestamptz, inactivado timestamptz)
language sql security definer set search_path = '' as $$
  select d.id, d.nombre, d.estado, d.creado, d.visto, d.inactivado from __ESQUEMA__.movil_dispositivos d order by d.creado;
$$;

create or replace function public.__ESQUEMA___movil_pc_revocar(p_id uuid)
returns boolean language sql security definer set search_path = '' as $$
  update __ESQUEMA__.movil_dispositivos set estado = 'INA', inactivado = now() where id = p_id and estado = 'ACT'
  returning true;
$$;

-- ── permisos ────────────────────────────────────────────────────────────────────────────────────────
revoke all on all tables in schema __ESQUEMA__ from public;
revoke all on function __ESQUEMA__.movil_validar(uuid, text) from public;
revoke all on function public.__ESQUEMA___movil_emparejar(text, text, text, text) from public;
revoke all on function public.__ESQUEMA___movil_enviar(uuid, text, text, text) from public;
revoke all on function public.__ESQUEMA___movil_recibir(uuid, text, bigint) from public;
revoke all on function public.__ESQUEMA___movil_estado(uuid, text) from public;
revoke all on function public.__ESQUEMA___movil_pc_codigo(text, integer) from public;
revoke all on function public.__ESQUEMA___movil_pc_pendientes(integer) from public;
revoke all on function public.__ESQUEMA___movil_pc_responder(bigint, text, text, text) from public;
revoke all on function public.__ESQUEMA___movil_pc_latido(text) from public;
revoke all on function public.__ESQUEMA___movil_pc_dispositivos() from public;
revoke all on function public.__ESQUEMA___movil_pc_revocar(uuid) from public;
do $$
declare r text; f text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then continue; end if;
    execute format('revoke all on all tables in schema %I from %I', '__ESQUEMA__', r);
    foreach f in array array['__ESQUEMA__.movil_validar(uuid, text)',
                             'public.__ESQUEMA___movil_pc_codigo(text, integer)', 'public.__ESQUEMA___movil_pc_pendientes(integer)',
                             'public.__ESQUEMA___movil_pc_responder(bigint, text, text, text)', 'public.__ESQUEMA___movil_pc_latido(text)',
                             'public.__ESQUEMA___movil_pc_dispositivos()', 'public.__ESQUEMA___movil_pc_revocar(uuid)',
                             'public.__ESQUEMA___movil_emparejar(text, text, text, text)', 'public.__ESQUEMA___movil_enviar(uuid, text, text, text)',
                             'public.__ESQUEMA___movil_recibir(uuid, text, bigint)', 'public.__ESQUEMA___movil_estado(uuid, text)'] loop
      execute format('revoke all on function %s from %I', f, r);
    end loop;
  end loop;
  -- El celular: solo sus 4 funciones.
  foreach r in array array['anon', 'authenticated'] loop
    if not exists (select 1 from pg_roles where rolname = r) then continue; end if;
    execute format('grant execute on function public.%I(text, text, text, text) to %I', '__ESQUEMA___movil_emparejar', r);
    execute format('grant execute on function public.%I(uuid, text, text, text) to %I', '__ESQUEMA___movil_enviar', r);
    execute format('grant execute on function public.%I(uuid, text, bigint) to %I', '__ESQUEMA___movil_recibir', r);
    execute format('grant execute on function public.%I(uuid, text) to %I', '__ESQUEMA___movil_estado', r);
  end loop;
  -- El PC: sus funciones y las tablas (como las del cerebro).
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute format('grant select, insert, update, delete on all tables in schema %I to service_role', '__ESQUEMA__');
    execute format('grant execute on function public.%I(text, integer) to service_role', '__ESQUEMA___movil_pc_codigo');
    execute format('grant execute on function public.%I(integer) to service_role', '__ESQUEMA___movil_pc_pendientes');
    execute format('grant execute on function public.%I(bigint, text, text, text) to service_role', '__ESQUEMA___movil_pc_responder');
    execute format('grant execute on function public.%I(text) to service_role', '__ESQUEMA___movil_pc_latido');
    execute format('grant execute on function public.%I() to service_role', '__ESQUEMA___movil_pc_dispositivos');
    execute format('grant execute on function public.%I(uuid) to service_role', '__ESQUEMA___movil_pc_revocar');
    execute format('grant execute on function public.%I(text, text, text, text) to service_role', '__ESQUEMA___movil_emparejar');
    execute format('grant execute on function public.%I(uuid, text, text, text) to service_role', '__ESQUEMA___movil_enviar');
    execute format('grant execute on function public.%I(uuid, text, bigint) to service_role', '__ESQUEMA___movil_recibir');
    execute format('grant execute on function public.%I(uuid, text) to service_role', '__ESQUEMA___movil_estado');
  end if;
end $$;

insert into __ESQUEMA__.meta (k, v) values ('version_movil', '1') on conflict (k) do update set v = excluded.v;

-- La Data API (PostgREST) recarga su caché para ver las funciones nuevas.
notify pgrst, 'reload schema';
