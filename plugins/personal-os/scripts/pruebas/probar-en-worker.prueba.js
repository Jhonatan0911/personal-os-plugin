#!/usr/bin/env node
// Prueba de probar-en-worker.js (5.3.0) sin red: repos git temporales con remoto local y un ejecutor ssh falso.
//   node scripts/pruebas/probar-en-worker.prueba.js
// Cubre: paso 0 (rama, árbol limpio, commits sin subir o por traer → código 2), detección de .sln y package.json,
// cifras de dotnet test (es/en) y jest, resumen y logs, código 1 cuando un paso falla, --simular sin ejecutar nada.
// Cada veredicto lleva su control positivo y negativo (CO-030).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPTS = path.resolve(__dirname, '..');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-worker-'));
const HOME = path.join(T, 'os-home');
fs.mkdirSync(HOME, { recursive: true });
process.env.PERSONAL_OS_HOME = HOME;   // antes de cargar comun.js
fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify({ equipo: { rol: 'principal', worker: { ssh: 'pc-prueba' } } }, null, 2));

let fallos = 0;
const v = (nombre, ok, detalle) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${nombre}${ok || !detalle ? '' : ' · ' + String(detalle).slice(0, 400)}`); };

const W = require(path.join(SCRIPTS, 'probar-en-worker.js'));
const G = (cwd, ...a) => spawnSync('git', ['-C', cwd, ...a], { encoding: 'utf8' });
const hayGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;

/** Repo con remoto bare local, la rama feature/PROY-1-x subida y con upstream. */
function repo(nombre, archivos) {
  const bare = path.join(T, `${nombre}.git`), rep = path.join(T, nombre);
  spawnSync('git', ['init', '-q', '--bare', bare]); fs.mkdirSync(rep);
  G(rep, 'init', '-q', '-b', 'main'); G(rep, 'config', 'user.email', 'prueba@example.invalid'); G(rep, 'config', 'user.name', 'Prueba'); G(rep, 'config', 'commit.gpgsign', 'false');
  for (const [f, c] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(rep, f)), { recursive: true }); fs.writeFileSync(path.join(rep, f), c); }
  G(rep, 'add', '-A'); G(rep, 'commit', '-qm', 'base'); G(rep, 'remote', 'add', 'origin', bare);
  G(rep, 'checkout', '-qb', 'feature/PROY-1-x'); G(rep, 'push', '-q', '-u', 'origin', 'feature/PROY-1-x');
  return rep;
}

const SALIDA_DOTNET_EN = 'Build succeeded.\nPassed!  - Failed:     0, Passed:    12, Skipped:     0, Total:    12, Duration: 45 ms - Api.Tests.dll (net8.0)';
const SALIDA_DOTNET_ES = 'Correcto! - Con error:     0, Superado:     7, Omitido:     0, Total:     7, Duración: 30 ms - A.Tests.dll (net8.0)\n'
  + '¡Con error! - Con error:     1, Superado:     4, Omitido:     0, Total:     5, Duración: 12 ms - B.Tests.dll (net8.0)';
const SALIDA_JEST_OK = 'PASS src/a.test.js\nTests:       11 passed, 11 total\nSnapshots:   0 total';
const SALIDA_JEST_MAL = 'FAIL src/a.test.js\nTests:       1 failed, 2 skipped, 8 passed, 11 total';

/** Ejecutor falso: responde por paso; anota cada llamada. `resp[paso]` = { codigo, salida } o función(o) → eso. */
function falso(resp, llamadas) {
  return (alias, script, o) => {
    llamadas.push({ alias, script, paso: o.paso, repo: o.repo, timeoutMs: o.timeoutMs });
    const r = resp[o.paso];
    const x = typeof r === 'function' ? r(o, script) : r;
    return x || { codigo: 0, salida: '' };
  };
}

(async () => {
  try {
    // 1. Cifras (sin git)
    const en = W.cifrasDotnet(SALIDA_DOTNET_EN);
    v('dotnet (inglés): 12/12', en && en.pasadas === 12 && en.total === 12 && en.fallidas === 0, JSON.stringify(en));
    const es = W.cifrasDotnet(SALIDA_DOTNET_ES);
    v('dotnet (español): suma dos ensamblados → 11/12 con 1 error', es && es.pasadas === 11 && es.total === 12 && es.fallidas === 1, JSON.stringify(es));
    const resumen = W.cifrasDotnet('Passed! - Failed: 0, Passed: 3, Skipped: 0, Total: 3\nTest summary: total: 9, failed: 2, succeeded: 7, skipped: 0, duration: 1.2s');
    v('dotnet: la línea de resumen general manda sobre las de ensamblado', resumen && resumen.total === 9 && resumen.pasadas === 7 && resumen.fallidas === 2, JSON.stringify(resumen));
    v('control: dotnet sin cifras → null (ni un «Total» suelto)', W.cifrasDotnet('Build succeeded.\nTotal time: 3 s') === null && W.cifrasDotnet('') === null);
    const jOk = W.cifrasJest(SALIDA_JEST_OK), jMal = W.cifrasJest(SALIDA_JEST_MAL);
    v('jest: 11 passed, 11 total', jOk && jOk.pasadas === 11 && jOk.total === 11 && jOk.fallidas === 0, JSON.stringify(jOk));
    v('jest: 1 failed, 2 skipped, 8 passed, 11 total', jMal && jMal.pasadas === 8 && jMal.fallidas === 1 && jMal.total === 11, JSON.stringify(jMal));
    v('control: jest sin línea Tests: → null', W.cifrasJest('Test Suites: 1 passed, 1 total') === null);

    // 2. Utilidades
    v('CLIXML: se quitan sus líneas y lo demás queda', W.filtrarClixml('#< CLIXML\nuno\n<Objs Version="1.1.0.1"></Objs>\ndos') === 'uno\ndos');
    const sucio = W.limpiar('fetch https://usuario:tok123@dev.example.invalid/x.git · Password=abc123; Server=s');
    v('secretos: URL con usuario y Password= se tapan', !/tok123|abc123/.test(sucio) && /\*\*\*@dev\.example\.invalid/.test(sucio) && /Server=s/.test(sucio), sucio);
    v('argsMultiples: --repo repetido', JSON.stringify(W.argsMultiples('--repo', ['node', 'x', '--repo', 'a', '--alias', 'b', '--repo', 'c', '--repo'])) === '["a","c"]');
    const largo = Buffer.from(W.psSincronizar({ repo: 'C:\\Ruta con espacios\\o\'neil\\repo', rama: 'feature/PROY-1-x', remoto: 'origin', sha: 'a'.repeat(40) }), 'utf16le').toString('base64').length;
    v(`el comando codificado de la sincronización cabe en cmd del worker (${largo} < 8.000)`, largo + 60 < 8000, largo);
    v('la ruta con comilla simple se escapa para PowerShell', /\$r='C:\\Ruta con espacios\\o''neil\\repo'/.test(W.psSincronizar({ repo: "C:\\Ruta con espacios\\o'neil\\repo", rama: 'r', remoto: 'origin', sha: 'b' })));

    // 3. Alias
    const sinAlias = W.probar({ repos: [T], alias: '-oProxyCommand=x' });
    v('alias que empieza por «-» se rechaza con 2', sinAlias.codigo === 2 && /no válido/.test(sinAlias.error), sinAlias.error);

    if (!hayGit) { v('repos temporales (requiere git)', false, 'git no está en el PATH'); }
    else {
      const back = repo('api-back', { 'Api.sln': 'x', 'src/Api/Api.csproj': '<Project/>' });
      const front = repo('web-front', { 'package.json': JSON.stringify({ scripts: { test: 'jest', lint: 'eslint .' }, devDependencies: { jest: '1' } }), 'package-lock.json': '{}' });
      const sub = repo('solo-sub', { 'src/Uno.sln': 'x' });
      const dos = repo('dos-sln', { 'A.sln': 'x', 'B.sln': 'x' });
      const nada = repo('sin-nada', { 'LEEME.md': 'x', 'package.json.bak': 'x' });
      const sinTest = repo('sin-test', { 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) });

      // 4. Detección
      const dB = W.detectar(back), dF = W.detectar(front), dS = W.detectar(sub), dD = W.detectar(dos), dN = W.detectar(nada), dT = W.detectar(sinTest);
      v('detección: .sln en la raíz', dB.sln === 'Api.sln' && !dB.npm, JSON.stringify(dB));
      v('detección: un solo .sln en el primer nivel', dS.sln === 'src/Uno.sln', JSON.stringify(dS));
      v('control: dos .sln en la raíz no elige ninguno y lo dice', dD.sln === null && /2 soluciones/.test(dD.slnNota), JSON.stringify(dD));
      v('detección: package.json con jest y lint', dF.npm && dF.npm.test && dF.npm.jest && dF.npm.lint && dF.sln === null, JSON.stringify(dF));
      v('control: sin .sln ni package.json no detecta nada (package.json.bak no cuenta)', dN.sln === null && dN.npm === null && !dN.slnNota, JSON.stringify(dN));
      v('control: el test por defecto de npm («no test specified») no cuenta', dT.npm && dT.npm.test === false && dT.npm.lint === false, JSON.stringify(dT));

      // 5. Paso 0
      v('paso 0: repo limpio y subido → OK', W.paso0(back).ok, W.paso0(back).detalle);
      const llam0 = [];
      fs.writeFileSync(path.join(back, 'nuevo.cs'), 'x');
      const r0 = W.probar({ repos: [back, front], ejecutor: falso({}, llam0) });
      v('paso 0: archivo sin commit → 2, lo lista y no llama al worker', r0.codigo === 2 && /nuevo\.cs/.test(r0.repos[0].detalle) && r0.repos[1].ok && llam0.length === 0, JSON.stringify(r0.repos.map((r) => r.detalle)));
      fs.rmSync(path.join(back, 'nuevo.cs'));
      fs.writeFileSync(path.join(back, 'Api.sln'), 'y'); G(back, 'commit', '-qam', 'sin subir'); G(back, 'commit', '-q', '--allow-empty', '-m', 'otro');
      const rA = W.probar({ repos: [back], ejecutor: falso({}, llam0) });
      v('paso 0: 2 commits sin subir → 2 y dice cuántos, sin empujar', rA.codigo === 2 && /2 commit\(s\) sin subir/.test(rA.repos[0].detalle)
        && G(back, 'rev-list', '--count', '@{u}..HEAD').stdout.trim() === '2' && llam0.length === 0, rA.repos[0].detalle);
      G(back, 'push', '-q');
      G(back, 'reset', '-q', '--hard', 'HEAD~1');
      const rD = W.probar({ repos: [back], ejecutor: falso({}, llam0) });
      v('paso 0: la remota va adelante → 2 (haz pull)', rD.codigo === 2 && /Haz pull/.test(rD.repos[0].detalle), rD.repos[0].detalle);
      G(back, 'pull', '-q', '--ff-only');
      G(back, 'checkout', '-q', '--detach');
      v('paso 0: HEAD separado → no OK', !W.paso0(back).ok && /HEAD separado/.test(W.paso0(back).detalle));
      G(back, 'checkout', '-q', 'feature/PROY-1-x');
      G(back, 'checkout', '-qb', 'feature/PROY-2-sin-remoto');
      v('paso 0: rama sin upstream → no OK', !W.paso0(back).ok && /no sigue a ninguna remota/.test(W.paso0(back).detalle));
      G(back, 'checkout', '-q', 'feature/PROY-1-x');
      v('control: paso 0 vuelve a OK tras corregir todo', W.paso0(back).ok, W.paso0(back).detalle);
      v('control: ruta que no es repo → no OK', !W.paso0(T).ok && /no es un repositorio/.test(W.paso0(T).detalle));
      const shaBack = G(back, 'rev-parse', 'HEAD').stdout.trim(), shaFront = G(front, 'rev-parse', 'HEAD').stdout.trim();

      // 6. Simulación: no ejecuta nada
      const llamS = [];
      const sim = W.probar({ repos: [back, front], simular: true, ejecutor: falso({}, llamS) });
      const txtS = W.formatear(sim).join('\n');
      v('--simular: 0 llamadas al worker, sin carpeta de logs, plan visible', sim.codigo === 0 && llamS.length === 0 && !sim.dirLogs && !fs.existsSync(path.join(HOME, '_worker'))
        && /SIMULACIÓN/.test(txtS) && /dotnet test "Api\.sln" --no-build/.test(txtS) && /npm test -- --silent/.test(txtS) && /npm run lint/.test(txtS), txtS);
      const cli = spawnSync(process.execPath, [path.join(SCRIPTS, 'probar-en-worker.js'), '--repo', back, '--repo', front, '--simular'],
        { encoding: 'utf8', env: Object.assign({}, process.env, { PERSONAL_OS_HOME: HOME }) });
      v('--simular por la línea de comandos: alias de config.json, sale 0 y no crea logs', cli.status === 0 && /pc-prueba/.test(cli.stdout) && /api-back/.test(cli.stdout) && /web-front/.test(cli.stdout)
        && !fs.existsSync(path.join(HOME, '_worker')), cli.stdout + cli.stderr);

      // 7. Todo OK
      const llam = [];
      const ok = W.probar({ repos: [back, front], ejecutor: falso({
        sincronizar: (o) => ({ codigo: 0, salida: `@@POS antes=${'0'.repeat(40)}\nYa está actualizado.\n@@POS despues=${path.basename(o.repo) === 'api-back' ? shaBack : shaFront}\n@@POS lock_cambio=1\n@@POS node_modules=1` }),
        'dotnet-build': { codigo: 0, salida: 'Compilación correcta.\n    0 Advertencia(s)\n    0 Errores' },
        'dotnet-test': { codigo: 0, salida: SALIDA_DOTNET_EN + '\nServer=s;Password=abc123' },
        'npm-ci': { codigo: 0, salida: 'added 10 packages' },
        'npm-test': { codigo: 0, salida: SALIDA_JEST_OK },
        'npm-lint': { codigo: 0, salida: '' },
        ram: { codigo: 0, salida: '#< CLIXML\n@@POS ram_libre_kb=8388608 ram_total_kb=16777216' },
      }, llam) });
      const txt = W.formatear(ok).join('\n');
      const pasos = (i) => ok.repos[i].pasos.map((p) => `${p.paso}:${p.estado}`).join(',');
      v('todo OK → código 0', ok.codigo === 0, txt);
      v('back: sincronizar, build y test', pasos(0) === 'sincronizar:OK,dotnet-build:OK,dotnet-test:OK', pasos(0));
      v('front: lock cambió → npm ci, test y lint', pasos(1) === 'sincronizar:OK,npm-ci:OK,npm-test:OK,npm-lint:OK', pasos(1));
      v('resumen con cifras de dotnet y de jest, RAM y carpeta de logs', /12\/12 pruebas pasadas/.test(txt) && /11\/11 pruebas pasadas/.test(txt)
        && /RAM libre del worker al terminar: 8 de 16 GB/.test(txt) && /_worker\/\d{8}-\d{6}/.test(txt), txt);
      const logs = fs.readdirSync(ok.dirLogs).sort();
      v('un log por repo y paso', ['api-back-dotnet-build.log', 'api-back-dotnet-test.log', 'api-back-sincronizar.log', 'web-front-npm-ci.log', 'web-front-npm-lint.log', 'web-front-npm-test.log', 'web-front-sincronizar.log']
        .every((f) => logs.includes(f)), logs.join(', '));
      const logTest = fs.readFileSync(path.join(ok.dirLogs, 'api-back-dotnet-test.log'), 'utf8');
      v('el log guarda la salida completa sin la clave', /Passed!/.test(logTest) && !/abc123/.test(logTest) && !/abc123/.test(txt), logTest);
      const scr = (paso) => (llam.find((l) => l.paso === paso) || {}).script || '';
      v('scripts remotos: sin credenciales interactivas, pull --ff-only, test --no-build, jest silencioso', /GIT_TERMINAL_PROMPT='0'/.test(scr('sincronizar')) && /GCM_INTERACTIVE='never'/.test(scr('sincronizar'))
        && /git pull --ff-only/.test(scr('sincronizar')) && /dotnet test "Api\.sln" --no-build/.test(scr('dotnet-test')) && /npm test -- --silent/.test(scr('npm-test')));
      v('scripts remotos: el árbol sucio del worker se detiene antes del checkout', scr('sincronizar').indexOf('error=sucio') < scr('sincronizar').indexOf('git checkout'));
      v('timeouts: build y test 20 min', llam.find((l) => l.paso === 'dotnet-build').timeoutMs === 20 * 60000 && llam.find((l) => l.paso === 'dotnet-test').timeoutMs === 20 * 60000);
      v('alias de config.json', llam.every((l) => l.alias === 'pc-prueba'));

      // 8. npm ci se salta si el lock no cambió y hay node_modules; se corre si falta node_modules
      const llamN = [];
      const sinCi = W.probar({ repos: [front], ejecutor: falso({ sincronizar: { codigo: 0, salida: `@@POS antes=${shaFront}\n@@POS despues=${shaFront}\n@@POS lock_cambio=0\n@@POS node_modules=1` }, 'npm-test': { codigo: 0, salida: SALIDA_JEST_OK } }, llamN) });
      v('npm ci omitido: lock sin cambios y node_modules presente', sinCi.codigo === 0 && !llamN.some((l) => l.paso === 'npm-ci') && /package-lock\.json sin cambios/.test(W.formatear(sinCi).join('\n')));
      const llamM = [];
      W.probar({ repos: [front], ejecutor: falso({ sincronizar: { codigo: 0, salida: `@@POS antes=${shaFront}\n@@POS despues=${shaFront}\n@@POS lock_cambio=0\n@@POS node_modules=0` } }, llamM) });
      v('control: sin node_modules sí corre npm ci', llamM.some((l) => l.paso === 'npm-ci'));
      const llamX = [];
      W.probar({ repos: [front], sinNpmCi: true, ejecutor: falso({ sincronizar: { codigo: 0, salida: '@@POS lock_cambio=1\n@@POS node_modules=0' } }, llamX) });
      v('--sin-npm-ci: no corre npm ci aunque cambie el lock', !llamX.some((l) => l.paso === 'npm-ci') && llamX.some((l) => l.paso === 'npm-test'));

      // 9. Fallos
      const mal = W.probar({ repos: [back, front], ejecutor: falso({
        sincronizar: (o) => ({ codigo: 0, salida: `@@POS despues=${path.basename(o.repo) === 'api-back' ? shaBack : shaFront}\n@@POS lock_cambio=1\n@@POS node_modules=0` }),
        'dotnet-test': { codigo: 1, salida: 'Error en Prueba_Uno\n  Assert.Equal() Failure\n' + SALIDA_DOTNET_ES },
        'npm-test': { codigo: 1, salida: SALIDA_JEST_MAL },
      }, []) });
      const txtM = W.formatear(mal).join('\n');
      v('un test falla → código 1, con cifras y últimas líneas', mal.codigo === 1 && /11\/12 pruebas pasadas, 1 con error/.test(txtM) && /Assert\.Equal\(\) Failure/.test(txtM)
        && /8\/11 pruebas pasadas, 1 con error/.test(txtM) && /log: .*api-back-dotnet-test\.log/.test(txtM), txtM);
      v('el lint corre aunque el test falle', mal.repos[1].pasos.some((p) => p.paso === 'npm-lint' && p.estado === 'OK'));
      const nu = W.probar({ repos: [back], ejecutor: falso({
        sincronizar: { codigo: 0, salida: `@@POS despues=${shaBack}` },
        'dotnet-build': { codigo: 1, salida: 'error NU1903: Warning As Error: el paquete tiene una vulnerabilidad alta conocida' },
      }, []) });
      v('build con NU1903 → FALLO real, test omitido y nota de hallazgo', nu.codigo === 1 && nu.repos[0].pasos.some((p) => p.paso === 'dotnet-test' && p.estado === 'OMITIDO')
        && /hallazgo real del repo/.test(W.formatear(nu).join('\n')), W.formatear(nu).join('\n'));
      const otro = W.probar({ repos: [back], ejecutor: falso({ sincronizar: { codigo: 7, salida: `@@POS despues=${'f'.repeat(40)}\n@@POS error=otro-commit` } }, []) });
      v('el worker quedó en otro commit → 1, lo dice con los dos sha y omite build y test', otro.codigo === 1 && /otro commit/.test(otro.repos[0].pasos[0].nota)
        && /ffffffff/.test(otro.repos[0].pasos[0].nota) && otro.repos[0].pasos.slice(1).every((p) => p.estado === 'OMITIDO'), JSON.stringify(otro.repos[0].pasos));
      const noEx = W.probar({ repos: [back], ejecutor: falso({ sincronizar: { codigo: 3, salida: '@@POS error=no-existe' } }, []) });
      v('carpeta inexistente en el worker → error claro, no clona', noEx.codigo === 1 && /no clona/.test(noEx.repos[0].pasos[0].nota));
      const llamC = [];
      const caida = W.probar({ repos: [back, front], ejecutor: falso({ sincronizar: { codigo: 255, salida: 'ssh: connect to host pc-prueba port 22: Connection timed out' } }, llamC) });
      v('ssh 255 → 1, no insiste con los demás pasos ni la RAM', caida.codigo === 1 && llamC.length === 1 && /no se pudo conectar/.test(W.formatear(caida).join('\n')), JSON.stringify(llamC.map((l) => l.paso)));

      // 10. Sin alias en config ni --alias
      fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify({ equipo: { rol: 'principal' } }));
      const cli2 = spawnSync(process.execPath, [path.join(SCRIPTS, 'probar-en-worker.js'), '--repo', back, '--simular'], { encoding: 'utf8', env: Object.assign({}, process.env, { PERSONAL_OS_HOME: HOME }) });
      v('sin alias: sale 2 y dice cómo configurarlo', cli2.status === 2 && /"equipo": \{ "worker": \{ "ssh"/.test(cli2.stdout), cli2.stdout);
      const cli3 = spawnSync(process.execPath, [path.join(SCRIPTS, 'probar-en-worker.js'), '--repo', back, '--alias', 'otro-pc', '--simular'], { encoding: 'utf8', env: Object.assign({}, process.env, { PERSONAL_OS_HOME: HOME }) });
      v('control: --alias manda aunque config no lo tenga', cli3.status === 0 && /otro-pc/.test(cli3.stdout), cli3.stdout);
    }
  } catch (e) { v('la prueba no revienta', false, e.stack); }
  console.log(`\n${fallos ? `${fallos} FALLO(S)` : 'Todo en verde'} · temporales en ${T.replace(/\\/g, '/')}`);
  if (!fallos) try { fs.rmSync(T, { recursive: true, force: true }); } catch (e) { /* Windows a veces retiene */ }
  process.exit(fallos ? 1 : 0);
})();
