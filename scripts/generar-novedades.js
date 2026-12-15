#!/usr/bin/env node
/*
 * Novedades de la landing generadas desde CHANGELOG.md (nunca a mano).
 *
 * Toma las últimas N versiones (por defecto 2) del CHANGELOG de la raíz y escribe su HTML entre las marcas
 *   <!--kz:novedades:inicio-->  …  <!--kz:novedades:fin-->
 * de index.html. Cada versión muestra su título (lo que va tras «·» en «## X.Y.Z · Título») y hasta 5 líneas en
 * lenguaje de usuario: la primera frase del párrafo de entrada y, por viñeta, su negrita y su primera frase.
 * Una frase con código, rutas, nombres de archivo, endpoints, opciones de línea de comandos o identificadores
 * técnicos no se publica: primero se le quitan los paréntesis técnicos y, si sigue sin ser apta, la viñeta queda
 * solo con su negrita (si dice algo por sí sola) o se omite. Nunca se corta una frase a la mitad. Una versión sin
 * ninguna línea publicable no se muestra solo con su título: va a «Versiones anteriores» con su número y título.
 *
 * Uso (desde la raíz del repo):
 *   node scripts/generar-novedades.js               regenera el bloque
 *   node scripts/generar-novedades.js --versiones 8 otra cantidad
 *   node scripts/generar-novedades.js --comprobar   no escribe; sale con 1 si el bloque no está al día
 */
'use strict';
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const CHANGELOG = path.join(RAIZ, 'CHANGELOG.md');
const LANDING = path.join(RAIZ, 'index.html');
const ENLACE = 'https://github.com/Jhonatan0911/personal-os-plugin/blob/main/CHANGELOG.md';
const INICIO = '<!--kz:novedades:inicio-->';
const FIN = '<!--kz:novedades:fin-->';
const POR_DEFECTO = 2;
const MAX_LINEAS = 5;
const MAX_FRASE = 220;
/** Viñetas que no le hablan a quien usa el plugin. */
const OMITIR = /^(pruebas?|demo|landing)$/i;

/** Lo que delata texto escrito para el sistema y no para la persona. */
const JERGA = new RegExp([
  '`',                                                     // código
  '\\b[\\w.-]+\\.(?:js|json|md|ya?ml|py|html|css|ps1|sln|jsonl|wav|mp4)\\b', // nombres de archivo
  '\\b(?:GET|POST|PUT|PATCH|DELETE)\\b',                     // endpoints
  '/api/', '(?:^|\\s)--\\w', '(?:^|\\s)~/', '<[a-z]',        // rutas y opciones
  '\\b[a-z]+[A-Z]\\w*', '\\b[A-Z][a-z]+[A-Z]\\w*',           // camelCase y PascalCase pegados
  '\\b\\w+_\\w+\\b',                                         // snake_case
  '\\b\\w+/\\w+',                                            // rutas
  '→', '›',
  '\\b(?:ISO|JWT|CRLF|LF|SQL|ssh|npm|dotnet|jest|NuGet|frontmatter|hook|hooks|worker|endpoint|token|scrypt|AES)\\b',
].join('|'));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Markdown mínimo a texto plano: quita negritas, cursivas y enlaces. */
const plano = (md) => md.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '').replace(/(^|\s)_([^_]+)_/g, '$1$2').trim();
const apta = (t) => !JERGA.test(t);

