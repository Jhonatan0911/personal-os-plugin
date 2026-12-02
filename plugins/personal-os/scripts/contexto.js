#!/usr/bin/env node
/*
 * Personal OS — TESTIGO DE CONTEXTO (4.19.0, plan «Cerebro real» fase 4).
 *
 * Casi todo el gasto de tokens es re-lectura: en cada petición el modelo vuelve a recibir el hilo entero. En la
 * medición de noviembre, el 80 % del consumo salió de sesiones de 300+ peticiones con unos 150 mil tokens por
 * petición (una llegó a 555 mil). Nadie lo ve mientras pasa. Este testigo lee de la transcripción cuántos tokens
 * entraron en la última petición (input + caché leída + caché creada) y, al cruzar un umbral, deja UNA línea con la
 * salida: checkpoint y /clear. Avisa una sola vez por umbral y por sesión.
 *
 * Umbrales: config.json → contexto = { aviso: 200000, fuerte: 400000, activo: true }.
 *   node contexto.js --transcripcion <ruta.jsonl>     # imprime el tamaño medido (diagnóstico)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./lib/comun.js');

/** Tokens de entrada de la última petición registrada en la transcripción (null si no se puede leer). */
function medir(transcripcion) {
  if (!transcripcion || !fs.existsSync(transcripcion)) return null;
  const tam = fs.statSync(transcripcion).size;
  const leer = Math.min(tam, 512 * 1024);   // solo la cola: la transcripción puede pesar decenas de MB
  const fd = fs.openSync(transcripcion, 'r');
  const buf = Buffer.alloc(leer);
  try { fs.readSync(fd, buf, 0, leer, tam - leer); } finally { fs.closeSync(fd); }
  const lineas = buf.toString('utf8').split('\n');
  for (let i = lineas.length - 1; i >= 0; i--) {
    if (!lineas[i].includes('"usage"')) continue;
    try {
      const u = (JSON.parse(lineas[i]).message || {}).usage;
      if (u) return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    } catch (_) { /* línea cortada al inicio de la cola */ }
  }
  return null;
}

const miles = (n) => `${Math.round(n / 1000)} mil`;

/** Línea para el hook de cada prompt, o '' si no toca avisar. Recuerda por sesión qué umbral ya avisó. */
function aviso(evento) {
  const cfg = Object.assign({ activo: true, aviso: 200000, fuerte: 400000 }, C.config().contexto || {});
  if (cfg.activo === false || !evento) return '';
  const n = medir(evento.transcript_path);
  if (!n) return '';
  const nivel = n >= cfg.fuerte ? 2 : n >= cfg.aviso ? 1 : 0;
  if (!nivel) return '';
  const sid = String(evento.session_id || 'sin-sesion').replace(/[^a-z0-9-]/gi, '').slice(0, 64);
  const dir = path.join(C.OS_HOME, '_contexto');
  const marca = path.join(dir, `${sid}.json`);
  const previo = (C.leerJson(marca, {}) || {}).nivel || 0;
  if (nivel <= previo) return '';
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(marca, JSON.stringify({ nivel, tokens: n, cuando: new Date().toISOString() })); } catch (_) { /* sin marca, puede repetir */ }
  return nivel === 2
    ? `📏 CONTEXTO: ${miles(n)} tokens por petición (más del doble de lo normal): cada mensaje vuelve a leer todo el hilo. ` +
      'Si se cerró un tramo o cambió el tema, ofrécele al usuario ahora el checkpoint y luego /clear (en el modal); lo pendiente queda en el handoff.'
    : `📏 Contexto: ${miles(n)} tokens por petición. Cuando cierre este tramo o cambie de tema, conviene checkpoint y /clear; ` +
      'mientras tanto, las lecturas grandes y los barridos van a subagentes que devuelven solo la conclusión.';
}

module.exports = { medir, aviso };

if (require.main === module) {
  const t = C.arg('--transcripcion', null);
  const n = medir(t);
  console.log(n === null ? 'No se pudo medir.' : `${n} tokens en la última petición (${miles(n)})`);
}
