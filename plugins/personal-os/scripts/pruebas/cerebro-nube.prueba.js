#!/usr/bin/env node
/*
 * Prueba CONTRA POSTGRES REAL (Supabase) del cerebro en la nube (plan 5.0, fase 2).
 *   node scripts/pruebas/cerebro-nube.prueba.js
 * Solo corre si este equipo tiene la cadena de conexión en el almacén de credenciales (cuenta cerebro-supabase-pg, o
 * PERSONAL_OS_NUBE_CREDENCIAL) y el venv con psycopg (config.json → cerebro.nube.python, o PERSONAL_OS_NUBE_PYTHON);
 * si falta algo, dice qué y sale con 0 (no es un fallo de la versión).
 * Trabaja en un ESQUEMA DE PRUEBA aparte (cerebro_prueba_<azar>) que crea y BORRA al final, con notas sintéticas en
 * carpetas temporales y una llave de prueba en memoria. Nada del estado real ni de la llave real.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const SCRIPTS = path.resolve(__dirname, '..');
const real = JSON.parse((() => { try { return fs.readFileSync(path.join(process.env.PERSONAL_OS_HOME || path.join(os.homedir(), '.claude', 'personal-os'), 'config.json'), 'utf8').replace(/^\uFEFF/, ''); } catch (_) { return '{}'; } })());
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-nube-'));
const HOME = path.join(T, 'os-home');
fs.mkdirSync(HOME, { recursive: true });
const cer = real.cerebro || {};
const python = process.env.PERSONAL_OS_NUBE_PYTHON || (cer.nube || {}).python;
const credencial = process.env.PERSONAL_OS_NUBE_CREDENCIAL || (cer.nube || {}).credencial || 'cerebro-supabase-pg';
// Solo las rutas del modelo de embeddings; lo demás de la configuración real no entra.
fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify({ cerebro: { embeddings: cer.embeddings || {} } }));
process.env.PERSONAL_OS_HOME = HOME;

const Cf = require(path.join(SCRIPTS, 'lib', 'cerebro-cifrado.js'));
const M = require(path.join(SCRIPTS, 'lib', 'cerebro-motores.js'));
const S = require(path.join(SCRIPTS, 'lib', 'cerebro-sync.js'));
const G = require(path.join(SCRIPTS, 'cerebro-grafo.js'));

let fallos = 0;
const v = (n, ok, d) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${n}${ok || !d ? '' : ' · ' + String(d).slice(0, 400)}`); };
const tiempos = [];
const medir = (nombre, f) => { const t0 = Date.now(); const r = f(); tiempos.push(`${nombre}: ${((Date.now() - t0) / 1000).toFixed(1)} s`); return r; };
const salir = (codigo) => { try { fs.rmSync(T, { recursive: true, force: true }); } catch (_) { /* Windows */ } process.exit(codigo); };

// ---- ¿se puede correr?
let falta = null;
if (!python || !fs.existsSync(python)) falta = 'el venv con psycopg (config.json → cerebro.nube.python)';
else if (!cer.embeddings || !cer.embeddings.python || !fs.existsSync(cer.embeddings.python)) falta = 'los embeddings (config.json → cerebro.embeddings.python)';
else { try { if (!Cf.leerSecreto(credencial)) falta = `la cadena de conexión en el almacén (cuenta ${credencial})`; } catch (e) { falta = `el almacén de credenciales (${e.message})`; } }
if (falta) { console.log(`OMITIDA: falta ${falta}. No es un fallo de la versión.`); salir(0); }

const ESQUEMA = `cerebro_prueba_${crypto.randomBytes(3).toString('hex')}`;
const motor = M.motorSupabase({ esquema: ESQUEMA, python, credencial });
const llave = Cf.llaveNuevaBytes();
const marca = crypto.randomBytes(4).toString('hex');

