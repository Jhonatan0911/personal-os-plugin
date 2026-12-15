#!/usr/bin/env node
/*
 * Genera la consola de DEMOSTRACIÓN de la landing con el build REAL del plugin y datos ficticios.
 *
 * No hay una consola «de mentira»: se arma un estado y una corteza de ejemplo en una carpeta temporal,
 * se corre scripts/build-consola.js contra ellos y se copia el resultado a demo/. Así la landing muestra
 * exactamente lo que el usuario ve con /consola, sin un solo dato real.
 *
 *   node demo/generar.js        → demo/consola.html + demo/_datos/datos.js
 *   node demo/generar.js --salida <carpeta>  → la misma demo en otra carpeta (capturas y pruebas)
 *   node demo/generar.js --salida <carpeta> --conservar  → además deja el estado de ejemplo para el servidor y un
 *     perfil de usuario de ejemplo (USERPROFILE/HOME) para que Agentes y Uso de IA no lean el ~/.claude real
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const RAIZ = path.resolve(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-demo-'));
const HOME = path.join(TMP, 'home'), EST = path.join(TMP, 'estado'), CO = path.join(TMP, 'conocimiento');
for (const d of [HOME, EST, CO, path.join(CO, '_propuestas'), path.join(CO, '_historial'), path.join(EST, 'config'),
  path.join(EST, 'riesgos'), path.join(EST, 'compromisos'), path.join(EST, 'alcances'), path.join(EST, 'bitacora'), path.join(EST, '_datos')]) {
  fs.mkdirSync(d, { recursive: true });
}
const pad = (n) => String(n).padStart(2, '0');
const d = new Date(); const HOY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const masDias = (n) => { const x = new Date(d); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const w = (p, t) => fs.writeFileSync(p, t, 'utf8');

// ---------- configuración y control
w(path.join(HOME, 'config.json'), JSON.stringify({
  stateDir: EST,
  ambitos: { carpetas: { laboral: ['C:/Empresa'], personal: ['C:/Personal'], universidad: ['C:/Personal/U'] } },
  conocimiento: { dir: CO },
}, null, 2));
w(path.join(HOME, 'nucleo-empresa.md'), '# Núcleo de ejemplo\n');
fs.copyFileSync(path.join(RAIZ, 'plugins/personal-os/plantillas/consola-layout.json'), path.join(EST, 'config', 'consola-layout.json'));
w(path.join(EST, '_datos', 'prioridad.json'), JSON.stringify({
  laboral: { v: 'A-001 · entrega de reportes', note: 'vence en 4 días hábiles' },
  ambas: { v: 'A-001 · entrega de reportes', note: 'vence en 4 días hábiles' },
  personal: { v: 'Curso · módulo 2', note: 'examen el viernes' },
}));

// ---------- estado de ejemplo (mapa, tarjetas, bitácora)
const nota = (dir, id, fm, cuerpo) => w(path.join(EST, dir, `${id}.md`),
  `---\nid: ${id}\n${Object.entries(fm).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n# ${fm.titulo || id}\n\n${cuerpo}\n`);
nota('riesgos', 'R-01', { titulo: 'Alcance ampliado sin mover la fecha', proyecto: 'Cliente A', nivel: 3, estado: 'abierto' }, 'Entraron dos puntos nuevos y la fecha sigue igual.');
nota('riesgos', 'R-02', { titulo: 'Dependencia externa sin confirmar', proyecto: 'Cliente B', nivel: 2, estado: 'abierto' }, 'La API del tercero no tiene ambiente de pruebas.');
nota('riesgos', 'R-03', { titulo: 'Documentación del módulo atrasada', proyecto: 'PROY', nivel: 1, estado: 'abierto' }, 'Dos semanas sin actualizar.');
nota('riesgos', 'R-04', { titulo: 'Prueba de carga pendiente', proyecto: 'Cliente A', nivel: 2, estado: 'abierto' }, 'Sin fecha acordada con infraestructura.');
nota('compromisos', 'C-01', { titulo: 'Certificación del cliente', proyecto: 'Cliente B', fecha_limite: masDias(-2), estado: 'abierto_en_espera_de_tercero', direccion: 'tercero' }, 'Pedida hace 11 días.');
nota('compromisos', 'C-02', { titulo: 'Enviar acta firmada', proyecto: 'Cliente A', fecha_limite: masDias(3), estado: 'abierto' }, 'Acta de la sesión de validación.');
nota('compromisos', 'C-03', { titulo: 'Entregar el taller del módulo 2', proyecto: 'curso', fecha_limite: masDias(4), estado: 'abierto' }, 'Taller práctico.');
nota('compromisos', 'C-04', { titulo: 'Publicar la versión del proyecto personal', proyecto: 'proyecto-lado', fecha_limite: 'null', estado: 'abierto' }, 'Sin fecha todavía.');
nota('alcances', 'A-001', { titulo: 'Ajustes del módulo de reportes (10 puntos)', cliente: 'Cliente A', fecha_entrega: masDias(6), estado: 'activo', puntos_sin_responsable: 1 }, 'Diez puntos prometidos con fecha.');
// Las horas de la bitácora se cuentan hacia atrás desde la hora de generación: ninguna queda después del
// «hasta las …» de la consola. Antes de las 10:00 se usan horas de la madrugada, siempre del mismo día.
const hhmm = (min) => { const m = Math.max(0, min); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const AHORA_MIN = (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
const DESDE_MIN = AHORA_MIN > 600 ? 480 : 0;   // desde las 08:00 si ya pasaron las 10:00; si no, desde medianoche
const hace = (min) => hhmm(Math.round(DESDE_MIN + (AHORA_MIN - 5 - DESDE_MIN) * (1 - min / 600)));   // reparte las entradas hasta ahora
w(path.join(EST, 'bitacora', `${HOY}.md`), [
  `## ${hace(560)}`, '- **OS:** Brief del día: #1 = entrega de reportes de Cliente A', `## ${hace(420)}`,
  '- **OS:** Reporte de pagos: el total pasó a una función; el modelo solo redacta', `## ${hace(300)}`,
  '- **OS:** Curso: repaso del módulo 2 con ejercicios', `## ${hace(160)}`, '- **OS:** Revisión de PR contra sus criterios de aceptación',
  `## ${hace(20)}`, '- **OS:** El repaso semanal propuso 3 lecciones nuevas', ''].join('\n'));

// ---------- corteza de ejemplo
let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
const T = {
  metodo: ['Lo que el código puede calcular no se le pregunta al modelo', 'Se verifica el artefacto, no el exit code', 'Antes de construir, nombrar la herramienta que ya existe',
    'No afirmar que algo no existe sin buscar en todas las fuentes', 'Un síntoma en el destino no prueba dónde está la causa', 'Una cifra se lee en su fuente',
    'Lo que puede fallar en silencio lleva testigo', 'Una instrucción ambigua e irreversible se confirma antes', 'Un error repetible se corrige en el mecanismo',
    'Un documento declara su lector y su propósito', 'Lo que ya existe se lee o se reutiliza, no se copia', 'Se integra contra el contrato real'],
  arquitectura: ['Las dependencias apuntan al dominio', 'Reglas de negocio fuera de los controladores', 'Dependencias por constructor, como interfaz',
    'Servicios externos detrás de una interfaz propia', 'Integraciones externas con reintentos y tiempo límite*'],
  backend: ['Errores manejados en un solo punto', 'Logs sin datos personales ni secretos', 'Una homologación cruza por identificador estable*', 'Una hoja generada se verifica como la verá quien la recibe*'],
  frontend: ['Librerías de UI de terceros detrás de wrappers propios', 'Un solo punto de acceso HTTP', 'Tipado estricto, sin any', 'Nada se guarda hasta el botón Guardar*', 'Una vista de planeación solo afirma lo que dicen sus datos'],
  seguridad: ['Consultas siempre parametrizadas', 'Los secretos nunca van en el código', 'Nunca datos reales de personas en pruebas', 'Las personas se identifican por su cuenta, no por su nombre', 'Permisos verificados en el servidor, no en la pantalla'],
  bd: ['Instantes con zona; fechas de calendario sin hora', 'Scripts idempotentes con su reversa', 'Un script, un objeto, un cambio', 'Antes de migrar, se compara contra lo que corre',
    'Una regla sobre datos se apoya en su distribución medida*', 'Tablas vivas e históricas separadas por su frontera'],
  pruebas: ['Un verificador se prueba con casos de control', 'Un PR se juzga contra sus criterios de aceptación'],
  entorno: ['Lo que escriben otros se normaliza; lo ilegible se denuncia', 'En Windows, los builds van por PowerShell*', 'Rutas de servicio entre comillas'],
  git: ['Antes de documentar un repositorio, primero fetch', 'Operaciones sobre repos ajenos: simuladas y respaldadas', 'En trabajo paralelo, push por subtarea*'],
};
const GLOBS = { arquitectura: '["**/*.cs", "**/*.ts"]', backend: '["**/*.cs", "**/*.py"]', frontend: '["**/*.ts", "**/*.html"]', seguridad: '["**/*.cs", "**/*.ts", "**/*.py"]',
  bd: '["**/*.sql"]', pruebas: '["**/*.spec.ts", "**/*Tests.cs"]', entorno: '["**/*.ps1", "**/*.js"]', git: '["**/.gitignore"]', metodo: '[]' };
