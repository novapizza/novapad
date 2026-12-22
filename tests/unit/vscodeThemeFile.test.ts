import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { MAX_THEME_BYTES, readVscodeTheme } from '../../src/main/vscodeThemeFile'

let dir: string
const write = (name: string, text: string): string => {
  const p = path.join(dir, name)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, text)
  return p
}

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novapad-theme-')) })
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }) })

describe('readVscodeTheme', () => {
  test('reads JSON with comments, trailing commas and a BOM', () => {
    const p = write('t.json', '\uFEFF{\n // a comment\n "name": "T", "type": "dark",\n "colors": { "editor.background": "#000000", },\n}')
    expect(readVscodeTheme(p)).toMatchObject({ name: 'T', type: 'dark', colors: { 'editor.background': '#000000' } })
  })

  test('merges an include: own colours win, token rules append after the base', () => {
    write('base.json', JSON.stringify({ colors: { a: '#111111', b: '#222222' }, tokenColors: [{ scope: 'base' }] }))
    const p = write('t.json', JSON.stringify({ include: './base.json', colors: { b: '#333333' }, tokenColors: [{ scope: 'own' }] }))
    const t = readVscodeTheme(p)
    expect(t.colors).toEqual({ a: '#111111', b: '#333333' })
    expect(t.tokenColors).toEqual([{ scope: 'base' }, { scope: 'own' }])
  })

  test('follows an include into a subfolder', () => {
    write('sub/base.json', JSON.stringify({ colors: { a: '#111111' } }))
    const p = write('t.json', JSON.stringify({ include: 'sub/base.json' }))
    expect(readVscodeTheme(p).colors).toEqual({ a: '#111111' })
  })

  test('refuses an include outside the theme folder', () => {
    const p = write('themes/t.json', JSON.stringify({ include: '../secret.json' }))
    write('secret.json', '{}')
    expect(() => readVscodeTheme(p)).toThrow(/outside its own folder/)
  })

  test('refuses an include loop past the depth limit', () => {
    const p = write('t.json', JSON.stringify({ include: './t.json' }))
    expect(() => readVscodeTheme(p)).toThrow(/too deeply/)
  })

  test('refuses other extensions, oversized files and invalid JSON', () => {
    expect(() => readVscodeTheme(write('t.tmTheme', '{}'))).toThrow(/not a \.json theme/)
    expect(() => readVscodeTheme(write('big.json', `{"x":"${'a'.repeat(MAX_THEME_BYTES)}"}`))).toThrow(/larger than 2 MB/)
    expect(() => readVscodeTheme(write('bad.json', '{ "a": '))).toThrow(/not a valid theme file/)
    expect(() => readVscodeTheme(write('arr.json', '[1, 2]'))).toThrow(/not a JSON object/)
  })
})