// 20 notas sintéticas de temas distintos (para que la búsqueda por significado tenga algo que distinguir).
const TEMAS = [
  ['Receta de arepas con queso', 'Las arepas se preparan con harina de maíz precocida, agua tibia y sal; se rellenan con queso.'],
  ['Mantenimiento de la bicicleta', 'Cada mes se lubrica la cadena y se revisa la presión de las llantas.'],
  ['Plan de estudio de guitarra', 'Practicar escalas pentatónicas veinte minutos al día y luego acordes con cejilla.'],
  ['Cuidado de las plantas del balcón', 'Los helechos se riegan dos veces por semana y no les debe dar sol directo.'],
  ['Viaje a la costa', 'Reservar el hotel cerca de la playa y llevar protector solar.'],
  ['Presupuesto del hogar', 'El arriendo, los servicios y el mercado se pagan la primera semana del mes.'],
  ['Rutina de ejercicio', 'Trotar treinta minutos lunes, miércoles y viernes, y estirar al terminar.'],
  ['Lista de libros por leer', 'Novelas de ciencia ficción y un ensayo sobre historia de la astronomía.'],
  ['Configuración del enrutador', 'Cambiar la contraseña del wifi y actualizar el firmware del router.'],
  ['Cumpleaños de la familia', 'Comprar la torta con anticipación y enviar las invitaciones una semana antes.'],
  ['Copia de seguridad de fotos', 'Las fotos se respaldan en un disco externo cada domingo.'],
  ['Aprender a cocinar pasta', 'La pasta se cocina en agua con sal hirviendo y se sirve al dente.'],
  ['Mudanza del apartamento', 'Empacar por habitaciones y etiquetar cada caja con su contenido.'],
  ['Vacunas de la mascota', 'El perro necesita el refuerzo anual de la vacuna contra la rabia.'],
  ['Huerta casera', 'Sembrar tomates y cilantro en materas con buen drenaje.'],
  ['Clases de inglés', 'Repasar vocabulario con tarjetas y conversar una hora los sábados.'],
  ['Revisión técnica del carro', 'La revisión técnico-mecánica vence en marzo; pedir cita con tiempo.'],
  ['Organización del escritorio', 'Un cajón para cables, otro para papeles y nada encima del teclado.'],
  ['Fotografía nocturna', 'Usar trípode, exposición larga e ISO bajo para fotografiar estrellas.'],
  ['Meditación por la mañana', 'Diez minutos de respiración consciente antes de revisar el celular.'],
];

const equipo = (nombre) => {
  const raiz = path.join(T, nombre, 'estado');
  fs.mkdirSync(raiz, { recursive: true });
  const e = { raices: { estado: raiz }, estado: S.nuevoEstado(nombre) };
  e.sync = (extra = {}) => S.sincronizar(Object.assign({ motor, raices: e.raices, estado: e.estado, llave, aplicar: true, embeber: M.embeber,
    leerNota: G.leerNota, saltar: S.SALTAR_SYNC, lote: 25, papelera: path.join(T, nombre, '_papelera') }, extra));
  e.p = (rel) => path.join(raiz, ...rel.split('/'));
  e.leer = (rel) => { try { return fs.readFileSync(e.p(rel), 'utf8'); } catch (_) { return null; } };
  e.escribir = (rel, t) => { fs.mkdirSync(path.dirname(e.p(rel)), { recursive: true }); fs.writeFileSync(e.p(rel), t); };
  return e;
};

