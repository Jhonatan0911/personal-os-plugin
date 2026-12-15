#!/usr/bin/env node
/*
 * Prueba de la versión única: la landing (encabezado, pie, meta description) y los README dicen la versión de
 * plugin.json, los conteos de la landing son los reales y el bloque de Novedades está al día con CHANGELOG.md.
 *
 * Usa scripts/estampar-version.js y scripts/generar-novedades.js de la raíz del repo. Si el plugin se corre fuera
 * del repo (instalado, sin index.html) la prueba se salta con aviso.
 *
 * Primero corre controles: un repo temporal en el que todo cuadra debe pasar y uno con una versión vieja en el
 * pie, un comando sin nombrar y un conteo equivocado debe fallar con esos tres motivos.
 *
 *   node pruebas/version-unica.prueba.js
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..', '..', '..');
const ESTAMPAR = path.join(RAIZ, 'scripts', 'estampar-version.js');
const NOVEDADES = path.join(RAIZ, 'scripts', 'generar-novedades.js');

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK   ' : 'FALLO'} ${msg}`); if (!cond) fallos++; };

if (!fs.existsSync(path.join(RAIZ, 'index.html')) || !fs.existsSync(ESTAMPAR)) {
  console.log('Versión única: se salta (no hay landing ni scripts de la raíz; el plugin corre fuera del repo).');
  process.exit(0);
}
const V = require(ESTAMPAR);
const N = require(NOVEDADES);

// ---------- Controles con un repo temporal ----------
function repoFalso(version, html, readme) {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-version-'));
  const pl = path.join(r, 'plugins', 'personal-os');
  for (const d of ['.claude-plugin', 'commands', 'agents', 'hooks', 'skills/uno']) fs.mkdirSync(path.join(pl, d), { recursive: true });
  fs.writeFileSync(path.join(pl, '.claude-plugin', 'plugin.json'), '﻿' + JSON.stringify({ name: 'personal-os', version }));
  fs.writeFileSync(path.join(pl, 'commands', 'brief.md'), '');
  fs.writeFileSync(path.join(pl, 'commands', 'vigia.md'), '');
  fs.writeFileSync(path.join(pl, 'agents', 'brief-jira.md'), '');
  fs.writeFileSync(path.join(pl, 'skills', 'uno', 'SKILL.md'), '');
  fs.writeFileSync(path.join(pl, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/verificar-ausencia.js"' }] }] } }));
  fs.writeFileSync(path.join(r, 'index.html'), html);
  fs.writeFileSync(path.join(r, 'README.md'), readme);
  return r;
}
const pagina = (pie, cmds, nCmd) => `<meta name="description" data-kz-version-attr="content" content="Versión 6.0.0.">
<p>v<span data-kz-version>6.0.0</span> · <span data-kz-conteo="comandos">${nCmd}</span> comandos</p>
${cmds} uno brief-jira verificar-ausencia.js
<footer>v<span data-kz-version>${pie}</span></footer>`;
try {
  const bueno = repoFalso('6.0.0', pagina('6.0.0', '<code>/brief</code><code>/vigia</code>', 2), '**Versión <!--kz:version-->6.0.0<!--/kz:version-->**');
  const rb = V.comprobar(bueno);
  ok(rb.fallos.length === 0, `control positivo: un repo que cuadra pasa (${rb.fallos.join('; ') || 'sin fallos'})`);
  const malo = repoFalso('6.0.0', pagina('5.3.3', '<code>/brief</code>', 3), '**Versión <!--kz:version-->4.11.1<!--/kz:version-->**');
  const rm = V.comprobar(malo).fallos.join('\n');
  ok(/«5\.3\.3» → 6\.0\.0/.test(rm), 'control negativo: detecta la versión vieja del pie');
  ok(/falta comando «\/vigia»/.test(rm), 'control negativo: detecta un comando que la landing no nombra');
  ok(/conteo comandos «3» → 2/.test(rm), 'control negativo: detecta un conteo equivocado');
  ok(/README\.md: «4\.11\.1» → 6\.0\.0/.test(rm), 'control negativo: detecta el README desalineado');
  for (const d of [bueno, malo]) fs.rmSync(d, { recursive: true, force: true });
} catch (e) { ok(false, 'controles: ' + e.message); }

// Control del generador de Novedades
const cl = '# Changelog\n\n## 2.0.0 · Segunda\n\n- **Uno:** algo `x.y`. Más detalle.\n\n## 1.0.0 · Primera\n\n- Nada.\n';
const lv = N.leerChangelog(cl);
ok(lv.length === 2 && lv[0].version === '2.0.0' && lv[0].vinetas.length === 1, 'novedades: lee versiones y viñetas del CHANGELOG');
ok(N.resumir('**Uno:** algo claro. Más detalle.') === '<b>Uno:</b> algo claro.', 'novedades: resume a la negrita y la primera frase');
ok(N.resumir(lv[0].vinetas[0]) === null, 'novedades: una frase con código no se publica (y una negrita de una palabra no basta sola)');
ok(N.resumir('**Marca nueva (`brand/`):** negro puro y texto claro.') === '<b>Marca nueva:</b> negro puro y texto claro.', 'novedades: quita los paréntesis técnicos');
ok(N.resumir('**Salud del sistema:** pantalla nueva y `GET /api/salud` (solo lectura).') === '<b>Salud del sistema:</b> pantalla nueva (solo lectura).', 'novedades: quita el endpoint sumado con «y»');
ok(N.resumir('**Botón nuevo en Aprendizaje:** lanza `sueno` de `config.json`.') === 'Botón nuevo en Aprendizaje.', 'novedades: sin cuerpo apto queda la etiqueta, sin negrita, si se entiende sola');
ok(N.resumir('**Uno:** ' + 'palabra '.repeat(60) + 'fin.') === null, 'novedades: una frase larga no se corta con «…»: se omite');
ok(N.resumir('Tom & Jerry.') === 'Tom &amp; Jerry.', 'novedades: escapa el HTML del CHANGELOG');
ok(N.lineas({ entrada: '', vinetas: Array(9).fill(0).map((_, i) => `Frase número ${i} completa.`) }).length === 5, 'novedades: como mucho 5 líneas por versión');
{
  // Una versión sin líneas publicables no queda solo con su título: va a «Versiones anteriores»
  const bl = N.generarBloque([
    { version: '2.0.0', titulo: 'Segunda', entrada: '', vinetas: ['Frase completa y clara.'] },
    { version: '1.0.0', titulo: 'Primera', entrada: '', vinetas: ['algo `x.y`'] },
  ]);
  const arts = bl.split('<article').slice(1);
  ok(arts.length === 2 && arts.every((a) => a.includes('<ul>')), 'novedades: ningún artículo queda solo con su título');
  ok(/Versiones anteriores[\s\S]*<span class="v">1\.0\.0<\/span> Primera\./.test(bl), 'novedades: la versión sin cuerpo va a «Versiones anteriores» con su número y título');
  const solo = N.generarBloque([{ version: '2.0.0', titulo: 'Segunda', entrada: '', vinetas: ['Frase completa y clara.'] }]);
  ok(!solo.includes('Versiones anteriores'), 'novedades: sin versiones vacías no aparece el grupo');
}

// ---------- El repo real ----------
const real = V.comprobar(RAIZ);
console.log(`Versión de plugin.json: ${real.version} · ${real.cnt.comandos} comandos, ${real.cnt.skills} skills, ${real.cnt.agentes} agentes, ${real.cnt.hooks} hooks`);
ok(real.fallos.length === 0, 'repo real: landing y README dicen la versión de plugin.json y los conteos reales' + (real.fallos.length ? '\n      ' + real.fallos.join('\n      ') : ''));
try {
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  const { html: nuevo } = N.construir(html, fs.readFileSync(path.join(RAIZ, 'CHANGELOG.md'), 'utf8'), N.POR_DEFECTO);
  ok(nuevo === html, 'repo real: Novedades al día con CHANGELOG.md (si no: node scripts/generar-novedades.js)');
  const bloque = html.slice(html.indexOf('<!--kz:novedades:inicio-->'), html.indexOf('<!--kz:novedades:fin-->'));
  ok(!/<code>|…|→/.test(bloque), 'repo real: Novedades sin código, sin frases cortadas con «…» y sin flechas');
  const ultima = N.leerChangelog(fs.readFileSync(path.join(RAIZ, 'CHANGELOG.md'), 'utf8'))[0];
  ok(ultima && ultima.version === real.version, `repo real: la última versión del CHANGELOG (${ultima && ultima.version}) es la de plugin.json`);
} catch (e) { ok(false, 'novedades: ' + e.message); }

console.log(fallos ? `\n${fallos} control(es) fallaron.` : '\nVersión única: todo en verde.');
process.exit(fallos ? 1 : 0);