let n = 1; const ids = [];
for (const [tema, lista] of Object.entries(T)) for (const t of lista) { ids.push({ id: `CO-${String(n).padStart(3, '0')}`, tema, t }); n++; }
const escribirNota = (dir, x, estado) => {
  const crit = x.t.endsWith('*'), titulo = x.t.replace(/\*$/, '');
  const enl = [...new Set([0, 1, 2].map(() => ids[Math.floor(rnd() * ids.length)].id))].filter((e) => e !== x.id).slice(0, 1 + Math.floor(rnd() * 3));
  w(path.join(dir, `${x.id}.md`), `---\nid: ${x.id}\ntitulo: "${titulo}"\ntema: ${x.tema}\naplica_a: ${GLOBS[x.tema]}\nnivel: ${crit ? 'criterio' : 'duro'}\n`
    + `procedencia: confirmada\nfuentes: ["bitácora de ejemplo"]\nestado: ${estado}\ncreado: ${HOY}\ncasos: ${2 + Math.floor(rnd() * 6)}\n---\n`
    + `**Regla.** ${titulo}. (Lección de ejemplo de la demostración: en tu corteza aquí va tu regla completa, accionable y verificable.)\n\n`
    + `**Por qué.** Cada lección nace de casos reales de tu bitácora; el porqué es lo que permite aplicarla bien en otro contexto.\n\n`
    + `**Cuándo no aplica.** Las excepciones también se anotan, para no aplicarla a ciegas.\n\n**Ver también.** ${enl.map((e) => `[[${e}]]`).join(' ')}\n`);
};
ids.forEach((x) => escribirNota(CO, x, 'vigente'));
['CO-003', 'CO-014', 'CO-031'].forEach((id) => w(path.join(CO, '_historial', `${id}.anterior.md`), 'versión anterior\n'));
[{ id: 'CO-101', tema: 'entorno', t: 'Una exclusión que no coincide aborta' }, { id: 'CO-102', tema: 'metodo', t: 'Lo capturado que no llegó se denuncia' },
  { id: 'CO-103', tema: 'git', t: 'Commit por nombre de archivo con sesiones en paralelo' }].forEach((x) => escribirNota(path.join(CO, '_propuestas'), x, 'propuesta'));
