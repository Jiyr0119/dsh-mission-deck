/**
 * Evidence file reference parsing and right-sidebar resource address construction.
 *
 * Verified against the DSH 0.4.0-rc.1 source (not yet exercised in a live shell):
 * `sidebarRight.openResource(address, { params: { line } })` takes a
 * `dsh-resource://file/session/<encoded-session>/<absolute-path>` address, where the
 * path is absolute and separated by `/`. A reference like `src/client/sections.tsx:232`
 * is split into a path and a 1-based line number; the line travels in `params`, never
 * in the address. The module is pure and imports nothing, so it stays unit-testable
 * without a browser or the host.
 *
 * @module @jiyr0119/dsh-mission-deck/client/file-address
 */

/** Scheme prefix every resource address starts with. */
const PREFIX = 'dsh-resource://file/'

/** Encode one path segment, keeping drive-letter colons readable (`C:` not `C%3A`). */
const enc = (s: string): string => encodeURIComponent(s).replace(/%3A/gi, ':')

/** Encode an absolute path segment by segment so separators stay `/`. */
const encPath = (p: string): string => p.split('/').map(enc).join('/')

/**
 * Whether a path is absolute (Unix `/...`, Windows `C:\...` / `C:/...`, UNC `\\...`).
 * @param p - path to classify.
 * @returns true when the path does not need a working directory.
 */
export const isAbsPath = (p: string): boolean => p.startsWith('/') || /^[A-Za-z]:[/\\]/.test(p) || p.startsWith('\\\\')

/**
 * Resolve `p` against `cwd` when it is relative; absolute paths and a missing cwd pass
 * through unchanged. Used only to build the address shown to the resource service.
 */
function join(cwd: string | undefined, p: string): string {
  if (isAbsPath(p) || cwd === undefined || cwd === '') return p
  return `${cwd.replace(/[\\/]+$/u, '')}${/^[A-Za-z]:[\\/]/.test(cwd) && cwd.includes('\\') ? '\\' : '/'}${p.replace(/^(?:\.?[\\/])+/u, '')}`
}

/**
 * Build the right-sidebar resource address for one evidence file reference.
 *
 * The resolved path is normalized to `/` separators (Windows paths included) before
 * segment encoding. An optional host id is appended as `?host=...` for remote sessions.
 * @param sessionId - conversation that owns the evidence record.
 * @param cwd - session working directory used to resolve relative paths.
 * @param p - file path, absolute or relative to `cwd`.
 * @param hostId - optional remote host id from the working-directory projection.
 * @returns the `dsh-resource://file/session/...` address.
 */
export function fileAddressFor(sessionId: string, cwd: string | undefined, p: string, hostId?: string): string {
  const x = join(cwd, p).replace(/\\/g, '/').replace(/^(?:\.\/)+/u, '')
  return `${PREFIX}session/${enc(sessionId)}/${encPath(x)}${hostId === undefined || hostId === '' ? '' : `?host=${encodeURIComponent(hostId)}`}`
}

/**
 * Split an optional trailing `:line` (or `:line:column`) off an evidence reference.
 *
 * Only a trailing `:digits` or `:digits:digits` is treated as a location, and only when
 * the line is a positive integer; the column is dropped because `openResource` accepts
 * only `{ line }`. Anything else (plain paths, Windows drive prefixes, `:0`, non-numeric
 * suffixes) is returned as the path unchanged.
 * @param ref - evidence reference, e.g. `src/client/sections.tsx:232`.
 * @returns the path plus an optional 1-based line number.
 */
export function parseFileRef(ref: string): { path: string; line?: number } {
  const m = /^(.*?):(\d+)(?::(\d+))?$/u.exec(ref)
  if (m === null) return { path: ref }
  const line = Number(m[2])
  return Number.isInteger(line) && line >= 1 ? { path: m[1]!, line } : { path: ref }
}
