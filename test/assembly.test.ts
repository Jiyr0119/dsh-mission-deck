/**
 * Guards the identity strings that must never drift apart.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CARD_TOOL_NAMES, PACKAGE_NAME, parseSnapshot, formatCard, emptySnapshot } from '../src/shared'

const root = process.cwd()
const read = (file: string): string => readFileSync(resolve(root, file), 'utf8')

describe('assembly identity', () => {
  it('agrees on the package name across the manifest, shared constants and the bundler', () => {
    const manifest = JSON.parse(read('package.json')) as { name: string, main: string }
    expect(manifest.name).toBe(PACKAGE_NAME)
    expect(read('tsdown.config.ts')).toContain(`const ID = '${PACKAGE_NAME}'`)
    expect(manifest.main).toBe('lib/index.js')
  })

  it('declares the client bundle and the slot owner the card needs', () => {
    const manifest = JSON.parse(read('package.json')) as {
      exports: Record<string, { default: string } | undefined>
      dsh: { bundle?: { patch?: string }, client?: { platform?: string, inject?: string[] } }
    }
    expect(manifest.dsh.bundle?.patch).toBe('./cordis.patch.yml')
    expect(manifest.exports['./client']?.default).toBe('./lib/client.js')
    expect(manifest.dsh.client?.platform).toBe('web')
    expect(manifest.dsh.client?.inject).toContain('@deepseek-ai/dsh-client-ui-tool')
    expect(manifest.dsh.client?.inject).toContain('@deepseek-ai/dsh-client-ui-sidebar-right')
    expect(manifest.dsh.client?.inject).toContain('@deepseek-ai/dsh-client-ui-session-panel')
  })

  it('quotes the scoped package name in the composition patch', () => {
    const patch = read('cordis.patch.yml')
    expect(patch).toContain(`name: '${PACKAGE_NAME}'`)
    expect(patch).not.toMatch(/name:\s+@/u)
  })

  it('claims exactly one release line', () => {
    const manifest = JSON.parse(read('package.json')) as { engines?: { dsh?: string } }
    const range = /^>=0\.(\d+)\.\S+ <0\.(\d+)\.0-0$/u.exec(manifest.engines?.dsh ?? '')
    expect(range).not.toBeNull()
    expect(Number(range?.[2])).toBe(Number(range?.[1]) + 1)
  })

  it('registers a card for every tool it ships', () => {
    const source = read('src/client/index.tsx')
    for (const tool of CARD_TOOL_NAMES) expect(source).toContain('CARD_TOOL_NAMES')
    expect(CARD_TOOL_NAMES).toEqual(['mission_start', 'mission_evidence', 'mission_status', 'mission_close', 'mission_plan', 'mission_review'])
  })
})

interface Manifest {
  version: string
  engines?: { dsh?: string }
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

describe('DSH 0.4 release metadata', () => {
  it('targets 0.4.0-rc.1 with the matching cordis and platform devDependency ranges', () => {
    const manifest = JSON.parse(read('package.json')) as Manifest
    expect(manifest.version).toBe('0.10.1')
    expect(manifest.engines?.dsh).toBe('>=0.4.0-rc.1 <0.5.0-0')
    expect(manifest.devDependencies?.['@deepseek-ai/cordis']).toBe('~4.3.0')
    expect(manifest.peerDependencies?.['@deepseek-ai/cordis']).toBe('~4.3.0')
    expect(manifest.devDependencies?.['@deepseek-ai/dsh-typert-protocol']).toBe('0.4.0-rc.1')
  })

  it('pins the compatibility matrix to 0.4.0-rc.1', () => {
    const workflow = read('.github/workflows/compat.yml')
    expect(workflow).toContain('# pinned-dsh: 0.4.0-rc.1')
    expect(workflow).toContain('name: dsh pinned (0.4.0-rc.1)')
    expect(workflow).toContain('run: node scripts/compat.mjs --dsh 0.4.0-rc.1')
    expect(workflow).not.toContain('0.3.0-rc.5')
    const helper = read('scripts/compat.mjs')
    expect(helper).toContain('0.4.0-rc.1')
    expect(helper).not.toContain('0.3.0-rc.5')
  })

  it('keeps the docs and changelog on the same release', () => {
    expect(read('CHANGELOG.md').startsWith('# Changelog\n\n## 0.10.1 — 2026-12-29\n')).toBe(true)
    expect(read('docs/DETAIL.md').startsWith('# Mission Deck — design notes (v0.10.1)')).toBe(true)
    expect(read('docs/DETAIL.zh.md').startsWith('# 任务舱 · 设计说明（v0.10.1）')).toBe(true)
    expect(read('docs/COMPARISON.md').startsWith('# Mission Deck vs. Tower (and the neighbours) — v0.10.1')).toBe(true)
    expect(read('docs/COMPARISON.zh.md').startsWith('# 任务舱 vs Tower（以及邻居们）— v0.10.1')).toBe(true)
    for (const file of ['README.md', 'README.zh.md']) {
      expect(read(file)).toContain('![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.x-4c8dff)')
    }
    expect(read('README.md')).toContain('**v0.10.1 (current)**')
    expect(read('README.zh.md')).toContain('**v0.10.1（当前）**')
  })
})

describe('snapshot wire format', () => {
  it('round-trips a snapshot through the text the tool returns', () => {
    const text = JSON.stringify(emptySnapshot())
    expect(parseSnapshot(text)?.empty).toBe(true)
    expect(parseSnapshot('not json')).toBeNull()
    expect(parseSnapshot('{"v":2}')).toBeNull()
  })

  it('formats an empty card without claiming work was done', () => {
    expect(formatCard(emptySnapshot())).toContain('还没有任务')
  })
})

describe('DSH plugin family cross-links', () => {
  const slugs = [
    'dsh-workspace-explorer', 'dsh-git-review', 'dsh-service-console',
    'dsh-write-gate', 'dsh-plugin-starter', 'dsh-mission-deck',
  ]

  it('README lists every other plugin in the family with GitHub links', () => {
    const readme = read('README.zh.md')
    expect(readme).toContain('<!-- family:start -->')
    for (const slug of slugs.filter((s) => s !== 'dsh-mission-deck')) {
      expect(readme).toContain(`https://github.com/Jiyr0119/${slug}`)
      expect(readme).toContain(`https://www.npmjs.com/package/@jiyr0119/${slug}`)
    }
    expect(readme).not.toContain('https://github.com/Jiyr0119/dsh-mission-deck) ·')
  })

  it('README carries the badge block with license, npm and DSH tags', () => {
    for (const file of ['README.zh.md', 'README.md']) {
      const readme = read(file)
      expect(readme).toContain('<!-- badges:start -->')
      expect(readme).toContain('https://img.shields.io/github/license/Jiyr0119/dsh-mission-deck')
      expect(readme).toContain('https://img.shields.io/npm/v/@jiyr0119/dsh-mission-deck')
      expect(readme).toContain('https://img.shields.io/npm/dt/@jiyr0119/dsh-mission-deck')
      expect(readme).toContain('https://github.com/Jiyr0119/dsh-mission-deck/actions/workflows/ci.yml/badge.svg')
    }
  })

  it('plugin detail docs carry the family links footer', () => {
    for (const file of ['docs/DETAIL.zh.md', 'docs/DETAIL.md']) {
      const doc = read(file)
      expect(doc).toContain('<!-- family-links:start -->')
      for (const slug of slugs.filter((s) => s !== 'dsh-mission-deck')) {
        expect(doc).toContain(`https://github.com/Jiyr0119/${slug}`)
      }
    }
  })
})
