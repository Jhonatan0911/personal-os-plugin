#!/usr/bin/env node
/*
 * Prueba CONTRA SUPABASE REAL del buzón del celular (4.29.0).
 *   node scripts/pruebas/movil.prueba.js
 * Solo corre si el equipo tiene en el almacén la cadena de Postgres (cerebro-supabase-pg), la URL
 * (cerebro-supabase-url) y la llave service_role (cerebro-supabase-service-role), más el venv con psycopg; si falta
 * algo, dice qué y sale con 0. Trabaja en un ESQUEMA DE PRUEBA aparte (cerebro_prueba_m<azar>) que crea y BORRA al
 * final, con llaves de prueba en memoria y mensajes inventados. Nada del estado real.
 * El celular se simula con el WebCrypto de Node; a falta de la clave publicable en la prueba, sus llamadas van con la
 * llave del PC: lo que se prueba es que las funciones exigen el token del dispositivo, y los permisos de anon se
 * comprueban aparte en el catálogo de Postgres.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const SCRIPTS = path.resolve(__dirname, '..');
const real = JSON.parse((() => { try { return fs.readFileSync(path.join(process.env.PERSONAL_OS_HOME || path.join(os.homedir(), '.claude', 'personal-os'), 'config.json'), 'utf8').replace(/^﻿/, ''); } catch (_) { return '{}'; } })());
const python = process.env.PERSONAL_OS_NUBE_PYTHON || ((real.cerebro || {}).nube || {}).python;
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-movil-real-'));
process.env.PERSONAL_OS_HOME = path.join(T, 'os-home');
fs.mkdirSync(process.env.PERSONAL_OS_HOME, { recursive: true });
fs.writeFileSync(path.join(process.env.PERSONAL_OS_HOME, 'config.json'), '{}');

const Cf = require(path.join(SCRIPTS, 'lib', 'cerebro-cifrado.js'));
const MC = require(path.join(SCRIPTS, 'lib', 'movil-cifrado.js'));
const M = require(path.join(SCRIPTS, 'cerebro-movil.js'));
const subtle = globalThis.crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u) => Buffer.from(u).toString('base64'), deB64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

let fallos = 0;
const v = (n, ok, d) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${n}${ok || !d ? '' : ' · ' + String(d).slice(0, 400)}`); };
const salir = (c) => { try { fs.rmSync(T, { recursive: true, force: true }); } catch (_) { /* Windows */ } process.exit(c); };

let falta = null;
if (!python || !fs.existsSync(python)) falta = 'el venv con psycopg (config.json → cerebro.nube.python)';
else for (const k of ['cerebro-supabase-pg', 'cerebro-supabase-url', 'cerebro-supabase-service-role']) {
  try { if (!Cf.leerSecreto(k)) { falta = `la cuenta ${k} en el almacén`; break; } } catch (e) { falta = `el almacén (${e.message})`; break; }
}
if (falta) { console.log(`OMITIDA: falta ${falta}. No es un fallo de la versión.`); salir(0); }

const ESQ = `cerebro_prueba_m${crypto.randomBytes(4).toString('hex')}`;
const op = (nombre, datos) => {
  const r = spawnSync(python, ['-I', path.join(SCRIPTS, 'cerebro-nube-pg.py'), '--op', nombre], { input: JSON.stringify(datos), encoding: 'utf8', timeout: 120000 });
  const j = JSON.parse(r.stdout || '{}');
  if (!j.ok) throw new Error(`${nombre}: ${j.error || r.stderr}`);
  return j;
};
const lanzaAsync = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };

