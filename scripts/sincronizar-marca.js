#!/usr/bin/env node
/*
 * Marca de la consola: copia desde brand/ lo que la consola necesita, para que la consola y el kit de marca
 * consuman la misma fuente y no se separen.
 *
 * Qué hace:
 *   1. Copia tal cual (misma estructura que brand/, para que las rutas relativas del kit sigan sirviendo):
 *        brand/tokens.css, brand/manual/korteza.css, brand/red-neuronal.js, los logos, el favicon y brand/fonts/*
 *        → plugins/personal-os/plantillas/marca/
 *      y brand/fonts/* también a plantillas/fuentes/ (la ruta que inyecta el servidor hoy).
 *   2. Incrusta en plantillas/consola.html, entre marcas estables, lo que la consola necesita aunque se abra como
 *      archivo o como demostración sin servidor:
 *        <!--kz-marca:favicon-->  el favicon en data: URI
 *        <!--kz-marca:estilos--> tokens.css + korteza.css (sin sus @import) en un <style>
 *        <!--kz-marca:isotipo--> el isotipo oscuro y el claro como <symbol> (kz-iso-oscuro, kz-iso-claro)
 *        <!--kz-marca:red-->     red-neuronal.js en un <script>
 *      Cada bloque cierra con su par <!--/kz-marca:…-->.
 *
 * Uso (desde la raíz del repo):
 *   node scripts/sincronizar-marca.js              copia, incrusta y dice qué cambió
 *   node scripts/sincronizar-marca.js --comprobar  no escribe; sale con 1 si algo difiere de brand/
 */
'use strict';
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');

const quitarBom = (s) => s.replace(/^﻿/, '');
const leerTexto = (p) => quitarBom(fs.readFileSync(p, 'utf8')).replace(/\r\n/g, '\n');

function rutas(raiz) {
  const brand = path.join(raiz, 'brand');
  const plantillas = path.join(raiz, 'plugins', 'personal-os', 'plantillas');
  return { brand, plantillas, marca: path.join(plantillas, 'marca'), fuentes: path.join(plantillas, 'fuentes'), consola: path.join(plantillas, 'consola.html') };
}

/** Pares [origen, destino] de lo que se copia byte a byte. */
function copias(raiz) {
  const r = rutas(raiz);
  const pares = [
    ['tokens.css', 'tokens.css'],
    ['manual/korteza.css', 'manual/korteza.css'],
    ['red-neuronal.js', 'red-neuronal.js'],
    ['logo-symbol.svg', 'logo-symbol.svg'],
    ['logo-symbol-light.svg', 'logo-symbol-light.svg'],
    ['logo-primary.svg', 'logo-primary.svg'],
    ['logo-monochrome.svg', 'logo-monochrome.svg'],
    ['favicon.svg', 'favicon.svg'],
  ].map(([o, d]) => [path.join(r.brand, o), path.join(r.marca, d)]);
  const dirFuentes = path.join(r.brand, 'fonts');
  if (fs.existsSync(dirFuentes)) {
    for (const f of fs.readdirSync(dirFuentes).sort()) {
      if (!/\.(woff2|css|txt)$/i.test(f)) continue;
      pares.push([path.join(dirFuentes, f), path.join(r.marca, 'fonts', f)]);
      pares.push([path.join(dirFuentes, f), path.join(r.fuentes, f)]);
    }
  }
  return pares;
}

/** El isotipo de un SVG del kit convertido en <symbol> con ids propios (dos símbolos conviven en la página). */
function simbolo(svg, id) {
  const sinRuido = svg.replace(/<\?xml[^>]*>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<title[\s\S]*?<\/title>/g, '');
  const m = /<svg\b([^>]*)>([\s\S]*)<\/svg>/.exec(sinRuido);
  if (!m) throw new Error(`el isotipo para ${id} no es un SVG legible`);
  const vb = (/viewBox="([^"]+)"/.exec(m[1]) || [])[1] || '0 0 1024 1024';
  const ids = [...m[2].matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]);
  let cuerpo = m[2];
  for (const viejo of ids) cuerpo = cuerpo.split(`id="${viejo}"`).join(`id="${id}-${viejo}"`).split(`url(#${viejo})`).join(`url(#${id}-${viejo})`);
  cuerpo = cuerpo.split('\n').map((l) => l.trim()).filter(Boolean).join('');
  return `<symbol id="${id}" viewBox="${vb}">${cuerpo}</symbol>`;
}