let creado = false;
try {
  console.log(`Esquema de prueba: ${ESQUEMA} (se borra al final)`);
  const ping = medir('conectar (ping)', () => motor.ping());
  v('conecta a Postgres y pgvector está disponible', !!ping.postgres, JSON.stringify(ping));
  const ini = medir('inicializar', () => motor.inicializar());
  creado = true;
  v('inicializar crea el esquema con la dimensión real del modelo', ini.creado === true && ini.dim > 0, JSON.stringify(ini));
  const ini2 = motor.inicializar({ dim: ini.dim });
  v('inicializar es idempotente (la segunda vez no crea ni rompe)', ini2.creado === false, JSON.stringify(ini2));
  let otra = null;
  try { motor.inicializar({ dim: ini.dim + 1 }); } catch (e) { otra = e.message; }
  v('control: inicializar con otra dimensión se niega', /dimensiones/.test(otra || ''), otra);
  const per = motor.permisos();
  const tablas = Object.entries(per.tablas || {});
  v('seguridad: las 5 tablas tienen RLS activo', tablas.length === 5 && tablas.every(([, t]) => t.rls), JSON.stringify(per));
  v('seguridad: anon y authenticated no leen ni escriben ninguna tabla ni usan el esquema',
    tablas.every(([, t]) => Object.values(t.roles_publicos).every((x) => x === false)) && Object.values(per.uso_esquema || {}).every((x) => x === false), JSON.stringify(per));

  const A = equipo('equipo-a'); const B = equipo('equipo-b');
  TEMAS.forEach(([titulo, cuerpo], i) => A.escribir(`notas/N${String(i + 1).padStart(2, '0')}.md`,
    `---\ntipo: prueba\n---\n# ${titulo}\n${cuerpo}\nMarca en claro: CLARO-${i + 1}-${marca}. Ver [[N01]].\n`));
  let r = medir('subir 20 notas (A)', () => A.sync());
  v('A sube las 20 notas', r.subidas.length === 20 && r.fallos.length === 0, JSON.stringify(r.fallos));
  const est = motor.estado();
  v('en la base: 20 notas, sus trozos y la huella de la llave', est.notas === 20 && est.trozos >= 20 && est.meta.llave_huella === Cf.huellaLlave(llave), JSON.stringify(est).slice(0, 300));
  const rutas = TEMAS.map((_, i) => `estado/notas/N${String(i + 1).padStart(2, '0')}.md`);
  const crudo = motor.crudo(rutas);
  const enClaro = Object.entries(crudo).filter(([, c]) => c.includes(marca) || c.includes('CLARO-') || c.includes('arepas')
    || Buffer.from(c, 'base64').includes(Buffer.from(marca)) || Buffer.from(c, 'base64').includes(Buffer.from('Marca en claro')));
  v('en la base el contenido NO trae el texto en claro (ni en texto ni en sus bytes)', Object.keys(crudo).length === 20 && enClaro.length === 0, enClaro.map(([k]) => k).join(', '));
  v('control: lo guardado sí se descifra con la llave', Cf.descifrar(llave, crudo[rutas[0]], rutas[0]).toString('utf8').includes(`CLARO-1-${marca}`));

  const sig = medir('buscar por significado', () => motor.buscarSignificado('¿cómo se preparan las arepas?', { tope: 3 }));
  v('búsqueda por significado: la receta de arepas sale entre las 3 primeras', sig.some((x) => x.ruta === rutas[0]), JSON.stringify(sig));
  const sig2 = motor.buscarSignificado('respaldar las imágenes en un disco', { tope: 3 });
  v('búsqueda por significado: «respaldar imágenes» encuentra la copia de seguridad de fotos', sig2.some((x) => x.ruta === rutas[10]), JSON.stringify(sig2));
  const pal = motor.buscarPalabra('bicicleta', { tope: 5 });
  v('búsqueda por palabra (metadatos): el título encuentra su nota', pal.length === 1 && pal[0].ruta === rutas[1], JSON.stringify(pal));
  v('control: la búsqueda por palabra no ve el cuerpo cifrado', motor.buscarPalabra(marca, { tope: 5 }).length === 0);

  // segundo equipo
  r = B.sync({ aplicar: false });
  v('equipo B (simulación): vería 20 bajadas y no escribe', r.bajadas.length === 20 && !fs.existsSync(B.p('notas/N01.md')), JSON.stringify(r).slice(0, 300));
  r = medir('bajar 20 notas (B)', () => B.sync());
  v('equipo B baja las 20 notas idénticas', r.bajadas.length === 20 && rutas.every((x, i) => B.leer(`notas/N${String(i + 1).padStart(2, '0')}.md`) === A.leer(`notas/N${String(i + 1).padStart(2, '0')}.md`)), JSON.stringify(r.fallos));
  B.escribir('notas/N05.md', B.leer('notas/N05.md') + 'Editado en el equipo B.\n');
  r = medir('subir 1 cambio (B)', () => B.sync());
  v('B sube su edición', r.subidas.length === 1 && r.fallos.length === 0, JSON.stringify(r).slice(0, 300));
  r = medir('bajar 1 cambio (A)', () => A.sync());
  v('A recibe la edición de B', r.bajadas.length === 1 && A.leer('notas/N05.md').includes('Editado en el equipo B'), JSON.stringify(r).slice(0, 300));

  // conflicto
  A.escribir('notas/N07.md', A.leer('notas/N07.md') + 'Cambio de A.\n');
  B.escribir('notas/N07.md', B.leer('notas/N07.md') + 'Cambio de B.\n');
  B.sync();
  r = A.sync();
  const conf = fs.readdirSync(A.p('notas')).filter((n) => /^N07\.conflicto-equipo-b-/.test(n));
  v('conflicto: A conserva lo suyo, la versión de B queda al lado y se lista', A.leer('notas/N07.md').includes('Cambio de A') && !A.leer('notas/N07.md').includes('Cambio de B')
    && conf.length === 1 && fs.readFileSync(A.p(`notas/${conf[0]}`), 'utf8').includes('Cambio de B') && r.conflictos.length === 1, JSON.stringify(r.conflictos));
  v('conflicto: en la base sigue la versión de B (A no la pisó)', Cf.descifrar(llave, motor.crudo([rutas[6]])[rutas[6]], rutas[6]).toString('utf8').includes('Cambio de B'));

  // borrado marcado
  fs.unlinkSync(A.p('notas/N20.md'));
  r = A.sync();
  v('borrado: A marca la nota como borrada en la base', r.borrados_subidos.length === 1 && motor.estado().borradas === 1, JSON.stringify(r).slice(0, 300));
  r = B.sync();
  v('borrado: B no la borra sin confirmar; la lista como pendiente', B.leer('notas/N20.md') !== null && r.borrados_remotos.length === 1, JSON.stringify(r.borrados_remotos));
  const disp = motor.estado().dispositivos || [];
  v('la base registra los dos equipos con su marca', disp.length === 2 && disp.every((d) => d.marca > 0), JSON.stringify(disp));
} catch (e) {
  v('la prueba corre sin excepciones', false, e && e.stack);
} finally {
  if (creado) {
    try { motor.borrarEsquema(); v('el esquema de prueba se borró', motor.estado().existe === false); } catch (e) { v('el esquema de prueba se borró', false, e.message); }
  }
  console.log('\nTiempos:\n  ' + tiempos.join('\n  '));
  console.log(fallos ? `\n${fallos} control(es) fallan.` : '\nCerebro en la nube contra Postgres real: todo funciona.');
  salir(fallos ? 1 : 0);
}
