import { describe, expect, it } from 'vitest'
import { fileAddressFor, isAbsPath, parseFileRef } from '../src/client/file-address'

describe('isAbsPath', () => {
  it('recognizes Unix, Windows drive and UNC absolute paths', () => {
    expect(isAbsPath('/Users/me/repo/a.ts')).toBe(true)
    expect(isAbsPath('C:\\repo\\a.ts')).toBe(true)
    expect(isAbsPath('C:/repo/a.ts')).toBe(true)
    expect(isAbsPath('\\\\server\\share\\a.ts')).toBe(true)
  })

  it('treats relative paths and empty strings as non-absolute', () => {
    expect(isAbsPath('src/client/sections.tsx')).toBe(false)
    expect(isAbsPath('./src/a.ts')).toBe(false)
    expect(isAbsPath('../a.ts')).toBe(false)
    expect(isAbsPath('')).toBe(false)
  })
})

describe('parseFileRef', () => {
  it('keeps a plain path intact', () => {
    expect(parseFileRef('src/client/sections.tsx')).toEqual({ path: 'src/client/sections.tsx' })
    expect(parseFileRef('/Users/me/repo/src/a.ts')).toEqual({ path: '/Users/me/repo/src/a.ts' })
  })

  it('splits a trailing line number', () => {
    expect(parseFileRef('src/client/sections.tsx:232')).toEqual({ path: 'src/client/sections.tsx', line: 232 })
    expect(parseFileRef('/Users/me/repo/src/a.ts:1')).toEqual({ path: '/Users/me/repo/src/a.ts', line: 1 })
  })

  it('splits line:column but keeps only the line', () => {
    expect(parseFileRef('src/client/sections.tsx:12:4')).toEqual({ path: 'src/client/sections.tsx', line: 12 })
    expect(parseFileRef('src/client/sections.tsx:12:0')).toEqual({ path: 'src/client/sections.tsx', line: 12 })
  })

  it('does not split a zero or non-numeric suffix', () => {
    expect(parseFileRef('src/client/sections.tsx:0')).toEqual({ path: 'src/client/sections.tsx:0' })
    expect(parseFileRef('note: 12 tests passed')).toEqual({ path: 'note: 12 tests passed' })
    expect(parseFileRef('sha:abc1234')).toEqual({ path: 'sha:abc1234' })
    expect(parseFileRef('run:12:abc')).toEqual({ path: 'run:12:abc' })
  })

  it('does not mistake a Windows drive prefix for a line suffix', () => {
    expect(parseFileRef('C:\\repo\\a.ts')).toEqual({ path: 'C:\\repo\\a.ts' })
    expect(parseFileRef('C:\\repo\\a.ts:12')).toEqual({ path: 'C:\\repo\\a.ts', line: 12 })
    expect(parseFileRef('C:\\repo\\a.ts:12:4')).toEqual({ path: 'C:\\repo\\a.ts', line: 12 })
    expect(parseFileRef('C:\\12')).toEqual({ path: 'C:\\12' })
  })

  it('keeps an empty or colon-only reference unchanged', () => {
    expect(parseFileRef('')).toEqual({ path: '' })
    expect(parseFileRef('run_18')).toEqual({ path: 'run_18' })
  })
})

describe('fileAddressFor', () => {
  it('resolves a relative path against the Unix cwd', () => {
    expect(fileAddressFor('session-1', '/Users/me/repo', 'src/client/panel.tsx'))
      .toBe('dsh-resource://file/session/session-1//Users/me/repo/src/client/panel.tsx')
  })

  it('ignores the cwd for an absolute path', () => {
    expect(fileAddressFor('session-1', '/Users/me/repo', '/Users/other/a.ts'))
      .toBe('dsh-resource://file/session/session-1//Users/other/a.ts')
    expect(fileAddressFor('session-1', undefined, '/Users/other/a.ts'))
      .toBe('dsh-resource://file/session/session-1//Users/other/a.ts')
  })

  it('normalizes trailing slashes on the cwd and leading ./ on the path', () => {
    expect(fileAddressFor('session-1', '/Users/me/repo/', './src/a.ts'))
      .toBe('dsh-resource://file/session/session-1//Users/me/repo/src/a.ts')
    expect(fileAddressFor('session-1', '/Users/me/repo///', 'src/a.ts'))
      .toBe('dsh-resource://file/session/session-1//Users/me/repo/src/a.ts')
  })

  it('percent-encodes spaces, non-ASCII segments and the session id, keeping drive colons', () => {
    expect(fileAddressFor('session-1', '/Users/me/我的 项目', 'src/任务 卡.tsx'))
      .toBe('dsh-resource://file/session/session-1//Users/me/%E6%88%91%E7%9A%84%20%E9%A1%B9%E7%9B%AE/src/%E4%BB%BB%E5%8A%A1%20%E5%8D%A1.tsx')
    expect(fileAddressFor('sess:1/2', '/repo', 'a.ts'))
      .toBe('dsh-resource://file/session/sess:1%2F2//repo/a.ts')
    expect(fileAddressFor('session-1', '/repo', 'a#b?.ts'))
      .toBe('dsh-resource://file/session/session-1//repo/a%23b%3F.ts')
  })

  it('appends an encoded host query when a remote host id is present', () => {
    expect(fileAddressFor('session-1', '/repo', 'a.ts', 'host-1'))
      .toBe('dsh-resource://file/session/session-1//repo/a.ts?host=host-1')
    expect(fileAddressFor('session-1', '/repo', 'a.ts', 'remote host'))
      .toBe('dsh-resource://file/session/session-1//repo/a.ts?host=remote%20host')
  })

  it('normalizes Windows separators to / and keeps the drive colon', () => {
    expect(fileAddressFor('session-1', 'C:\\Users\\me\\repo', 'src\\a.ts'))
      .toBe('dsh-resource://file/session/session-1/C:/Users/me/repo/src/a.ts')
    expect(fileAddressFor('session-1', 'C:\\Users\\me\\repo', 'C:\\repo\\a.ts'))
      .toBe('dsh-resource://file/session/session-1/C:/repo/a.ts')
  })

  it('emits a double slash after the session id for a Unix root, never inside path segments', () => {
    const address = fileAddressFor('session-1', '/Users/me/repo', 'src/a.ts')
    expect(address.startsWith('dsh-resource://file/session/session-1//Users/me/repo/')).toBe(true)
    expect(address.slice('dsh-resource://file/session/session-1/'.length).slice(1)).not.toContain('//')
  })
})
