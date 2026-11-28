#!/usr/bin/env node
/**
 * uso-limites.js — guarda el uso del plan (ventanas de 5 horas y de 7 días) para la pestaña «Uso de IA».
 *
 * Claude Code solo entrega ese dato en el JSON que le pasa a la línea de estado (`rate_limits.five_hour` y
 * `rate_limits.seven_day`, con `used_percentage` y `resets_at`; solo planes Pro, Max y Ultra, y después de la primera
 * respuesta de la sesión). Este script se pone COMO línea de estado envolviendo la que ya se tenga: anota el dato en
 * <os-home>/_uso/limites.json y le pasa el mismo JSON a la línea de estado original, cuya salida devuelve tal cual.
 *
 *   settings.json → "statusLine": { "type": "command", "command": "node <ruta>/uso-limites.js -- ccstatusline" }
 *
 * Sin nada después de `--` solo guarda el dato y no imprime nada. Nunca rompe la línea de estado: si algo falla al
 * guardar, igual llama a la original.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const HOME = process.env.PERSONAL_OS_HOME || path.join(require('os').homedir(), '.claude', 'personal-os');
const DESTINO = path.join(HOME, '_uso', 'limites.json');
const i = process.argv.indexOf('--');
const original = i >= 0 ? process.argv.slice(i + 1).join(' ').trim() : '';

let entrada = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { entrada += d; });
process.stdin.on('end', () => {
  entrada = entrada.replace(/^﻿/, '');   // CO-076: sin BOM, también para la línea de estado original
  try {
    const j = JSON.parse(entrada || '{}');
    // Testigo (CO-070): cuándo corrió por última vez y si Claude Code trajo el dato, para que la consola diga por qué falta.
    const testigo = path.join(path.dirname(DESTINO), 'linea-estado.json');
    let viejo = null; try { viejo = JSON.parse(fs.readFileSync(testigo, 'utf8')); } catch (_) { /* primera vez */ }
    const trae = Boolean(j.rate_limits && (j.rate_limits.seven_day || j.rate_limits.five_hour));
    if (!viejo || viejo.trae !== trae || Date.now() - viejo.ultima > 60 * 1000) {
      fs.mkdirSync(path.dirname(testigo), { recursive: true });
      fs.writeFileSync(testigo, JSON.stringify({ ultima: Date.now(), trae, version: j.version || null }, null, 2));
    }
    if (j.rate_limits && (j.rate_limits.seven_day || j.rate_limits.five_hour)) {
      const nuevo = JSON.stringify({ rate_limits: { five_hour: j.rate_limits.five_hour || null, seven_day: j.rate_limits.seven_day || null } });
      let previo = ''; try { previo = JSON.stringify({ rate_limits: JSON.parse(fs.readFileSync(DESTINO, 'utf8')).rate_limits }); } catch (_) { /* primera vez */ }
      if (nuevo !== previo || !fs.existsSync(DESTINO) || Date.now() - fs.statSync(DESTINO).mtimeMs > 10 * 60 * 1000) {
        fs.mkdirSync(path.dirname(DESTINO), { recursive: true });
        fs.writeFileSync(DESTINO, JSON.stringify({ leido: Date.now(), ...JSON.parse(nuevo) }, null, 2));
      }
    }
  } catch (_) { /* la línea de estado nunca se rompe por esto */ }
  if (!original) return;
  const p = spawn(original, { shell: true, stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
  p.on('error', () => process.exit(0));
  p.on('exit', (c) => process.exit(c || 0));
  p.stdin.end(entrada);
});
