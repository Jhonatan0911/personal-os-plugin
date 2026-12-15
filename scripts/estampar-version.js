#!/usr/bin/env node
/*
 * Versión única de Korteza (auditoría H2, versiones inconsistentes).
 *
 * La única fuente es plugins/personal-os/.claude-plugin/plugin.json. Este script la estampa en los lugares
 * marcados de la landing y de los README, y de paso estampa los conteos reales (comandos, skills, agentes y hooks)
 * que salen de las carpetas del plugin.
 *
 * Marcas estables (no se borran al editar):
 *   - HTML, texto:     <span data-kz-version>5.3.3</span>
 *   - HTML, atributo:  cualquier etiqueta con data-kz-version-attr="content": se reemplaza el semver del atributo
 *   - Conteos (HTML):  <span data-kz-conteo="comandos|skills|agentes|hooks">14</span>
 *   - Markdown:        <!--kz:version-->5.3.3<!--/kz:version-->
 *
 * Uso (desde la raíz del repo):
 *   node scripts/estampar-version.js              estampa y dice qué cambió
 *   node scripts/estampar-version.js --comprobar  no escribe; sale con 1 si algo difiere (lo usa la prueba)
 */
'use strict';
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const PLUGIN = path.join(RAIZ, 'plugins', 'personal-os');
const SEMVER = /\d+\.\d+\.\d+/;

const ARCHIVOS = {
  landing: path.join(RAIZ, 'index.html'),
  readmes: [path.join(RAIZ, 'README.md'), path.join(PLUGIN, 'README.md')],
};

function versionDelPlugin(raiz = RAIZ) {
  const p = path.join(raiz, 'plugins', 'personal-os', '.claude-plugin', 'plugin.json');
  const v = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')).version;
  if (!/^\d+\.\d+\.\d+$/.test(String(v))) throw new Error(`plugin.json trae una versión inválida: ${v}`);
  return v;
}

/** Conteos reales de lo que instala el plugin. */
function conteos(raiz = RAIZ) {
  const pl = path.join(raiz, 'plugins', 'personal-os');
  const comandos = fs.readdirSync(path.join(pl, 'commands')).filter((f) => f.endsWith('.md'));
  const skills = fs.readdirSync(path.join(pl, 'skills'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(pl, 'skills', d.name, 'SKILL.md'))).map((d) => d.name);
  const agentes = fs.readdirSync(path.join(pl, 'agents')).filter((f) => f.endsWith('.md'));
  const hj = JSON.parse(fs.readFileSync(path.join(pl, 'hooks', 'hooks.json'), 'utf8').replace(/^﻿/, ''));
  const scripts = [];
  for (const grupos of Object.values(hj.hooks || {})) for (const g of grupos) for (const h of g.hooks || []) {
    const m = String(h.command || '').match(/scripts\/([\w.-]+\.js)/); if (m) scripts.push(m[1]);
  }
  return {
    comandos: comandos.length, skills: skills.length, agentes: agentes.length, hooks: scripts.length,
    nombres: { comandos: comandos.map((f) => '/' + f.replace(/\.md$/, '')), skills, agentes: agentes.map((f) => f.replace(/\.md$/, '')), hooks: [...new Set(scripts)] },
  };
}

/** Devuelve el texto estampado y la lista de cambios (lugar: antes → después). */
function estamparHtml(html, version, cnt) {
  const cambios = [];
  let out = html.replace(/(<[^>]*\bdata-kz-version\b(?!-)[^>]*>)([^<]*)(<)/g, (todo, abre, dentro, cierra) => {
    if (dentro !== version) cambios.push(`texto «${dentro}» → ${version}`);
    return abre + version + cierra;
  });
  out = out.replace(/<[^>]*\bdata-kz-version-attr="([\w-]+)"[^>]*>/g, (tag, attr) => {
    const re = new RegExp(`(${attr}="[^"]*?)(${SEMVER.source})`);
    const m = tag.match(re);
    if (!m) { cambios.push(`atributo ${attr} sin versión`); return tag; }
    if (m[2] !== version) cambios.push(`atributo ${attr} «${m[2]}» → ${version}`);
    return tag.replace(re, `$1${version}`);
  });
  out = out.replace(/(<[^>]*\bdata-kz-conteo="(\w+)"[^>]*>)([^<]*)(<)/g, (todo, abre, que, dentro, cierra) => {
    if (!(que in cnt)) { cambios.push(`conteo desconocido: ${que}`); return todo; }
    const n = String(cnt[que]);
    if (dentro !== n) cambios.push(`conteo ${que} «${dentro}» → ${n}`);
    return abre + n + cierra;
  });
  return { texto: out, cambios };
}

