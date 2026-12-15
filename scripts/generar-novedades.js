#!/usr/bin/env node
/*
 * Novedades de la landing generadas desde CHANGELOG.md (decisión 8 de Korteza 6: nunca más a mano).
 *
 * Toma las últimas N versiones (por defecto 6) del CHANGELOG de la raíz y escribe su HTML entre las marcas
 *   <!--kz:novedades:inicio-->  …  <!--kz:novedades:fin-->
 * de index.html. Cada versión muestra su título y cada viñeta resumida (su negrita inicial y la primera frase).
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
const MAX_VINETA = 260;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Markdown en línea mínimo: `código`, **negrita** y [texto](enlace) → texto. Escapa todo lo demás. */
function enLinea(md) {
  // La negrita puede envolver `código`: los ** se alternan fuera del código y la etiqueta queda balanceada.
  let abierta = false;
  const html = md.split(/(`[^`]*`)/).map((p) => {
    if (/^`[^`]*`$/.test(p)) return '<code>' + esc(p.slice(1, -1)) + '</code>';
    return esc(p.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')).replace(/\*\*/g, () => { abierta = !abierta; return abierta ? '<b>' : '</b>'; });
  }).join('');
  return abierta ? html + '</b>' : html;
}

/** Recorta una viñeta a su negrita inicial más la primera frase, sin cortar un `código` ni una **negrita**. */
function resumir(texto) {
  let t = texto.trim();
  const m = t.match(/^(\*\*[^*]+\*\*[:.]?\s*)([\s\S]*)$/);
  const cabeza = m ? m[1] : '', resto = m ? m[2] : t;
  // primera frase: hasta un punto seguido de espacio y mayúscula/«, fuera de `código`
  let corte = -1, enCodigo = false;
  for (let i = 0; i < resto.length; i++) {
    const c = resto[i];
    if (c === '`') enCodigo = !enCodigo;
    if (!enCodigo && c === '.' && /\s/.test(resto[i + 1] || '') && /[A-ZÁÉÍÓÚÑ«(¿`]/.test(resto[i + 2] || '')) { corte = i + 1; break; }
  }
  let frase = corte > 0 ? resto.slice(0, corte) : resto;
  if ((cabeza + frase).length > MAX_VINETA) {
    let lim = Math.max(40, MAX_VINETA - cabeza.length);
    let s = frase.slice(0, lim);
    if ((s.match(/`/g) || []).length % 2) s = s.slice(0, s.lastIndexOf('`'));
    if ((s.match(/\*\*/g) || []).length % 2) s = s.slice(0, s.lastIndexOf('**'));
    frase = s.replace(/[\s,;:(–-]+\S*$/, '') + '…';
  }
  return cabeza + frase;
}

/** Lee el CHANGELOG: [{ version, titulo, vinetas: [texto] }] en el orden del archivo. */
function leerChangelog(texto) {
  const out = [];
  let actual = null, vin = null;
  for (const linea of texto.replace(/\r\n/g, '\n').split('\n')) {
    const h = linea.match(/^##\s+(\d+\.\d+\.\d+)\s*(?:·|-|—)?\s*(.*)$/);
    if (h) { actual = { version: h[1], titulo: h[2].trim(), vinetas: [] }; out.push(actual); vin = null; continue; }
    if (!actual) continue;
    if (/^##\s/.test(linea)) { actual = null; continue; }
    const v = linea.match(/^[-*]\s+(.*)$/);
    if (v) { vin = v[1]; actual.vinetas.push(vin); continue; }
    if (vin !== null && /^\s+\S/.test(linea)) { actual.vinetas[actual.vinetas.length - 1] += ' ' + linea.trim(); continue; }
    if (!linea.trim()) vin = null;
  }
  return out;
}

function generarBloque(versiones) {
  const filas = versiones.map((v) => [
    '    <article class="ld-chlog">',
    `      <h3><span class="v">${esc(v.version)}</span> ${enLinea(v.titulo)}</h3>`,
    v.vinetas.length ? '      <ul>\n' + v.vinetas.map((t) => `        <li>${enLinea(resumir(t))}</li>`).join('\n') + '\n      </ul>' : '',
    '    </article>',
  ].filter(Boolean).join('\n'));
  return [
    INICIO,
    '    <!-- Generado por scripts/generar-novedades.js desde CHANGELOG.md. No se edita a mano. -->',
    ...filas,
    `    <p class="ld-cap"><a href="${ENLACE}">Ver todas las versiones en el CHANGELOG →</a></p>`,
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
  const n = k >= 0 ? Math.max(1, parseInt(args[k + 1], 10) || 6) : 6;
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

module.exports = { leerChangelog, resumir, enLinea, generarBloque, construir };
if (require.main === module) main();
