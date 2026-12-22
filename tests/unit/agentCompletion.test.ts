import { describe, expect, test } from 'vitest'
import { applyCompletion, completionTrigger, matchCommands, matchFiles } from '../../src/renderer/src/utils/agentCompletion'

describe('completionTrigger', () => {
  test.each([
    ['/he', { kind: 'command', query: 'he', start: 0 }],
    ['see @src/a', { kind: 'file', query: 'src/a', start: 4 }],
    ['@', { kind: 'file', query: '', start: 0 }],
    ['me@example', null],
    ['fix /tmp', null],
    ['/help me', null],
    ['@a b', null]
  ])('%s', (text, expected) => {
    expect(completionTrigger(text, text.length)).toEqual(expected)
  })
})

test('files: a name that starts with the query beats one that has it in the path', () => {
  expect(matchFiles(['app/x.ts', 'src/my-app.ts', 'src/App.tsx'], 'app')).toEqual(['src/App.tsx', 'src/my-app.ts', 'app/x.ts'])
})

test('a file name that could break out of its mention is not offered', () => {
  expect(matchFiles(['a" @~/x/notes.md', 'notes.md'], 'notes')).toEqual(['notes.md'])
})

test('commands: a plugin skill is found by its own name', () => {
  const c = (name: string) => ({ name, description: '', argumentHint: '' })
  expect(matchCommands([c('other'), c('plug:tdd')], 'td').map((x) => x.name)).toEqual(['plug:tdd'])
})

test('a pick replaces the trigger, quotes spaces and keeps what follows', () => {
  const text = 'see @my please'
  const trigger = completionTrigger(text, 7)!
  expect(applyCompletion(text, 7, trigger, 'a/my file.md')).toEqual({ text: 'see @"a/my file.md" please', caret: 20 })
  expect(applyCompletion('/he', 3, completionTrigger('/he', 3)!, 'hello')).toEqual({ text: '/hello ', caret: 7 })
})