for (let s = 30; s <= 47; s++) w(path.join(EST, 'bitacora', `resumen-${d.getFullYear()}-W${s}.md`), '# resumen\n');

// ---------- build real y copia a demo/
execFileSync(process.execPath, [path.join(RAIZ, 'plugins/personal-os/scripts/build-consola.js'), '--config-dir', path.join(EST, 'config')],
  { env: { ...process.env, PERSONAL_OS_HOME: HOME }, stdio: 'inherit' });
const iS = process.argv.indexOf('--salida');
const OUT = iS > 0 ? path.resolve(process.argv[iS + 1]) : __dirname;   // --salida <carpeta>: copia de prueba sin tocar demo/
fs.mkdirSync(path.join(OUT, '_datos'), { recursive: true });
// La demo no caduca: el pie no debe decir «datos de otro día» cuando alguien la abra la semana que viene.
const html = fs.readFileSync(path.join(EST, 'consola.html'), 'utf8')
  .replace("(E.fecha!==hoy", "(false")
  .replace('<title>Korteza — Consola</title>', '<title>Korteza — Consola (demostración)</title>')
  .replace(/<meta name="comando-build" content="[^"]*">/, '<meta name="comando-build" content="/consola">')
  .replace('Vista local de tu estado; no se publica en ningún lado.', 'Demostración con un estado de ejemplo, sin datos reales.')
  // La demo no es «la consola abierta como archivo»: dice qué muestra y qué más trae Korteza en tu equipo.
  .replace('<h3>Esta vista y el resto</h3>', '<h3>Esta demostración</h3>')
  .replace(/<p id="kz-ini-archivo-p">[^<]*<\/p>/, '<p id="kz-ini-archivo-p">Recorre Inicio, Pendientes (en lista o en mapa), la Bitácora y la Corteza con datos de ejemplo. En tu equipo, Korteza suma la salud del sistema, el timesheet, las acciones, las skills, los agentes, la oficina 3D, Telegram y los ajustes.</p>')
  .replace('Para abrirlo todo, escribe <code>/consola</code> en Claude Code.', 'Después de instalarlo, escribe <code>/consola</code> en Claude Code.')
  .replace(`'<span class="larga">Datos de hoy<span class="f">, '+esc(fCorta(E.fecha))+'</span>, </span>'`, `'<span class="larga">Datos de ejemplo, </span>'`);