function estamparMd(md, version) {
  const cambios = [];
  const texto = md.replace(/(<!--kz:version-->)([^<]*)(<!--\/kz:version-->)/g, (todo, a, dentro, c) => {
    if (dentro !== version) cambios.push(`«${dentro}» → ${version}`);
    return a + version + c;
  });
  return { texto, cambios };
}

/**
 * Controles de la versión única. Devuelve la lista de fallos (vacía = todo cuadra).
 * Además de las marcas, comprueba que haya marcas en los lugares obligatorios y que cada comando, skill,
 * agente y script de hook del plugin aparezca nombrado en la landing.
 */
function comprobar(raiz = RAIZ) {
  const fallos = [];
  const version = versionDelPlugin(raiz);
  const cnt = conteos(raiz);
  const landing = path.join(raiz, 'index.html');
  const html = fs.readFileSync(landing, 'utf8');
  const r = estamparHtml(html, version, cnt);
  for (const c of r.cambios) fallos.push(`index.html: ${c}`);
  const marcasTexto = (html.match(/\bdata-kz-version(?!-)\b/g) || []).length;
  if (marcasTexto < 2) fallos.push(`index.html: se esperaban al menos 2 marcas data-kz-version (encabezado y pie); hay ${marcasTexto}`);
  if (!/<meta[^>]*name="description"[^>]*data-kz-version-attr="content"|<meta[^>]*data-kz-version-attr="content"[^>]*name="description"/.test(html)) fallos.push('index.html: la meta description no lleva data-kz-version-attr="content"');
  if (!/<footer[\s\S]*data-kz-version[\s\S]*<\/footer>/.test(html)) fallos.push('index.html: el pie no lleva la versión estampada');
  for (const que of ['comandos', 'skills', 'agentes', 'hooks']) {
    for (const nombre of cnt.nombres[que]) {
      const buscado = que === 'comandos' ? `<code>${nombre}</code>` : nombre;
      if (!html.includes(buscado)) fallos.push(`index.html: falta ${que.slice(0, -1)} «${nombre}» en la landing`);
    }
  }
  for (const f of [path.join(raiz, 'README.md'), path.join(raiz, 'plugins', 'personal-os', 'README.md')]) {
    if (!fs.existsSync(f)) continue;
    const md = fs.readFileSync(f, 'utf8');
    if (!/<!--kz:version-->/.test(md)) { fallos.push(`${path.relative(raiz, f)}: sin marca <!--kz:version-->`); continue; }
    for (const c of estamparMd(md, version).cambios) fallos.push(`${path.relative(raiz, f)}: ${c}`);
  }
  return { version, cnt, fallos };
}

function main() {
  const soloComprobar = process.argv.includes('--comprobar');
  if (soloComprobar) {
    const { version, fallos } = comprobar();
    if (fallos.length) { console.error(`Versión única (${version}): ${fallos.length} diferencia(s)`); for (const f of fallos) console.error('  - ' + f); process.exit(1); }
    console.log(`Versión única: todo dice ${version}.`);
    return;
  }
  const version = versionDelPlugin();
  const cnt = conteos();
  const html = fs.readFileSync(ARCHIVOS.landing, 'utf8');
  const r = estamparHtml(html, version, cnt);
  if (r.texto !== html) fs.writeFileSync(ARCHIVOS.landing, r.texto, 'utf8');
  console.log(`index.html: ${r.cambios.length ? r.cambios.join(' · ') : 'sin cambios'}`);
  for (const f of ARCHIVOS.readmes) {
    if (!fs.existsSync(f)) continue;
    const md = fs.readFileSync(f, 'utf8');
    const m = estamparMd(md, version);
    if (m.texto !== md) fs.writeFileSync(f, m.texto, 'utf8');
    console.log(`${path.relative(RAIZ, f)}: ${m.cambios.length ? m.cambios.join(' · ') : 'sin cambios'}`);
  }
  console.log(`Versión ${version} · ${cnt.comandos} comandos, ${cnt.skills} skills, ${cnt.agentes} agentes, ${cnt.hooks} hooks.`);
}

module.exports = { versionDelPlugin, conteos, estamparHtml, estamparMd, comprobar };
if (require.main === module) main();
