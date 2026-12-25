#!/usr/bin/env node
/**
 * Compatibility-matrix helper for `@jiyr0119/dsh-mission-deck`.
 *
 * `.github/workflows/compat.yml` has two moving parts that must not drift:
 *
 * - `--probe <tag...>` asks the npm registry whether a dist-tag of the single platform
 *   devDependency (`@deepseek-ai/dsh-typert-protocol`) exists and resolves to a
 *   published version, then emits `tag=true|false` lines for GitHub Actions (and appends
 *   them to `$GITHUB_OUTPUT` when set). A missing or unresolvable tag is `false` plus a
 *   notice; a registry that cannot be reached (or answers with a real error) is a
 *   non-zero exit, because the workflow treats that as a failure rather than a skip.
 * - `--dsh <version|next|alpha>` points `package.json`'s platform devDependency at a DSH
 *   version. Moving tags are resolved through the registry first; exact versions work
 *   offline. When the target is an exact version, the pinned leg in `compat.yml` (its
 *   job name, `--dsh` argument and pinned-version comment) is kept in sync too. The
 *   `@deepseek-ai/cordis` range is left alone: it is a peer/dev range the workflow does
 *   not guess about.
 *
 * `--dry-run` reports what would change without writing anything. No dependencies: Node
 * 22+ built-ins only (`fetch`, `node:fs`, `node:path`).
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Project root: one level above `scripts/`. */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The one platform devDependency the matrix moves. */
const PLATFORM_DEP = '@deepseek-ai/dsh-typert-protocol'

/** Package whose dist-tags `--probe` and `--dsh <tag>` read. */
const REGISTRY_PACKAGE = PLATFORM_DEP

/** Registry used when neither `--registry` nor the npm environment overrides it. */
const DEFAULT_REGISTRY = 'https://registry.npmjs.org'

/** Dist-tags probed when `--probe` is given no tag names. */
const DEFAULT_PROBE_TAGS = ['next', 'alpha']

/** Per-request timeout, in milliseconds. */
const DEFAULT_TIMEOUT_MS = 15000

/** Semver 2.0.0 (the parts npm versions use; strict enough to reject prose). */
const SEMVER_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u

/** Dist-tag names `--dsh` accepts (npm allows letters, digits, dots, dashes, underscores). */
const DSH_TAG_RE = /^[A-Za-z][A-Za-z0-9._-]*$/u

/** Dist-tag names `--probe` accepts: also valid GitHub Actions output ids. */
const OUTPUT_TAG_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/u