/** Los bloques que se incrustan en consola.html, calculados desde brand/. */
function bloques(raiz) {
  const r = rutas(raiz);
  const tokens = leerTexto(path.join(r.brand, 'tokens.css'));
  const korteza = leerTexto(path.join(r.brand, 'manual', 'korteza.css')).replace(/^@import[^;]*;\n?/gm, '');
  const red = leerTexto(path.join(r.brand, 'red-neuronal.js'));
  const fav = leerTexto(path.join(r.brand, 'favicon.svg')).replace(/<!--[\s\S]*?-->/g, '').split('\n').map((l) => l.trim()).filter(Boolean).join(' ');
  if (/<\/(style|script)/i.test(tokens + korteza + red)) throw new Error('el kit trae un cierre de </style> o </script> que rompería la consola');
  const favUri = 'data:image/svg+xml,' + fav.replace(/"/g, "'").replace(/[#%<>\n]/g, (c) => encodeURIComponent(c));
  return {
    favicon: `<link rel="icon" href="${favUri}">`,
    estilos: `<style id="kz-marca-css">\n/* Copia de brand/tokens.css y brand/manual/korteza.css: no se edita aquí; se regenera con scripts/sincronizar-marca.js */\n${tokens}\n${korteza}</style>`,
    isotipo: '<svg class="kz-iso-sprite" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden">'
      + simbolo(leerTexto(path.join(r.brand, 'logo-symbol.svg')), 'kz-iso-oscuro')
      + simbolo(leerTexto(path.join(r.brand, 'logo-symbol-light.svg')), 'kz-iso-claro') + '</svg>',
    red: `<script>/* Copia de brand/red-neuronal.js: se regenera con scripts/sincronizar-marca.js */\n${red}</script>`,
  };
}

/** consola.html con sus bloques puestos al día. Falla si falta alguna marca. */
function consolaIncrustada(html, b) {
  let out = html;
  for (const [nombre, contenido] of Object.entries(b)) {
    const re = new RegExp(`(<!--kz-marca:${nombre}-->)[\\s\\S]*?(<!--/kz-marca:${nombre}-->)`);
    if (!re.test(out)) throw new Error(`consola.html no tiene la marca <!--kz-marca:${nombre}--> … <!--/kz-marca:${nombre}-->`);
    out = out.replace(re, (_, a, z) => `${a}${contenido}${z}`);
  }
  return out;
}

/**
 * Compara (y si escribir, corrige) la copia contra brand/. Devuelve la lista de diferencias encontradas antes de
 * escribir: [{ destino, motivo }].
 */
function sincronizar({ raiz = RAIZ, escribir = false } = {}) {
  const r = rutas(raiz);
  if (!fs.existsSync(path.join(r.brand, 'tokens.css'))) throw new Error(`no hay kit de marca en ${r.brand}`);
  const difs = [];
  for (const [o, d] of copias(raiz)) {
    if (!fs.existsSync(o)) { difs.push({ destino: d, motivo: `falta el origen ${path.relative(raiz, o)}` }); continue; }
    const a = fs.readFileSync(o);
    const actual = fs.existsSync(d) ? fs.readFileSync(d) : null;
    if (!actual) difs.push({ destino: d, motivo: 'no existe la copia' });
    else if (!a.equals(actual)) difs.push({ destino: d, motivo: 'difiere de brand/' });
    else continue;
    if (escribir) { fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, a); }
  }
  // Copias huérfanas: algo en marca/ que ya no está en brand/ también es divergencia.
  const esperadas = new Set(copias(raiz).map(([, d]) => path.resolve(d)));
  const recorrer = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? recorrer(path.join(dir, e.name)) : [path.join(dir, e.name)])) : []);
  for (const f of recorrer(r.marca)) {
    if (esperadas.has(path.resolve(f))) continue;
    difs.push({ destino: f, motivo: 'sobra: no viene de brand/' });
    if (escribir) fs.rmSync(f);
  }
  const html = fs.readFileSync(r.consola, 'utf8');
  const nuevo = consolaIncrustada(html, bloques(raiz));
  if (nuevo !== html) {
    difs.push({ destino: r.consola, motivo: 'los bloques incrustados de la marca difieren de brand/' });
    if (escribir) fs.writeFileSync(r.consola, nuevo, 'utf8');
  }
  return difs;
}

module.exports = { sincronizar, bloques, consolaIncrustada, copias, simbolo };

if (require.main === module) {
  const comprobar = process.argv.includes('--comprobar');
  const iR = process.argv.indexOf('--raiz');
  const raiz = iR > 0 ? path.resolve(process.argv[iR + 1]) : RAIZ;
  try {
    const difs = sincronizar({ raiz, escribir: !comprobar });
    for (const d of difs) console.log(`${comprobar ? 'DIFIERE' : 'ACTUALIZADO'}  ${path.relative(raiz, d.destino)}  (${d.motivo})`);
    if (!difs.length) console.log('La marca de la consola está igual a brand/.');
    process.exit(comprobar && difs.length ? 1 : 0);
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(2);
  }
}
