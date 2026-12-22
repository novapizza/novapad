import { describe, expect, test } from 'vitest'
import { chatStatus, chatTitle, EMPTY_CHAT, isBlankChat, mergeUnsent, type AgentChat } from '../../src/renderer/src/utils/agentChat'
import { EMPTY_TIMELINE } from '../../src/renderer/src/utils/agentTimeline'
import { isChatId } from '../../src/shared/claudeAgent'

const chat = (change: Partial<AgentChat> = {}): AgentChat => ({ ...EMPTY_CHAT, id: 'chat-1', ...change })
const message = (text: string) => ({ text, attachments: [{ kind: 'text' as const, name: `${text}.txt`, path: null, text }], context: null })
const said = (text: string, files: string[] = []) => ({ ...EMPTY_TIMELINE, items: [{ kind: 'user' as const, id: 'u', text, files }] })

test('unsent messages go back in the box in order, before what is typed', () => {
  const back = mergeUnsent(chat({ sending: message('one'), queue: [message('two')], draft: 'three' }))
  expect(back).toMatchObject({ sending: null, queue: [], draft: 'one\ntwo\nthree' })
  expect(back.draftAttachments.map((a) => a.name)).toEqual(['one.txt', 'two.txt'])
})

test('only a conversation with nothing said is blank', () => {
  expect(isBlankChat(chat({ draft: 'typing' }))).toBe(true)
  expect(isBlankChat(chat({ sending: message('x') }))).toBe(false)
  expect(isBlankChat(chat({ timeline: said('hi') }))).toBe(false)
})

describe('chatTitle', () => {
  test('its stored name, else its first words, else its files', () => {
    expect(chatTitle(chat({ title: 'Stored', timeline: said('hi') }))).toBe('Stored')
    expect(chatTitle(chat({ timeline: said('\n  Fix it\nplease') }))).toBe('Fix it')
    expect(chatTitle(chat({ timeline: said('', ['a.png']) }))).toBe('a.png')
    expect(chatTitle(chat())).toBe('New conversation')
  })
})

test('waiting for an answer says more than working', () => {
  const busy = { ...EMPTY_TIMELINE, isBusy: true }
  expect(chatStatus(chat({ timeline: busy }))).toBe('working')
  expect(chatStatus(chat({ timeline: { ...busy, asks: [{ id: 'a', kind: 'plan', plan: '' }] } }))).toBe('asking')
  expect(chatStatus(chat({ hasNews: true }))).toBe('news')
  expect(chatStatus(chat())).toBe('idle')
})

test.each([['chat-1', true], ['chat-', false], ['1:chat-1', false], [7, false], ['chat-1\n', false]])('isChatId(%j)', (id, ok) => {
  expect(isChatId(id)).toBe(ok)
})