/** The pinned leg's `name:` and `run:` lines, as written in `compat.yml`. */
const PINNED_NAME_RE = /^(\s*name:\s*dsh pinned \()([^)]+)(\)\s*)$/mu
const PINNED_RUN_RE = /^(\s*run:\s*node scripts\/compat\.mjs --dsh )(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(\s*)$/mu
const PINNED_COMMENT_RE = /^(\s*#\s*pinned-dsh:\s*)(\S+)(\s*)$/mu

const HELP = `compat.mjs — compatibility-matrix helper for @jiyr0119/dsh-mission-deck

Usage:
  node scripts/compat.mjs --probe [tag...]
      Check npm dist-tags of ${REGISTRY_PACKAGE} (default tags: ${DEFAULT_PROBE_TAGS.join(' ')}).
      Prints "tag=true|false" lines and appends them to $GITHUB_OUTPUT when set.
      A missing/unresolvable tag is false plus a notice; an unreachable registry fails.

  node scripts/compat.mjs --dsh <version|dist-tag>
      Point package.json's ${PLATFORM_DEP} devDependency at a DSH version.
      Dist-tags (next, alpha, ...) are resolved through the registry; exact versions
      (e.g. 0.3.0-rc.5) need no network. With an exact version, the pinned leg in
      .github/workflows/compat.yml (name, --dsh argument, pinned-dsh comment) is
      synced to the same version. @deepseek-ai/cordis is left unchanged.

  node scripts/compat.mjs --help

Options:
  --dry-run            Show what would change without writing files or $GITHUB_OUTPUT.
  --registry <url>     npm registry to query (default: $npm_config_registry or ${DEFAULT_REGISTRY}).
  --timeout <ms>       Per-request registry timeout (default: ${DEFAULT_TIMEOUT_MS}).

Examples:
  node scripts/compat.mjs --probe next alpha
  node scripts/compat.mjs --dsh 0.3.0-rc.5 --dry-run
  node scripts/compat.mjs --dsh next
`

/** A user-facing failure: printed without a stack trace, exits non-zero. */
class CliError extends Error {
  /**
   * @param {string} message - what went wrong.
   * @param {string} [hint] - one concrete next step.
   */
  constructor(message, hint) {
    super(message)
    this.name = 'CliError'
    this.hint = hint
  }
}

/**
 * Throw a user-facing error.
 * @param {string} message - what went wrong.
 * @param {string} [hint] - one concrete next step.
 * @returns {never} never returns.
 */
function fail(message, hint) {
  throw new CliError(message, hint)
}

/**
 * Sleep for a short retry delay.
 * @param {number} ms - milliseconds.
 * @returns {Promise<void>} resolves after the delay.
 */
function delay(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

/**
 * Print a GitHub Actions notice (readable locally as well) to stderr.
 * @param {string} message - notice text.
 */
function notice(message) {
  const prefix = process.env.GITHUB_ACTIONS === 'true' ? '::notice::' : 'notice: '
  process.stderr.write(`${prefix}${message}\n`)
}

/**
 * Print a warning to stderr.
 * @param {string} message - warning text.
 */
function warn(message) {
  process.stderr.write(`warning: ${message}\n`)
}

/**
 * Whether a string is an exact semantic version.
 * @param {string} value - candidate.
 * @returns {boolean} true when it parses as semver.
 */
function isSemver(value) {
  return typeof value === 'string' && SEMVER_RE.test(value)
}

/**
 * Parse the command line.
 * @param {string[]} argv - arguments after the node script.
 * @returns {{help: boolean, dryRun: boolean, mode: 'probe'|'dsh'|null, tags: string[], dsh: string|null, registry: string, timeoutMs: number}} parsed options.
 */
function parseArgs(argv) {
  const envRegistry = process.env.npm_config_registry || process.env.NPM_CONFIG_REGISTRY || ''
  const envTimeout = process.env.COMPAT_TIMEOUT_MS || ''
  const opts = {
    help: false,
    dryRun: false,
    mode: null,
    tags: [],
    dsh: null,
    registry: envRegistry.trim() === '' ? DEFAULT_REGISTRY : envRegistry.trim(),
    timeoutMs: envTimeout.trim() === '' ? DEFAULT_TIMEOUT_MS : Number(envTimeout),
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      opts.help = true
    } else if (arg === '--dry-run') {
      opts.dryRun = true
    } else if (arg === '--probe') {
      if (opts.mode !== null) fail(`--probe cannot be combined with --${opts.mode}`, 'run one mode per invocation; see --help')
      opts.mode = 'probe'
    } else if (arg === '--dsh' || arg.startsWith('--dsh=')) {
      if (opts.mode !== null) fail(`--dsh cannot be combined with --${opts.mode}`, 'run one mode per invocation; see --help')
      const value = arg === '--dsh' ? argv[++i] : arg.slice('--dsh='.length)
      if (typeof value !== 'string' || value === '' || value.startsWith('-')) {
        fail('--dsh needs a target version or dist-tag', 'for example: node scripts/compat.mjs --dsh 0.3.0-rc.5 or --dsh next')
      }
      opts.mode = 'dsh'
      opts.dsh = value.trim()
    } else if (arg === '--registry' || arg.startsWith('--registry=')) {
      const value = arg === '--registry' ? argv[++i] : arg.slice('--registry='.length)
      if (typeof value !== 'string' || value.trim() === '') {
        fail('--registry needs a URL', `for example: --registry ${DEFAULT_REGISTRY}`)
      }
      opts.registry = value.trim()
    } else if (arg === '--timeout' || arg.startsWith('--timeout=')) {
      const value = arg === '--timeout' ? argv[++i] : arg.slice('--timeout='.length)
      const ms = Number(value)
      if (!Number.isFinite(ms) || ms <= 0) fail(`--timeout needs a positive number of milliseconds, got "${value ?? ''}"`)
      opts.timeoutMs = ms
    } else if (arg.startsWith('-')) {
      fail(`unknown option "${arg}"`, 'run with --help for usage')
    } else if (opts.mode === 'probe') {
      opts.tags.push(arg)
    } else if (opts.mode === 'dsh') {
      fail(`unexpected argument "${arg}" after --dsh`, 'pass exactly one target, e.g. --dsh next')
    } else {
      fail(`unexpected argument "${arg}"`, 'run with --help for usage')
    }
  }

  if (!opts.help) {
    if (opts.mode === null) fail('no mode given', 'use --probe [tag...] or --dsh <version|dist-tag>; see --help')
    if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs <= 0) fail('timeout must be a positive number of milliseconds')
    try {
      const url = new URL(opts.registry)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('unsupported protocol')
    } catch {
      fail(`invalid registry URL "${opts.registry}"`, `expected an http(s) URL, for example ${DEFAULT_REGISTRY}`)
    }
    opts.registry = opts.registry.replace(/\/+$/u, '')
    if (opts.mode === 'probe') {
      if (opts.tags.length === 0) opts.tags = [...DEFAULT_PROBE_TAGS]
      for (const tag of opts.tags) {
        if (!OUTPUT_TAG_RE.test(tag)) {
          fail(`invalid probe tag "${tag}"`, 'use a dist-tag name that is also a valid GitHub Actions output id ([A-Za-z_][A-Za-z0-9_-]*)')
        }
      }
    }
  }
  return opts
}

/**
 * Encode a package name for a registry URL (`@scope/name` → `@scope%2Fname`).
 * @param {string} name - npm package name.
 * @returns {string} URL path segment.
 */
function encodePackage(name) {
  if (name.startsWith('@')) {
    const [scope, rest, ...more] = name.slice(1).split('/')
    if (rest !== undefined && more.length === 0) return `@${encodeURIComponent(scope)}%2F${encodeURIComponent(rest)}`
  }
  return encodeURIComponent(name)
}

/**
 * Classify a fetch/body failure as a registry-unreachable error with a useful cause.
 * @param {string} url - request URL.
 * @param {unknown} error - thrown value.
 * @param {number} timeoutMs - configured timeout.
 * @returns {CliError} user-facing error.
 */
function networkError(url, error, timeoutMs) {
  const aborted = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
  const cause = error instanceof Error ? error.cause : undefined
  const code = cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : ''
  const causeMessage = cause instanceof Error ? cause.message : ''
  const detail = aborted
    ? `timed out after ${timeoutMs} ms`
    : [code, causeMessage || (error instanceof Error ? error.message : String(error))].filter(Boolean).join(': ')
  return new CliError(
    `cannot reach the npm registry at ${url} (${detail})`,
    'check network access or pass --registry <url>; --probe and --dsh <dist-tag> need a reachable registry, while --dsh <exact version> works offline',
  )
}

/**
 * Fetch JSON with a timeout, one retry for network/5xx/429 failures, and no body on 404.
 * @param {string} url - request URL.
 * @param {{accept: string, timeoutMs: number}} options - request options.
 * @returns {Promise<{found: boolean, status: number, body?: unknown}>} result; `found` is false on 404.
 */
async function fetchJson(url, options) {
  const { accept, timeoutMs } = options
  let lastError = null
  for (let attempt = 0; attempt <= 1; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      let response
      try {
        response = await fetch(url, { headers: { accept }, signal: controller.signal })
      } catch (error) {
        lastError = networkError(url, error, timeoutMs)
        if (attempt < 1) {
          await delay(500)
          continue
        }
        throw lastError
      }
      if (response.status === 404) return { found: false, status: 404 }
      if (response.status === 406 || response.status === 415) return { found: false, status: response.status }
      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500
        const detail = await response.text().catch(() => '')
        lastError = new CliError(
          `npm registry answered HTTP ${response.status} for ${url}${detail === '' ? '' : `: ${detail.trim().slice(0, 160)}`}`,
          'the registry is reachable but refused the request; retry later or pass --registry <url>',
        )
        if (retryable && attempt < 1) {
          await delay(700)
          continue
        }
        throw lastError
      }
      try {
        return { found: true, status: response.status, body: await response.json() }
      } catch (error) {
        if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
          lastError = networkError(url, error, timeoutMs)
          if (attempt < 1) {
            await delay(500)
            continue
          }
          throw lastError
        }
        throw new CliError(
          `npm registry returned invalid JSON for ${url}: ${error instanceof Error ? error.message : String(error)}`,
          'retry the probe; if it keeps failing, check the registry mirror',
        )
      }
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError ?? new CliError(`request to ${url} failed`)
}

