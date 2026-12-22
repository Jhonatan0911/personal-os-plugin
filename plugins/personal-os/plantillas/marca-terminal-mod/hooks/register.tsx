// Mod de Claude Code: tema de la terminal según la marca activa del Personal OS.
// Los colores y textos vienen de ./marca.ts, que GENERA scripts/marca-terminal.js
// desde <stateDir>/config/marca/terminal.json. Este archivo es plantilla: no lleva colores propios.
import { atom, read, update } from 'claude-code'
import type { Register, SessionState, ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'
import { MARCA } from './marca'

const C = MARCA.colores
const LEMA: string = MARCA.lema

// "#1E3A8A" -> "30;58;138", para las secuencias de color de la línea de estado.
const rgb = (hex: string): string =>
  [1, 3, 5].map(i => String(parseInt(hex.slice(i, i + 2), 16))).join(';')

// App de escritorio y móvil: paleta de la marca (la terminal no dibuja esto).
const { theme, problems } = makeColors({
  label: MARCA.nombre,
  roles: { accent: C.acento, danger: C.error, success: C.ok, warning: C.alerta, pro: C.principal },
  light: {
    gray: {
      anchors: {
        'surface-0': C.fondo_suave,
        'surface-1': C.fondo,
        'surface-2': C.fondo,
        'text-primary': C.texto,
        'text-secondary': C.gris,
        'text-muted': C.gris,
      },
    },
  },
})

const LOOK: ThemeSetArgs = { colors: theme }

// Franja de la línea de estado: letras blancas sobre el color principal.
const FRANJA = `\x1b[1;97;48;2;${rgb(C.principal)}m ▲ ${MARCA.corto} \x1b[0m`
// La misma franja mientras la sesión espera una respuesta de la persona.
const FRANJA_ESPERA = `\x1b[1;97;48;2;${rgb(C.error)}m ▲ ${MARCA.corto} · TE ESPERA \x1b[0m`
const LINEA = `\x1b[1;38;2;${rgb(C.principal)}m`

const espera = atom({ plugin: 'marca-terminal', key: 'espera' } as const, false)
const foco = atom({ plugin: 'engine', key: 'focus' } as const, 'unknown')

const MOTIVO: Record<NonNullable<SessionState['waitingFor']>, string> = {
  'permission prompt': 'Necesita tu permiso para seguir',
  'input needed': 'Te hizo una pregunta',
  'dialog open': 'Hay un cuadro abierto esperando tu respuesta',
  'goal proposal': 'Te propone un objetivo para aprobar',
  'sandbox request': 'Necesita tu permiso para seguir',
  'worker request': 'Un agente necesita tu respuesta',
}

// Qué se le pide a la persona, en una línea. Nunca el comando crudo: puede llevar datos sensibles.
const pedido = (herramienta: string, entrada: unknown): string => {
  const x = (entrada ?? {}) as {
    description?: string
    file_path?: string
    questions?: { question?: string }[]
  }
  const pregunta = x.questions?.[0]?.question

  if (pregunta !== undefined) {
    return `Te pregunta: ${pregunta}`
  }
  if (herramienta === 'ExitPlanMode') {
    return 'Te pide aprobar el plan'
  }
  const detalle = x.description ?? x.file_path?.split(/[\\/]/).pop()

  return `Pide permiso (${herramienta})${detalle === undefined ? '' : `: ${detalle}`}`
}

export const register: Register = on => {
  let ultimo = ''

  on('tool.call', { tool: 'AskUserQuestion' }, ($, e, next) => {
    ultimo = pedido(e.tool, e)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.PermissionRequest', ($, e, next) => {
    ultimo = pedido(e.tool_name, e.tool_input)

    return next(e)
  }).catch(($, e, next) => next(e))

  // Aviso de espera: la franja se pinta aquí; el rojo de la pestaña lo escribe hooks/aviso.js, que
  // oye este $.ui.notify (un mod no puede mandar secuencias a la terminal; un hook de Notification sí).
  on('session.state', async ($, e, next) => {
    const esperando = e.status === 'waiting'

    if (esperando === (await read($, espera))) {
      return next(e)
    }
    await update($, espera, () => esperando)

    if ((await $.env.get('WT_SESSION')) === undefined) {
      return next(e)
    }
    // El detalle del permiso puede llegar un instante después del cambio de estado.
    if (esperando) {
      await $.clock.sleep(300)
    }
    const texto = ultimo === '' ? MOTIVO[e.waitingFor ?? 'input needed'] : ultimo
    ultimo = ''
    await $.ui.notify(esperando ? texto : 'Sigue trabajando', {
      title: `marca-terminal:${esperando ? 'espera' : 'listo'}`,
    })

    if (esperando && (await read($, foco)) !== 'focused') {
      const { transcriptPath } = await $.session.info()
      const datos = { message: texto, transcript_path: transcriptPath, cwd: await $.session.cwd() }
      // Sin await: los estados llegan de a uno y el siguiente no debe esperar a la notificación.
      $.process
        .run(['node', `${$.plugin.root}/hooks/aviso.js`, '--notificar'], { stdin: JSON.stringify(datos) })
        .catch(() => undefined)
    }

    return next(e)
  })

  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }
    await $.theme.set(LOOK)

    return next(e)
  })

  // Línea de estado completa en el color principal y negrita (se quitan los colores del comando).
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const text = e.props.text
    const franja = (await read($, espera)) ? FRANJA_ESPERA : FRANJA
    const pintada = (text ?? '')
      .split('\n')
      .map(line => `${LINEA}${line.replace(/\x1b\[[0-9;]*m/g, '')}\x1b[0m`)
      .join('\n')
    const joined = text === null || text === '' ? franja : `${franja} ${pintada}`

    return next({ ...e, props: { ...e.props, text: joined } })
  })

  // Bienvenida: la marca en texto encima del logo de Claude Code.
  on('ui.render', { component: 'Welcome' }, async ($, e, next) => {
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Box flexDirection="column" marginBottom={1}>
          <Text color={C.principal} bold>▲ {MARCA.nombre}</Text>
          {LEMA === '' ? null : <Text color={C.gris}>  {LEMA}</Text>}
        </Box>
        {await next(e)}
      </Box>
    )
  })

  // Mensajes del usuario: sin el fondo gris de Claude Code, barra gris y negrita.
  on('ui.render', { component: 'UserMessage' }, ($, e, next) => {
    const kind = e.props.origin.kind

    if (e.surface !== 'terminal' || (kind !== 'composer' && kind !== 'bridge')) {
      return next(e)
    }
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" alignItems="stretch" marginTop={1}>
        <Box width={1} flexShrink={0} backgroundColor={C.gris_suave} marginRight={1} />
        <Box flexDirection="column" flexGrow={1}>
          <Text color={C.texto} bold>{e.props.text}</Text>
        </Box>
      </Box>
    )
  })

  // Respuestas de Claude: barra vertical en el color principal.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const { Box } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" alignItems="stretch">
        <Box width={1} flexShrink={0} backgroundColor={C.principal} marginRight={1} />
        <Box flexDirection="column" flexGrow={1}>
          {await next(e)}
        </Box>
      </Box>
    )
  })
}
