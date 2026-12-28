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
export declare const COLORS: {
    readonly text: "var(--dsw-alias-label-primary, #1f2328)";
    readonly muted: "var(--dsw-alias-label-secondary, #57606a)";
    readonly faint: "var(--dsw-alias-label-tertiary, #8c959f)";
    readonly line: "var(--dsw-alias-border-l1, rgba(127,127,127,.18))";
    readonly lineStrong: "var(--dsw-alias-border-l2, rgba(127,127,127,.28))";
    readonly surface: "var(--dsw-alias-card-fill, #f6f8fa)";
    readonly surfaceHover: "var(--dsw-alias-card-fill-hover, #eef1f5)";
    readonly raised: "var(--dsw-alias-bg-layer-3, #ffffff)";
    readonly accent: "var(--dsw-alias-button-info-fill, #4176e6)";
    readonly link: "var(--dsw-alias-link, #4176e6)";
    readonly green: "var(--dsw-alias-state-success-primary, #2da44e)";
    readonly amber: "var(--dsw-alias-state-warn-primary, #bf8700)";
    readonly red: "var(--dsw-alias-state-error-primary, #cf222e)";
    readonly idle: "var(--dsw-alias-state-idle-primary, #8c959f)";
    readonly onAccent: "var(--dsw-alias-label-on-color, #ffffff)";
};
/** Monospace stack for ids, commands and commit tips. */
export declare const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
/** Semantic tone used by chips and progress segments. */
export type Tone = 'neutral' | 'accent' | 'green' | 'amber' | 'red';
/** Resolve one semantic tone to a theme color. */
export declare function toneColor(tone: Tone): string;
/**
 * Text color for a semantic tone.
 *
 * The host's `state-*-primary` colors are graphical accents tuned for the same
 * lightness in both themes; at light-theme badge sizes they can fall below a
 * comfortable text contrast. Mixing them toward `label-primary` darkens them in
 * light mode and lightens them in dark mode while keeping the hue.
 */
export declare function toneText(tone: Tone): string;
/** Blue link text with the same light/dark contrast correction as {@link toneText}. */
export declare const LINK_TEXT: string;
/** A translucent tint of a theme color, used for chips and selected rows. */
export declare function tint(color: string, percent: number): string;