/** Primera frase: hasta un punto seguido de espacio y mayúscula, fuera de `código` y de paréntesis. */
function primeraFrase(t) {
  let enCodigo = false, par = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '`') enCodigo = !enCodigo;
    else if (!enCodigo && c === '(') par++;
    else if (!enCodigo && c === ')') par = Math.max(0, par - 1);
    else if (!enCodigo && !par && c === '.' && /\s/.test(t[i + 1] || '') && /[A-ZÁÉÍÓÚÑ«¿*`]/.test(t[i + 2] || '')) return t.slice(0, i + 1);
  }
  return t;
}

/** Quita los paréntesis que traen jerga y arregla los espacios que dejan. */
function sinParentesisTecnicos(t) {
  let antes;
  do { antes = t; t = t.replace(/\s*\(([^()]*)\)/g, (m, dentro) => (apta(dentro) ? m : '')); } while (t !== antes);
  return t.replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

/** Deja una frase publicable o null: sin jerga, completa y de largo razonable. */
function frasePublicable(md) {
  // «pantalla nueva y `GET /api/…`»: el código que solo se suma con «y»/«o» sale sin dañar la frase
  let f = sinParentesisTecnicos(primeraFrase(md.trim()).replace(/\s+(?:y|o)\s+`[^`]+`(?=[\s,.;:)]|$)/g, ''));
  if (!apta(f)) {
    // a veces la primera parte, hasta el punto y coma, sí es apta y es una oración completa
    const k = f.indexOf(';');
    if (k > 20) { const corta = f.slice(0, k).trim() + '.'; if (apta(corta)) f = corta; else return null; } else return null;
  }
  f = plano(f);
  if (f.length > MAX_FRASE) {
    const k = f.indexOf(';');
    if (k > 20 && k < MAX_FRASE) f = f.slice(0, k).trim() + '.'; else return null;
  }
  if (!/[.!?»)]$/.test(f)) f += '.';
  return f;
}

/** Una viñeta en lenguaje de usuario, o null si no tiene nada publicable. */
function resumir(vineta) {
  const t = vineta.trim();
  const m = t.match(/^\*\*([^*]+?)\*\*\s*([:.])?\s*([\s\S]*)$/);
  if (!m) { const f = frasePublicable(t); return f ? esc(f) : null; }
  const cabezaRaw = m[1].replace(/[:.]\s*$/, '').trim();
  const esEtiqueta = m[2] === ':' || /:\s*$/.test(m[1]);
  if (!esEtiqueta) {
    // la negrita es el comienzo de la oración: «**Brief, barrido y sueño** pasan por…»
    const f = frasePublicable(cabezaRaw + ' ' + m[3]);
    return f ? esc(f) : null;
  }
  const cabeza = plano(sinParentesisTecnicos(cabezaRaw));
  if (!cabeza || !apta(cabeza) || OMITIR.test(cabeza)) return null;
  const f = m[3] ? frasePublicable(m[3]) : null;
  if (f) return `<b>${esc(cabeza)}:</b> ${esc(f)}`;
  // sin cuerpo publicable, la etiqueta sola solo vale si se entiende por sí misma, y va sin negrita:
  // una viñeta entera en negrita no deja ver cuál es la palabra clave
  return cabeza.split(/\s+/).length >= 3 ? `${esc(cabeza)}.` : null;
}

