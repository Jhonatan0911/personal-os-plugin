#!/usr/bin/env node
/*
 * Marca sincronizada: la consola usa la misma marca que brand/ (tokens, korteza.css, red neuronal, logos, fuentes y
 * los bloques incrustados en consola.html). Primero corre dos controles sobre una copia temporal del repo:
 *   positivo: la copia recién sincronizada debe dar «igual»;
 *   negativo: con un token alterado en la copia de la consola y otro en el bloque incrustado, debe dar «difiere».
 * Después comprueba el repo real. Sin la carpeta brand/ (plugin instalado sin el repo), la prueba se salta y lo dice.
 *
 *   node marca-sincronizada.prueba.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const RAIZ = path.resolve(__dirname, '..', '..', '..', '..');
if (!fs.existsSync(path.join(RAIZ, 'brand', 'tokens.css'))) { console.log('SALTADA: no hay brand/ (se corre desde el repo del plugin).'); process.exit(0); }
const { sincronizar, copias } = require(path.join(RAIZ, 'scripts', 'sincronizar-marca.js'));

let fallos = 0;
const ok = (cond, txt) => { console.log(`${cond ? 'OK   ' : 'FALLO'}  ${txt}`); if (!cond) fallos++; };

// copia mínima del repo: brand/ completo y la carpeta de plantillas con lo que toca la sincronización
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-marca-'));
const PL = path.join('plugins', 'personal-os', 'plantillas');
fs.cpSync(path.join(RAIZ, 'brand'), path.join(TMP, 'brand'), { recursive: true });
fs.mkdirSync(path.join(TMP, PL), { recursive: true });
fs.copyFileSync(path.join(RAIZ, PL, 'consola.html'), path.join(TMP, PL, 'consola.html'));

try {
  sincronizar({ raiz: TMP, escribir: true });
  ok(sincronizar({ raiz: TMP }).length === 0, 'control positivo: la copia recién sincronizada queda igual a brand/');

  const tokens = path.join(TMP, PL, 'marca', 'tokens.css');
  fs.writeFileSync(tokens, fs.readFileSync(tokens, 'utf8').replace(/--kz-cyan:\s*#[0-9A-Fa-f]{6}/, '--kz-cyan: #123456'));
  const d1 = sincronizar({ raiz: TMP });
  ok(d1.some((d) => path.resolve(d.destino) === path.resolve(tokens)), 'control negativo: un token alterado en la copia se detecta');

  sincronizar({ raiz: TMP, escribir: true });
  const consola = path.join(TMP, PL, 'consola.html');
  const html = fs.readFileSync(consola, 'utf8');
  const i = html.indexOf('<!--kz-marca:estilos-->');
  const alterado = html.slice(0, i) + html.slice(i).replace(/--kz-cloud:\s*#[0-9A-Fa-f]{6}/, '--kz-cloud: #FFFFFF');
  ok(alterado !== html, 'control negativo: se pudo alterar el bloque incrustado');
  fs.writeFileSync(consola, alterado);
  ok(sincronizar({ raiz: TMP }).some((d) => path.resolve(d.destino) === path.resolve(consola)), 'control negativo: un cambio dentro del bloque incrustado se detecta');

  const huerfano = path.join(TMP, PL, 'marca', 'sobrante.css');
  sincronizar({ raiz: TMP, escribir: true });
  fs.writeFileSync(huerfano, '/* no viene de brand */');
  ok(sincronizar({ raiz: TMP }).some((d) => path.resolve(d.destino) === path.resolve(huerfano)), 'control negativo: un archivo en marca/ que no está en brand/ se detecta');
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

// el repo real
const reales = sincronizar({ raiz: RAIZ });
for (const d of reales) console.log(`       difiere: ${path.relative(RAIZ, d.destino)} (${d.motivo})`);
ok(reales.length === 0, `el repo: la consola tiene la marca de brand/ (${copias(RAIZ).length} copias y los bloques de consola.html)`);

console.log(fallos ? `\n${fallos} fallo(s).` : '\nTodo en verde.');
process.exit(fallos ? 1 : 0);