/**
 * Read the registry packument for the platform package.
 * @param {{registry: string, timeoutMs: number}} options - registry options.
 * @returns {Promise<Record<string, unknown> | null>} packument, or null when the package is absent.
 */
async function fetchPackument(options) {
  const base = options.registry.replace(/\/+$/u, '')
  const url = `${base}/${encodePackage(REGISTRY_PACKAGE)}`
  const abbreviated = 'application/vnd.npm.install-v1+json, application/json;q=0.9'
  let result = await fetchJson(url, { accept: abbreviated, timeoutMs: options.timeoutMs })
  if (!result.found && result.status === 406) {
    // A mirror that does not serve abbreviated metadata: ask for the full document.
    result = await fetchJson(url, { accept: 'application/json', timeoutMs: options.timeoutMs })
  }
  if (!result.found) {
    if (result.status === 404) return null
    fail(`npm registry does not serve metadata for ${REGISTRY_PACKAGE} at ${url}`, 'pass a npm-compatible --registry <url>')
  }
  const body = result.body
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    fail(`npm registry returned an unexpected response for ${REGISTRY_PACKAGE} at ${url}`, 'retry the probe; if it keeps failing, check the registry mirror')
  }
  return body
}

/**
 * Extract `dist-tags` and `versions` from a packument.
 * @param {Record<string, unknown>} meta - packument object.
 * @param {{registry: string}} options - registry options (for error text).
 * @returns {{distTags: Record<string, unknown>, versions: Record<string, unknown>, hasVersions: boolean}} normalized maps.
 */