(async () => {
  op('inicializar', { esquema: ESQ, dim: 8 });
  try {
    // PostgREST tarda un momento en ver las funciones nuevas (notify pgrst).
    const rpc = M.clienteSupabase(M.credenciales(), ESQ);
    for (let i = 0; i < 15; i++) { try { await rpc('pc_dispositivos', {}); break; } catch (e) { if (i === 14) throw e; await new Promise((r) => setTimeout(r, 2000)); } }

    // ---- permisos en el catálogo
    const p = op('movil_permisos', { esquema: ESQ });
    const fun = p.funciones, nombres = Object.keys(fun);
    const delCel = nombres.filter((f) => /_movil_(emparejar|enviar|recibir|estado)\(/.test(f));
    const delPc = nombres.filter((f) => /_movil_pc_/.test(f));
    v('catálogo: 4 funciones del celular y 6 del PC', delCel.length === 4 && delPc.length === 6, nombres.join(' | '));
    v('anon ejecuta solo las 4 del celular', delCel.every((f) => fun[f].anon) && delPc.every((f) => !fun[f].anon && !fun[f].authenticated), JSON.stringify(fun));
    v('nadie por PUBLIC ejecuta funciones del buzón', nombres.every((f) => !fun[f].public), JSON.stringify(fun));
    v('tablas del buzón: RLS activo y cerradas a anon/authenticated', Object.keys(p.tablas).length === 4 &&
      Object.values(p.tablas).every((t) => t.rls && !Object.values(t.roles_publicos).some(Boolean)), JSON.stringify(p.tablas));

    // ---- emparejar
    const pc = MC.parNuevo();
    const codigo = MC.codigoNuevo();
    await rpc('pc_codigo', { p_codigo_hash: MC.sha256hex(codigo), p_minutos: 5 });
    const par = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const pubCel = b64(new Uint8Array(await subtle.exportKey('raw', par.publicKey)));
    const token = crypto.randomBytes(32).toString('base64url');
    const ID = await rpc('emparejar', { p_codigo: codigo, p_nombre: 'celular de prueba', p_llave: pubCel, p_token: token });
    v('emparejar: devuelve el id del dispositivo', /^[0-9a-f-]{36}$/.test(ID), ID);
    const reuso = await lanzaAsync(() => rpc('emparejar', { p_codigo: codigo, p_nombre: 'x', p_llave: pubCel, p_token: token }));
    v('control: el código no sirve dos veces', /código inválido o vencido/.test(reuso || ''), reuso);

    // ---- el celular envía una pregunta y una nota
    const pcPub = await subtle.importKey('raw', deB64(pc.publica), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const bits = await subtle.deriveBits({ name: 'ECDH', public: pcPub }, par.privateKey, 256);
    const base = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    const kCel = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('personal-os-movil-v1'), info: enc.encode(ID) },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const ad = (dir) => enc.encode(`personal-os-movil|${ID}|${dir}`);
    const cifrar = async (o) => { const n = globalThis.crypto.getRandomValues(new Uint8Array(12));
      return { nonce: b64(n), cifrado: b64(new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: n, additionalData: ad('entrada') }, kCel, enc.encode(JSON.stringify(o))))) }; };
    const c1 = await cifrar({ t: 'pregunta', texto: 'PALABRA-SECRETA-DE-PRUEBA ¿en qué tabla?' });
    const id1 = await rpc('enviar', { p_dispositivo: ID, p_token: token, p_nonce: c1.nonce, p_cifrado: c1.cifrado });
    const c2 = await cifrar({ t: 'nota', texto: 'nota inventada' });
    await rpc('enviar', { p_dispositivo: ID, p_token: token, p_nonce: c2.nonce, p_cifrado: c2.cifrado });
    v('enviar: devuelve el id del mensaje', Number(id1) > 0, id1);
    const malToken = await lanzaAsync(() => rpc('enviar', { p_dispositivo: ID, p_token: 'otro-token', p_nonce: c1.nonce, p_cifrado: c1.cifrado }));
    v('control: con otro token no se envía', /no autorizado/.test(malToken || ''), malToken);
    const ajeno = await lanzaAsync(() => rpc('recibir', { p_dispositivo: crypto.randomUUID(), p_token: token, p_desde: 0 }));
    v('control: otro id de dispositivo con el mismo token no recibe', /no autorizado/.test(ajeno || ''), ajeno);

    // ---- el PC procesa (búsqueda y redacción falsas: se prueba el buzón, no el modelo)
    const D = path.join(T, 'estado');
    const r = await M.ciclo({ rpc, privada: pc.privada, forzarLatido: true, version: 'prueba',
      responderPregunta: async (q) => ({ texto: `Recibí: ${q.length} caracteres`, fuentes: ['Nota inventada'] }),
      guardarNota: (t) => M.guardarNota(t, { dir: D, ahora: { ymd: '2026-01-02', hm: '10:00' } }) });
    v('ciclo real: 2 procesados sin errores', r.procesados === 2 && r.errores === 0, JSON.stringify(r));
    v('ciclo real: la nota quedó en capturas', /nota inventada/.test(fs.readFileSync(path.join(D, 'capturas', '2026-01-02.md'), 'utf8')));

    // ---- el celular recibe
    const lista = await rpc('recibir', { p_dispositivo: ID, p_token: token, p_desde: 0 });
    const salidas = lista.filter((m) => m.direccion === 'salida');
    v('recibir: 2 entradas listas y 2 salidas', lista.filter((m) => m.direccion === 'entrada' && m.estado === 'listo').length === 2 && salidas.length === 2, JSON.stringify(lista.map((m) => [m.id, m.direccion, m.estado])));
    const resp = JSON.parse(dec.decode(await subtle.decrypt({ name: 'AES-GCM', iv: deB64(salidas[0].nonce), additionalData: ad('salida') }, kCel, deB64(salidas[0].cifrado))));
    v('recibir: el celular descifra la respuesta', resp.t === 'respuesta' && resp.fuentes[0] === 'Nota inventada', JSON.stringify(resp));
    const crudo = JSON.stringify(lista);
    v('la base nunca vio la pregunta en claro', !crudo.includes('PALABRA-SECRETA') && !Buffer.from(c1.cifrado, 'base64').toString('latin1').includes('PALABRA'));
    const est = await rpc('estado', { p_dispositivo: ID, p_token: token });
    v('estado: el celular ve el latido del PC', est && est.version === 'prueba' && Date.now() - Date.parse(est.pc_visto) < 5 * 60000, JSON.stringify(est));

    // ---- revocar
    v('revocar: devuelve verdadero', (await rpc('pc_revocar', { p_id: ID })) === true);
    const trasRevocar = await lanzaAsync(() => rpc('enviar', { p_dispositivo: ID, p_token: token, p_nonce: c1.nonce, p_cifrado: c1.cifrado }));
    v('control: revocado ya no envía', /no autorizado/.test(trasRevocar || ''), trasRevocar);
  } catch (e) {
    v('la prueba corre sin excepciones', false, e && e.stack);
  } finally {
    try { op('borrar_esquema', { esquema: ESQ }); v(`limpieza: esquema ${ESQ} y sus funciones borrados`, true); }
    catch (e) { v('limpieza: borrar el esquema de prueba', false, e.message); }
    try {
      const quedan = op('movil_permisos', { esquema: ESQ });
      v('limpieza: no quedan funciones públicas del esquema de prueba', Object.keys(quedan.funciones).length === 0, Object.keys(quedan.funciones).join(' | '));
    } catch (e) { v('limpieza: comprobar funciones', false, e.message); }
  }
  console.log(fallos ? `\n${fallos} control(es) fallan.` : '\nBuzón del celular contra Supabase real: todo funciona.');
  salir(fallos ? 1 : 0);
})();
