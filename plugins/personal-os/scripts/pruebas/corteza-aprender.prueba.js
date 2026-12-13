#!/usr/bin/env node
/**
 * Pruebas de control de corteza-aprender.js (CO-030): la normalización de las propuestas del sueño y que un
 * ajuste se SUME a la nota vigente en vez de reemplazarla. Trabaja en una carpeta temporal; no toca la corteza.
 *   node scripts/pruebas/corteza-aprender.prueba.js
 * Sale con código 1 si algún control falla.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require(path.join(__dirname, '..', 'corteza-aprender.js'));

let fallos = 0, total = 0;
const ver = (ok, que) => { total++; if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${que}`); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'corteza-prueba-'));
const dirP = path.join(dir, '_propuestas');
fs.mkdirSync(dirP);
const fm = (id, extra) => `---\nid: ${id}\ntitulo: "Titulo ${id}"\ntema: metodo\naplica_a: []\nnivel: duro\nprocedencia: inferida\nfuentes: ["bitácora 2026-12-01"]\nestado: propuesta\ncreado: 2026-12-01\n${extra}casos: 2\n---\n`;

// Nota vigente que se va a ampliar.
const vigente = `---\nid: CO-001\ntitulo: "Regla vieja"\ntema: metodo\naplica_a: []\nnivel: duro\nprocedencia: inferida\nfuentes: ["bitácora 2026-11-01"]\nestado: vigente\ncreado: 2026-11-01\ncasos: 1\n---\n**Regla.** TEXTO-VIGENTE que no se puede perder.\n\n**Por qué.** Motivo viejo.\n\n**Caso de origen.** (abstraído)\n- caso viejo\n\n**Cuándo no aplica.** Nunca.\n`;
fs.writeFileSync(path.join(dir, 'CO-001-vieja.md'), vigente);

// 1) Positivo: el formato que dejó el sueño el 13/12 (con CRLF).
const malo = (fm('CO-010', 'propone: ajustar CO-001\n') + '**Regla (se suma a CO-001).** LO-NUEVO del ajuste.\n\n**Por qué.** Porque sí.\n\n**Casos nuevos.** (abstraídos)\n- caso nuevo\n\n**Cuándo no aplica.** Nunca.\n').replace(/\n/g, '\r\n');
fs.writeFileSync(path.join(dirP, 'CO-010-ajuste.md'), malo);
// 2) Negativo: una nueva ya bien escrita no se toca.
const bueno = fm('CO-011', 'propone: agregar\n') + '**Regla.** Nueva.\n\n**Por qué.** X.\n\n**Caso de origen.** (abstraído)\n- c\n\n**Cuándo no aplica.** Nunca.\n';
fs.writeFileSync(path.join(dirP, 'CO-011-nueva.md'), bueno);
// 3) Variante «amplía» y «Ajuste propuesto».
fs.writeFileSync(path.join(dirP, 'CO-012-amplia.md'), fm('CO-012', 'propone: ajustar CO-001 (sube a duro)\n') + '**Regla (amplía CO-001).** Otro.\n\n**Por qué.** Y.\n\n**Caso nuevo.** (abstraído)\n- d\n');
fs.writeFileSync(path.join(dirP, 'CO-013-ajuste-propuesto.md'), fm('CO-013', 'propone: ajustar CO-001\n') + '**Ajuste propuesto.** Más.\n\n**Por qué.** Z.\n');
// 4) Archivo roto (sin frontmatter): no se toca ni rompe la corrida.
fs.writeFileSync(path.join(dirP, 'CO-014-roto.md'), 'sin encabezado\n');

const cambiadas = A.normalizar(dirP);
ver(cambiadas.includes('CO-010-ajuste.md'), 'normaliza «Regla (se suma a …)»');
ver(!cambiadas.includes('CO-011-nueva.md'), 'control: una propuesta ya en forma no se toca');
ver(!cambiadas.includes('CO-014-roto.md'), 'control: un archivo sin frontmatter no se toca');
const t10 = fs.readFileSync(path.join(dirP, 'CO-010-ajuste.md'), 'utf8');
ver(t10.includes('**Regla.** Se suma a CO-001: LO-NUEVO'), 'la regla queda «**Regla.** Se suma a CO-001: …»');
ver(t10.includes('**Caso de origen.**') && !t10.includes('Casos nuevos'), '«Casos nuevos» pasa a «Caso de origen»');
ver(/\najusta: CO-001\r?\n/.test(t10), 'suma «ajusta: CO-001» al frontmatter');
ver(t10.includes('\r\n') && !/[^\r]\n/.test(t10), 'respeta el fin de línea CRLF');
ver(fs.readFileSync(path.join(dirP, 'CO-012-amplia.md'), 'utf8').includes('**Regla.** Se suma a CO-001: Otro.'), 'normaliza «Regla (amplía …)»');
ver(fs.readFileSync(path.join(dirP, 'CO-013-ajuste-propuesto.md'), 'utf8').includes('**Regla.** Se suma a CO-001: Más.'), 'normaliza «Ajuste propuesto.»');
ver(A.normalizar(dirP).length === 0, 'idempotente: la segunda corrida no cambia nada');

// Aplicar el ajuste: la nota vigente conserva su regla y suma la nueva y el caso.
fs.unlinkSync(path.join(dirP, 'CO-012-amplia.md')); fs.unlinkSync(path.join(dirP, 'CO-013-ajuste-propuesto.md')); fs.unlinkSync(path.join(dirP, 'CO-014-roto.md'));
const r = A.decidir({ 'CO-010': 'aprender' }, { dir, fecha: '2026-12-13' });
const v = fs.readFileSync(path.join(dir, 'CO-001-vieja.md'), 'utf8');
ver(r.ok && /se suma a CO-001/.test(r.resultados[0].que), 'decidir trata el ajuste como agregado');
ver(v.includes('TEXTO-VIGENTE que no se puede perder.'), 'la regla vigente se conserva (no se reemplaza)');
ver(v.includes('LO-NUEVO del ajuste.') && v.includes('caso nuevo') && v.includes('caso viejo'), 'suma la regla nueva y el caso nuevo sin perder el viejo');
ver(fs.existsSync(path.join(dir, '_historial')) && fs.readdirSync(path.join(dir, '_historial')).length === 1, 'la versión anterior queda en _historial');

fs.rmSync(dir, { recursive: true, force: true });
console.log(fallos ? `\n${fallos} de ${total} controles fallan.` : `\nLos ${total} controles pasan.`);
process.exit(fallos ? 1 : 0);
