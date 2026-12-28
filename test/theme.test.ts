import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { toneText } from '../src/client/theme'

const clientDir = resolve(process.cwd(), 'src/client')
const sources = readdirSync(clientDir)
  .filter((name) => /\.(ts|tsx)$/u.test(name))
  .map((name) => readFileSync(join(clientDir, name), 'utf8'))
  .join('\n')

describe('client theme tokens', () => {
  it('uses the current DSH semantic tokens instead of the removed dark-only names', () => {
    for (const legacy of [
      '--dsw-alias-text-primary',
      '--dsw-alias-text-secondary',
      '--dsw-alias-text-tertiary',
      '--dsw-alias-border-secondary',
      '--dsw-alias-bg-secondary',
      '--dsw-alias-state-warning-primary',
    ]) {
      expect(sources).not.toContain(legacy)
    }
    for (const token of [
      '--dsw-alias-label-primary',
      '--dsw-alias-label-secondary',
      '--dsw-alias-label-tertiary',
      '--dsw-alias-border-l1',
      '--dsw-alias-border-l2',
      '--dsw-alias-card-fill',
      '--dsw-alias-state-success-primary',
      '--dsw-alias-state-warn-primary',
      '--dsw-alias-state-error-primary',
    ]) {
      expect(sources).toContain(token)
    }
  })

  it('mixes semantic state accents toward label-primary for text contrast', () => {
    expect(toneText('green')).toContain('color-mix')
    expect(toneText('green')).toContain('60%')
    expect(toneText('amber')).toContain('--dsw-alias-label-primary')
    expect(toneText('neutral')).toContain('--dsw-alias-label-secondary')
  })

  it('keeps the composer width variable on the composer dock and out of transcript cards', () => {
    // DSH 0.4 resets the two content-width variables inside the transcript message
    // column only; the composer and its dock are documented as unaffected.
    expect(sources).not.toContain('--dsh-chat-content-width')
    expect(readFileSync(resolve(clientDir, 'dock.tsx'), 'utf8')).toContain('--dsh-composer-card-max-width')
    expect(readFileSync(resolve(clientDir, 'card.tsx'), 'utf8')).not.toContain('--dsh-composer-card-max-width')
  })
})
