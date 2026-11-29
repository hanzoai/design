/**
 * Third-party openpencil.dev telemetry pings are disabled by default in Hanzo Design.
 * Telemetry only activates in production builds that explicitly opt in to a first-party
 * Hanzo endpoint via `VITE_HANZO_FEEDBACK_ORIGIN` (never phoning home to openpencil.dev).
 */
const customOrigin = import.meta.env.VITE_HANZO_FEEDBACK_ORIGIN?.trim() ?? ''

export const FEEDBACK_ENABLED =
  import.meta.env.PROD &&
  import.meta.env.VITE_OPENPENCIL_FEEDBACK === 'on' &&
  customOrigin.length > 0 &&
  !customOrigin.includes('openpencil.dev')
