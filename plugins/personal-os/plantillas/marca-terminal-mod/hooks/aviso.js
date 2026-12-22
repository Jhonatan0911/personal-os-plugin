// Aviso de que la sesión espera una respuesta. Lo usa register.tsx de dos formas:
//   node aviso.js              hook de Notification: pone la pestaña de Windows Terminal en rojo y le
//                              antepone 🔴 al nombre; al seguir, la devuelve a lo normal.
//   node aviso.js --notificar  notificación de Windows con el nombre de la pestaña y lo que pide.
//                              Al hacerle clic lleva a esa pestaña (ir.ps1).
//                              La lanza el mod y no el hook: Windows mata a los hijos del hook al terminar.
// OSC 9;4;2;100 = progreso en «error»: anillo rojo en lugar del ícono y rojo en la barra de tareas.
'use strict'
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')

/** El nombre que la persona le puso a la pestaña en Windows Terminal («Cambiar nombre de la pestaña»). */
function nombreEnTerminal() {
  const id = String(process.env.WT_SESSION || '').toLowerCase()
  const base = process.env.LOCALAPPDATA
  if (!id || !base) return ''
  const rutas = [
    'Packages/Microsoft.WindowsTerminal_8wekyb3d8bbwe/LocalState',
    'Packages/Microsoft.WindowsTerminalPreview_8wekyb3d8bbwe/LocalState',
    'Microsoft/Windows Terminal',
  ]
  for (const ruta of rutas) {
    try {
      const estado = JSON.parse(fs.readFileSync(path.join(base, ruta, 'state.json'), 'utf8').replace(/^\uFEFF/, ''))
      for (const ventana of estado.persistedWindowLayouts || []) {
        // Cada newTab abre una pestaña; sus paneles y su renameTab vienen después, hasta el siguiente newTab.
        let esta = false
        for (const a of ventana.tabLayout || []) {
          if (a.action === 'newTab') esta = false
          if (String(a.sessionId || '').toLowerCase() === `{${id}}`) esta = true
          if (esta && a.action === 'renameTab' && a.title) return a.title
        }
      }
    } catch { /* no está esa edición, o el archivo se está escribiendo */ }
  }
  return ''
}

/** Nombre de la sesión en Claude Code: el que puso la persona (/rename) o el que generó Claude Code; si no hay, la carpeta. */
function nombreSesion(e) {
  let puesto = ''
  let generado = ''
  try {
    for (const linea of fs.readFileSync(e.transcript_path, 'utf8').split('\n')) {
      if (!linea.slice(0, 200).includes('-title"')) continue
      try {
        const o = JSON.parse(linea)
        if (o.type === 'custom-title') puesto = o.customTitle || ''
        if (o.type === 'ai-title') generado = o.aiTitle || generado
      } catch { /* línea a medio escribir */ }
    }
  } catch { /* sesión sin registro */ }
  return puesto || generado || `Sesión en ${path.basename(e.cwd || '') || 'la terminal'}`
}

function nombrePestana(e) {
  return (nombreEnTerminal() || nombreSesion(e)).replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').slice(0, 80)
}

function notificar(pestana, pedido) {
  let marca = {}
  try { marca = JSON.parse(fs.readFileSync(path.join(__dirname, 'aviso.json'), 'utf8')) } catch { /* sin logo */ }
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'aviso.ps1'),
    '-Pestana', pestana, '-Pedido', pedido.slice(0, 200)]
  if (process.env.WT_SESSION) args.push('-Terminal', process.env.WT_SESSION)
  if (marca.icono) args.push('-Icono', marca.icono)
  if (marca.color) args.push('-Color', marca.color)
  const hijo = spawn('powershell.exe', args, { stdio: 'ignore', windowsHide: true })
  hijo.on('error', () => {})
}

let entrada = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (d) => { entrada += d })
process.stdin.on('end', () => {
  let e
  try { e = JSON.parse(entrada) } catch { return }
  if (process.argv.includes('--notificar')) return notificar(nombrePestana(e), String(e.message || ''))
  const estado = /^marca-terminal:(espera|listo)$/.exec(e.title || '')
  if (!estado) return
  // Al seguir, Claude Code vuelve a escribir él mismo el nombre de la pestaña.
  const terminalSequence = estado[1] === 'espera'
    ? `\x1b]9;4;2;100\x07\x1b]0;🔴 TE ESPERA · ${nombrePestana(e)}\x07`
    : '\x1b]9;4;0;0\x07'
  process.stdout.write(JSON.stringify({ terminalSequence }))
})