function readPackument(meta, options) {
  if (!('dist-tags' in meta) && !('versions' in meta)) {
    fail(`npm registry returned unexpected metadata for ${REGISTRY_PACKAGE} on ${options.registry} (no dist-tags or versions)`, 'retry the probe; if it keeps failing, check the registry mirror')
  }
  const rawTags = meta['dist-tags']
  const rawVersions = meta.versions
  const distTags = typeof rawTags === 'object' && rawTags !== null && !Array.isArray(rawTags) ? rawTags : {}
  const hasVersions = typeof rawVersions === 'object' && rawVersions !== null && !Array.isArray(rawVersions)
  const versions = hasVersions ? rawVersions : {}
  return { distTags, versions, hasVersions }
}

/**
 * Whether a version is listed as published in the packument.
 * @param {{versions: Record<string, unknown>, hasVersions: boolean}} info - packument info.
 * @param {string} version - exact version.
 * @returns {boolean} true when listed (or when the registry returned no `versions`
 *   object at all, e.g. a dist-tags-only response, in which case the tag itself is the
 *   only thing that can be checked).
 */
function isPublished(info, version) {
  if (!info.hasVersions) return true
  return Object.prototype.hasOwnProperty.call(info.versions, version)
}

/**
 * Write `tag=true|false` lines to `$GITHUB_OUTPUT` when running in Actions.
 * @param {string[]} lines - output lines.
 * @param {boolean} dryRun - when true, do not touch the output file.
 */
function writeGithubOutput(lines, dryRun) {
  if (dryRun) return
  const target = process.env.GITHUB_OUTPUT
  if (typeof target !== 'string' || target === '') return
  try {
    appendFileSync(target, `${lines.join('\n')}\n`, { encoding: 'utf8' })
  } catch (error) {
    fail(
      `cannot append to $GITHUB_OUTPUT (${target}): ${error instanceof Error ? error.message : String(error)}`,
      'ensure GITHUB_OUTPUT points to a writable file, or run without it and read the stdout lines',
    )
  }
}

/**
 * Run `--probe`: answer whether each dist-tag exists and resolves to a published version.
 * @param {{tags: string[], registry: string, timeoutMs: number, dryRun: boolean}} opts - parsed options.
 * @returns {Promise<number>} process exit code.
 */
