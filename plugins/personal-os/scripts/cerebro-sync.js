#!/usr/bin/env node
/*
 * Personal OS — atajo de la sincronización del cerebro con la nube (plan 5.0, fase 2).
 *   node cerebro-sync.js                         # simula: dice qué subiría, qué bajaría y qué chocaría
 *   node cerebro-sync.js --aplicar               # lo hace (nunca pisa: los choques quedan en .conflicto-…)
 *   node cerebro-sync.js --aplicar --confirmar-borrados   # además mueve a la papelera lo borrado en otro equipo
 * Es lo mismo que `node cerebro-nube.js --sync …`; la explicación completa está allí y en lib/cerebro-sync.js.
 */
'use strict';
if (!process.argv.includes('--sync')) process.argv.push('--sync');
const { main } = require('./cerebro-nube.js');
try { process.exit(main()); } catch (e) {
  console.error(`cerebro-sync: ${e && e.message}`);
  process.exit(1);
}
