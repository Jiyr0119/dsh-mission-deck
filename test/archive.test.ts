import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MissionStore } from '../src/host/store'
import { CARD_INDEX_LIMIT, cardsDir, cardsIndexFile, findCard, readCards, writeCard, type CardEntry } from '../src/host/archive'

const dirs: string[] = []

async function tempStore(): Promise<MissionStore> {
  const dir = await mkdtemp(join(tmpdir(), 'mission-deck-archive-'))
  dirs.push(dir)
  return new MissionStore(dir)
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

function entry(id: string, extra: Partial<CardEntry> = {}): CardEntry {
  return {
    id,
    goal: `goal ${id}`,
    acceptance: ['one'],
    outcome: 'partial',
    summary: null,
    closedAt: '2026-12-22T00:00:00.000Z',
    cwd: '/repo',
    sessionId: 's1',
    covered: 0,
    total: 1,
    resumedFrom: null,
    ...extra,
  }
}

describe('card archive', () => {
  it('writes a markdown card and keeps the index bounded', async () => {
    const store = await tempStore()
    for (let i = 0; i < CARD_INDEX_LIMIT + 3; i += 1) {
      await writeCard(store, entry(`m-${i}`), `# card ${i}\n`)
    }
    const cards = await readCards(store)
    expect(cards).toHaveLength(CARD_INDEX_LIMIT)
    expect(cards[0]?.id).toBe(`m-${CARD_INDEX_LIMIT + 2}`)
    expect(await readFile(join(cardsDir(store), `m-${CARD_INDEX_LIMIT + 2}.md`), 'utf8')).toBe(`# card ${CARD_INDEX_LIMIT + 2}\n`)
  })

  it('replaces a card with the same id instead of duplicating it', async () => {
    const store = await tempStore()
    await writeCard(store, entry('m-1', { outcome: 'partial' }), '# old\n')
    await writeCard(store, entry('m-1', { outcome: 'delivered' }), '# new\n')
    const cards = await readCards(store)
    expect(cards).toHaveLength(1)
    expect(cards[0]?.outcome).toBe('delivered')
  })

  it('last prefers the same working directory, then the newest card', async () => {
    const store = await tempStore()
    await writeCard(store, entry('m-new', { cwd: '/other' }), '#\n')
    await writeCard(store, entry('m-same', { cwd: '/repo' }), '#\n')
    expect((await findCard(store, 'last', '/repo'))?.id).toBe('m-same')
    expect((await findCard(store, 'last', '/elsewhere'))?.id).toBe('m-same')
    expect((await findCard(store, 'last', null))?.id).toBe('m-same')
    expect((await findCard(store, 'm-new'))?.id).toBe('m-new')
    expect(await findCard(store, 'm-ghost')).toBeNull()
  })

  it('treats a corrupt index as an empty archive', async () => {
    const store = await tempStore()
    await writeCard(store, entry('m-1'), '#\n')
    await writeFile(cardsIndexFile(store), 'not json')
    expect(await readCards(store)).toEqual([])
    expect(await findCard(store, 'last')).toBeNull()
  })

  it('writes and reads the plan with the card, and old rows without one read back as null', async () => {
    const store = await tempStore()
    const plan = {
      steps: [{ id: 's1', text: '量基线' }, { id: 's2', text: '改索引' }],
      basis: '把搜索延迟降到 200ms 内',
    }
    await writeCard(store, entry('m-plan', { plan }), '#\n')
    const cards = await readCards(store)
    expect(cards[0]?.plan).toEqual(plan)

    // A pre-v0.8 index row has no plan field at all.
    const file = cardsIndexFile(store)
    const raw = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>[]
    raw.push({
      id: 'm-old', goal: 'old goal', acceptance: ['one'], outcome: 'partial', summary: null,
      closedAt: '2026-12-01T00:00:00.000Z', cwd: null, sessionId: 's0', covered: 0, total: 1, resumedFrom: null,
    })
    await writeFile(file, JSON.stringify(raw))
    const reread = await readCards(store)
    expect(reread.find((card) => card.id === 'm-old')).toMatchObject({ goal: 'old goal', plan: null })
    expect(reread.find((card) => card.id === 'm-plan')?.plan).toEqual(plan)
  })

  it('parses a malformed plan as null without dropping the card', async () => {
    const store = await tempStore()
    await writeCard(store, entry('m-1'), '#\n')
    const file = cardsIndexFile(store)
    const raw = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>[]
    const malformed: unknown[] = [
      'not-an-object',
      null,
      [],
      { steps: 'nope', basis: 'g' },
      { steps: [{ id: 's1', text: 'ok' }] },
      { steps: [{ id: 1, text: 'x' }], basis: 'g' },
      { steps: [{ id: 's1' }], basis: 'g' },
      { steps: [{ id: 's1', text: 'x' }], basis: 42 },
    ]
    raw[0] = { ...raw[0], plan: malformed[0] }
    for (const [index, plan] of malformed.entries()) {
      raw.push({
        id: `m-bad-${index}`, goal: 'g', acceptance: ['one'], outcome: 'partial', summary: null,
        closedAt: '2026-12-01T00:00:00.000Z', cwd: null, sessionId: 's0', covered: 0, total: 1, resumedFrom: null,
        plan,
      })
    }
    await writeFile(file, JSON.stringify(raw))
    const cards = await readCards(store)
    expect(cards.find((card) => card.id === 'm-1')?.plan).toBeNull()
    for (let index = 0; index < malformed.length; index += 1) {
      expect(cards.find((card) => card.id === `m-bad-${index}`)?.plan).toBeNull()
    }
  })
})