async function runProbe(opts) {
  const meta = await fetchPackument(opts)
  /** @type {Array<[string, boolean]>} */
  const results = []
  if (meta === null) {
    for (const tag of opts.tags) {
      notice(`compat probe: ${REGISTRY_PACKAGE} was not found on ${opts.registry}; treating dist-tag "${tag}" as unavailable and skipping the ${tag} leg`)
      results.push([tag, false])
    }
  } else {
    const info = readPackument(meta, opts)
    const available = Object.keys(info.distTags).sort().join(', ') || 'none'
    for (const tag of opts.tags) {
      const raw = info.distTags[tag]
      if (typeof raw !== 'string' || raw === '') {
        notice(`compat probe: dist-tag "${tag}" is missing for ${REGISTRY_PACKAGE} on ${opts.registry}; skipping the ${tag} leg (available: ${available})`)
        results.push([tag, false])
        continue
      }
      if (!isSemver(raw)) {
        notice(`compat probe: dist-tag "${tag}" resolves to "${raw}", which is not a valid version; skipping the ${tag} leg`)
        results.push([tag, false])
        continue
      }
      if (!isPublished(info, raw)) {
        notice(`compat probe: dist-tag "${tag}" points at ${raw}, which is not published on ${opts.registry}; skipping the ${tag} leg`)
        results.push([tag, false])
        continue
      }
      results.push([tag, true])
    }
  }
  const lines = results.map(([tag, ok]) => `${tag}=${ok ? 'true' : 'false'}`)
  writeGithubOutput(lines, opts.dryRun)
  process.stdout.write(`${lines.join('\n')}\n`)
  return 0
}

/**
 * Rewrite the pinned leg in `compat.yml` to an exact version.
 * @param {string} text - current workflow text.
 * @param {string} version - exact version to pin.
 * @param {string} fileLabel - path used in error messages.
 * @returns {{text: string, changed: boolean}} updated text.
 */
function syncWorkflowPinned(text, version, fileLabel) {
  let next = text
  if (!PINNED_NAME_RE.test(next)) {
    fail(`${fileLabel}: cannot find the pinned job name (expected "name: dsh pinned (<version>)")`, 'restore the pinned job name in compat.yml or update scripts/compat.mjs')
  }
  next = next.replace(PINNED_NAME_RE, (_match, before, _old, after) => `${before}${version}${after}`)
  if (!PINNED_RUN_RE.test(next)) {
    fail(`${fileLabel}: cannot find the pinned leg's "run: node scripts/compat.mjs --dsh <version>" line`, 'restore the pinned leg in compat.yml or update scripts/compat.mjs')
  }
  next = next.replace(PINNED_RUN_RE, (_match, before, _old, after) => `${before}${version}${after}`)
  if (PINNED_COMMENT_RE.test(next)) {
    next = next.replace(PINNED_COMMENT_RE, (_match, before, _old, after) => `${before}${version}${after}`)
  } else {
    warn(`${fileLabel}: no "# pinned-dsh: <version>" comment to update; only the job name and --dsh argument were synced`)
  }
  return { text: next, changed: next !== text }
}

/**
 * Run `--dsh`: point package.json at a DSH version and keep the pinned workflow leg in sync.
 * @param {{dsh: string, registry: string, timeoutMs: number, dryRun: boolean}} opts - parsed options.
 * @returns {Promise<number>} process exit code.
 */