/** Lee el CHANGELOG: [{ version, titulo, entrada, vinetas: [texto] }] en el orden del archivo. */
function leerChangelog(texto) {
  const out = [];
  let actual = null, vin = null;
  for (const linea of texto.replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n')) {
    const h = linea.match(/^##\s+(\d+\.\d+\.\d+)\s*(?:·|-|—)?\s*(.*)$/);
    if (h) { actual = { version: h[1], titulo: h[2].trim(), entrada: '', vinetas: [] }; out.push(actual); vin = null; continue; }
    if (!actual) continue;
    if (/^##\s/.test(linea)) { actual = null; continue; }
    const v = linea.match(/^[-*]\s+(.*)$/);
    if (v) { vin = v[1]; actual.vinetas.push(vin); continue; }
    if (vin !== null && /^\s+\S/.test(linea)) { actual.vinetas[actual.vinetas.length - 1] += ' ' + linea.trim(); continue; }
    if (!linea.trim()) { vin = null; continue; }
    if (!actual.vinetas.length && !actual.entrada) actual.entrada = linea.trim();
  }
  return out;
}

/** Las líneas publicables de una versión: la entrada (si es apta) y las viñetas, hasta MAX_LINEAS. */
function lineas(v) {
  const out = [];
  const entrada = v.entrada ? frasePublicable(v.entrada) : null;
  if (entrada) out.push(esc(entrada));
  for (const t of v.vinetas) {
    if (out.length >= MAX_LINEAS) break;
    const r = resumir(t);
    if (r && !out.includes(r)) out.push(r);
  }
  return out;
}

/**
 * Una versión nunca queda solo con su título: las que no tienen ninguna línea publicable se juntan al final en
 * «Versiones anteriores», una por línea con su número y su título, junto al enlace al CHANGELOG.
 */
function generarBloque(versiones) {
  const conCuerpo = [], sinCuerpo = [];
  for (const v of versiones) { const ls = lineas(v); (ls.length ? conCuerpo : sinCuerpo).push({ v, ls }); }
  const filas = conCuerpo.map(({ v, ls }) => [
    '    <article class="ld-chlog">',
    `      <h3><span class="v">${esc(v.version)}</span> ${esc(plano(v.titulo))}</h3>`,
    '      <ul>\n' + ls.map((l) => `        <li>${l}</li>`).join('\n') + '\n      </ul>',
    '    </article>',
  ].join('\n'));
  if (sinCuerpo.length) {
    const t = (v) => { const s = plano(v.titulo); return s ? (/[.!?»)]$/.test(s) ? s : s + '.') : ''; };
    filas.push([
      '    <article class="ld-chlog">',
      '      <h3>Versiones anteriores</h3>',
      '      <ul>\n' + sinCuerpo.map(({ v }) => `        <li><span class="v">${esc(v.version)}</span> ${esc(t(v))}</li>`).join('\n') + '\n      </ul>',
      '    </article>',
    ].join('\n'));
  }
  return [
    INICIO,
    '    <!-- Generado por scripts/generar-novedades.js desde CHANGELOG.md. No se edita a mano. -->',
    ...filas,
    `    <p class="ld-mas"><a class="kz-btn kz-btn--secondary" href="${ENLACE}">Ver todas las versiones en el CHANGELOG</a></p>`,
    FIN,
  ].join('\n');
}

function construir(html, changelog, n) {
  const i = html.indexOf(INICIO), f = html.indexOf(FIN);
  if (i < 0 || f < i) throw new Error('index.html no tiene las marcas <!--kz:novedades:inicio--> y <!--kz:novedades:fin-->');
  const versiones = leerChangelog(changelog).slice(0, n);
  if (!versiones.length) throw new Error('CHANGELOG.md no tiene versiones con el formato «## X.Y.Z · título»');
  return { html: html.slice(0, i) + generarBloque(versiones) + html.slice(f + FIN.length), versiones };
}

function main() {
  const args = process.argv.slice(2);
  const k = args.indexOf('--versiones');
  const n = k >= 0 ? Math.max(1, parseInt(args[k + 1], 10) || POR_DEFECTO) : POR_DEFECTO;
  const html = fs.readFileSync(LANDING, 'utf8');
  const { html: nuevo, versiones } = construir(html, fs.readFileSync(CHANGELOG, 'utf8'), n);
  if (args.includes('--comprobar')) {
    if (nuevo !== html) { console.error('Novedades: el bloque de index.html no está al día con CHANGELOG.md. Corre node scripts/generar-novedades.js'); process.exit(1); }
    console.log('Novedades: al día.');
    return;
  }
  if (nuevo !== html) fs.writeFileSync(LANDING, nuevo, 'utf8');
  console.log(`Novedades: ${versiones.map((v) => v.version).join(', ')}${nuevo === html ? ' (sin cambios)' : ''}`);
}

module.exports = { leerChangelog, resumir, frasePublicable, lineas, generarBloque, construir, JERGA, POR_DEFECTO };
if (require.main === module) main();
