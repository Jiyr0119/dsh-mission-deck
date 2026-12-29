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
/**
 * Whether a path is absolute (Unix `/...`, Windows `C:\...` / `C:/...`, UNC `\\...`).
 * @param p - path to classify.
 * @returns true when the path does not need a working directory.
 */
export declare const isAbsPath: (p: string) => boolean;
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
export declare function fileAddressFor(sessionId: string, cwd: string | undefined, p: string, hostId?: string): string;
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
export declare function parseFileRef(ref: string): {
    path: string;
    line?: number;
};