async function runDsh(opts) {
  const target = opts.dsh
  let resolved
  let kind
  if (isSemver(target)) {
    resolved = target
    kind = 'version'
  } else {
    if (!DSH_TAG_RE.test(target)) {
      fail(`"${target}" is neither an exact version nor a dist-tag`, 'pass a version like 0.3.0-rc.5, or a dist-tag like next or alpha')
    }
    const meta = await fetchPackument(opts)
    if (meta === null) {
      fail(`${REGISTRY_PACKAGE} was not found on ${opts.registry}; cannot resolve dist-tag "${target}"`, `pass an exact version instead, for example --dsh 0.3.0-rc.5, or check --registry`)
    }
    const info = readPackument(meta, opts)
    const raw = info.distTags[target]
    const available = Object.keys(info.distTags).sort().join(', ') || 'none'
    if (typeof raw !== 'string' || raw === '') {
      fail(`dist-tag "${target}" is missing for ${REGISTRY_PACKAGE} on ${opts.registry}`, `available dist-tags: ${available}; pass an exact version instead, for example --dsh 0.3.0-rc.5`)
    }
    if (!isSemver(raw)) {
      fail(`dist-tag "${target}" resolves to "${raw}", which is not a valid version`, 'pass an exact version instead, for example --dsh 0.3.0-rc.5')
    }
    if (!isPublished(info, raw)) {
      fail(`dist-tag "${target}" points at ${raw}, which is not published on ${opts.registry}`, 'wait for the tag to be published, or pass an exact version that exists')
    }
    resolved = raw
    kind = 'tag'
  }

  const pkgPath = join(ROOT, 'package.json')
  if (!existsSync(pkgPath)) {
    fail(`package.json not found at ${pkgPath}`, 'run this script from inside the @jiyr0119/dsh-mission-deck repository')
  }
  let pkg
  let rawPkg
  try {
    rawPkg = readFileSync(pkgPath, 'utf8')
    pkg = JSON.parse(rawPkg)
  } catch (error) {
    fail(`cannot read/parse ${pkgPath}: ${error instanceof Error ? error.message : String(error)}`, 'fix package.json, then retry')
  }
  if (typeof pkg !== 'object' || pkg === null || Array.isArray(pkg)) fail(`${pkgPath} is not a JSON object`, 'fix package.json, then retry')
  const devDeps = pkg.devDependencies
  if (typeof devDeps !== 'object' || devDeps === null || Array.isArray(devDeps) || typeof devDeps[PLATFORM_DEP] !== 'string') {
    fail(`${pkgPath} has no "${PLATFORM_DEP}" entry in devDependencies`, 'add it back to devDependencies, then retry')
  }
  const previous = devDeps[PLATFORM_DEP]
  const pkgChanged = previous !== resolved
  devDeps[PLATFORM_DEP] = resolved
  const nextPkg = `${JSON.stringify(pkg, null, 2)}\n`

  const workflowPath = join(ROOT, '.github', 'workflows', 'compat.yml')
  let workflow = null
  if (kind === 'version') {
    if (existsSync(workflowPath)) {
      const rawWorkflow = readFileSync(workflowPath, 'utf8')
      const synced = syncWorkflowPinned(rawWorkflow, resolved, '.github/workflows/compat.yml')
      workflow = { path: workflowPath, text: synced.text, changed: synced.changed }
    } else {
      warn(`.github/workflows/compat.yml not found under ${ROOT}; pinned workflow references were not synced`)
    }
  }

  const lines = []
  const prefix = opts.dryRun ? '[dry-run] ' : ''
  lines.push(`${prefix}${PLATFORM_DEP}: ${previous} -> ${resolved}${kind === 'tag' ? ` (resolved from dist-tag "${target}")` : ''}`)
  if (workflow !== null) {
    lines.push(`${prefix}.github/workflows/compat.yml: pinned leg ${workflow.changed ? `-> ${resolved}` : `already at ${resolved}`}`)
  } else if (kind === 'tag') {
    lines.push(`${prefix}.github/workflows/compat.yml: left untouched (pinned leg stays on its exact version; only exact versions sync it)`)
  }

  if (opts.dryRun) {
    for (const line of lines) process.stdout.write(`${line}\n`)
    return 0
  }

  if (pkgChanged || nextPkg !== rawPkg) {
    try {
      writeFileSync(pkgPath, nextPkg, { encoding: 'utf8' })
    } catch (error) {
      fail(`cannot write ${pkgPath}: ${error instanceof Error ? error.message : String(error)}`, 'check file permissions, then retry')
    }
  }
  if (workflow !== null && workflow.changed) {
    try {
      writeFileSync(workflow.path, workflow.text, { encoding: 'utf8' })
    } catch (error) {
      fail(`cannot write ${workflow.path}: ${error instanceof Error ? error.message : String(error)}`, 'check file permissions, then retry')
    }
  }

  for (const line of lines) process.stdout.write(`${line}\n`)
  if (!pkgChanged && (workflow === null || !workflow.changed)) {
    process.stdout.write(`${prefix}nothing to change: already at ${resolved}\n`)
  }
  return 0
}

/**
 * Main entry: parse, dispatch and print a clean error for user-facing failures.
 * @param {string[]} argv - arguments after the node script.
 * @returns {Promise<number>} process exit code.
 */
async function main(argv) {
  let opts
  try {
    opts = parseArgs(argv)
  } catch (error) {
    if (error instanceof CliError) {
      process.stderr.write(`compat: error: ${error.message}${error.hint === undefined ? '' : `\n  next: ${error.hint}`}\n`)
      return 2
    }
    throw error
  }
  if (opts.help) {
    process.stdout.write(HELP)
    return 0
  }
  try {
    if (opts.mode === 'probe') return await runProbe(opts)
    return await runDsh(opts)
  } catch (error) {
    if (error instanceof CliError) {
      process.stderr.write(`compat: error: ${error.message}${error.hint === undefined ? '' : `\n  next: ${error.hint}`}\n`)
      return 1
    }
    process.stderr.write(`compat: unexpected error: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
    return 1
  }
}

process.exitCode = await main(process.argv.slice(2))
