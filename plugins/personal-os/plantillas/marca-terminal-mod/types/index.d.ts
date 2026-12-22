export type Espera = boolean

declare module 'claude-code' {
  interface PluginState {
    'marca-terminal': { espera: Espera }
  }
}
