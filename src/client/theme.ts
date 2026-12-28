/**
 * DSH semantic theme tokens used by every Mission Deck surface.
 *
 * The plugin intentionally does not ship its own palette: the card, the composer strip
 * and the sidebar panel must follow the host's light/dark theme. The fallback values
 * only cover a shell that mounts the plugin without the host theme (for example a
 * static render in tests); inside DSH the variables always resolve.
 *
 * @module @jiyr0119/dsh-mission-deck/client/theme
 */

/** Semantic colors shared by the chat card, the dock strip and the sidebar panel. */
export const COLORS = {
  text: 'var(--dsw-alias-label-primary, #1f2328)',
  muted: 'var(--dsw-alias-label-secondary, #57606a)',
  faint: 'var(--dsw-alias-label-tertiary, #8c959f)',
  line: 'var(--dsw-alias-border-l1, rgba(127,127,127,.18))',
  lineStrong: 'var(--dsw-alias-border-l2, rgba(127,127,127,.28))',
  surface: 'var(--dsw-alias-card-fill, #f6f8fa)',
  surfaceHover: 'var(--dsw-alias-card-fill-hover, #eef1f5)',
  raised: 'var(--dsw-alias-bg-layer-3, #ffffff)',
  accent: 'var(--dsw-alias-button-info-fill, #4176e6)',
  link: 'var(--dsw-alias-link, #4176e6)',
  green: 'var(--dsw-alias-state-success-primary, #2da44e)',
  amber: 'var(--dsw-alias-state-warn-primary, #bf8700)',
  red: 'var(--dsw-alias-state-error-primary, #cf222e)',
  idle: 'var(--dsw-alias-state-idle-primary, #8c959f)',
  onAccent: 'var(--dsw-alias-label-on-color, #ffffff)',
} as const

/** Monospace stack for ids, commands and commit tips. */
export const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

/** Semantic tone used by chips and progress segments. */
export type Tone = 'neutral' | 'accent' | 'green' | 'amber' | 'red'

/** Resolve one semantic tone to a theme color. */
export function toneColor(tone: Tone): string {
  switch (tone) {
    case 'accent': return COLORS.accent
    case 'green': return COLORS.green
    case 'amber': return COLORS.amber
    case 'red': return COLORS.red
    default: return COLORS.muted
  }
}

/**
 * Text color for a semantic tone.
 *
 * The host's `state-*-primary` colors are graphical accents tuned for the same
 * lightness in both themes; at light-theme badge sizes they can fall below a
 * comfortable text contrast. Mixing them toward `label-primary` darkens them in
 * light mode and lightens them in dark mode while keeping the hue.
 */
export function toneText(tone: Tone): string {
  if (tone === 'neutral') return COLORS.muted
  return `color-mix(in srgb, ${toneColor(tone)} 60%, ${COLORS.text})`
}

/** Blue link text with the same light/dark contrast correction as {@link toneText}. */
export const LINK_TEXT = `color-mix(in srgb, ${COLORS.link} 70%, ${COLORS.text})`

/** A translucent tint of a theme color, used for chips and selected rows. */
export function tint(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}