fs.writeFileSync(path.join(OUT, 'consola.html'), html, 'utf8');
const datos = fs.readFileSync(path.join(EST, '_datos', 'datos.js'), 'utf8')
  .split(TMP.replace(/\\/g, '\\\\')).join('<demo>').split(TMP).join('<demo>')
  // La demo no enlaza a archivos: en la web no existen.
  .replace(/\n\s*"archivo": "[^"]*",?/g, '');
fs.writeFileSync(path.join(OUT, '_datos', 'datos.js'), datos.replace('ARCHIVO PRIVADO: no se publica ni se sube a ningún servicio.', 'DEMOSTRACIÓN con datos ficticios: se publica en la landing.'), 'utf8');
// --conservar: deja el estado de ejemplo para levantar el servidor contra él (capturas de las vistas con servidor).
// Agentes, skills de usuario y Uso de IA leen ~/.claude (os.homedir()), no PERSONAL_OS_HOME. Para que la demo no
// muestre los agentes ni el historial reales del equipo, se deja también un perfil de usuario de ejemplo con un
// .claude mínimo (un agente ficticio y un historial vacío) y el servidor se arranca con USERPROFILE y HOME apuntando
// a él (Node toma la carpeta de usuario de esas variables):
//   PERSONAL_OS_HOME=<home> USERPROFILE=<usuario> HOME=<usuario> node plugins/personal-os/scripts/os-servidor.js --puerto 7390
if (process.argv.includes('--conservar')) {
  const USR = path.join(TMP, 'usuario'), CL = path.join(USR, '.claude');
  for (const x of ['agents', 'agent-memory', 'skills', 'projects']) fs.mkdirSync(path.join(CL, x), { recursive: true });
  w(path.join(CL, 'agents', 'revisor-ejemplo.md'), '---\nname: revisor-ejemplo\n'
    + 'description: Agente de ejemplo de la demostración. Revisa un cambio contra sus criterios de aceptación y devuelve hallazgos con archivo y línea.\n'
    + 'tools: Read, Grep, Glob\nmodel: inherit\norigen: personal-os-usuario\n---\n'
    + 'Eres un revisor de ejemplo. Lees el cambio, lo comparas con sus criterios de aceptación y entregas hallazgos verificables.\n');
  console.log('\nEstado de ejemplo conservado.\n  PERSONAL_OS_HOME =', HOME, '\n  USERPROFILE y HOME =', USR, '(un .claude de ejemplo: agentes y uso de IA sin datos reales)');
} else fs.rmSync(TMP, { recursive: true, force: true });
console.log('\nDemo escrita en', OUT);
