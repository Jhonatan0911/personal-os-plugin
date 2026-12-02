-- Personal OS · rollback del buzón del celular. Marcador: __ESQUEMA__. Idempotente.
-- Borra las funciones públicas y las tablas del buzón; el resto del cerebro no se toca.
drop function if exists public.__ESQUEMA___movil_emparejar(text, text, text, text);
drop function if exists public.__ESQUEMA___movil_enviar(uuid, text, text, text);
drop function if exists public.__ESQUEMA___movil_recibir(uuid, text, bigint);
drop function if exists public.__ESQUEMA___movil_estado(uuid, text);
drop function if exists public.__ESQUEMA___movil_pc_codigo(text, integer);
drop function if exists public.__ESQUEMA___movil_pc_pendientes(integer);
drop function if exists public.__ESQUEMA___movil_pc_responder(bigint, text, text, text);
drop function if exists public.__ESQUEMA___movil_pc_latido(text);
drop function if exists public.__ESQUEMA___movil_pc_dispositivos();
drop function if exists public.__ESQUEMA___movil_pc_revocar(uuid);
do $$ begin
  if exists (select 1 from pg_namespace where nspname = '__ESQUEMA__') then
    execute 'drop function if exists __ESQUEMA__.movil_validar(uuid, text)';
    execute 'drop table if exists __ESQUEMA__.movil_mensajes, __ESQUEMA__.movil_dispositivos, __ESQUEMA__.movil_codigos, __ESQUEMA__.movil_latido';
    if to_regclass('__ESQUEMA__.meta') is not null then execute 'delete from __ESQUEMA__.meta where k = ''version_movil'''; end if;
  end if;
end $$;
notify pgrst, 'reload schema';
