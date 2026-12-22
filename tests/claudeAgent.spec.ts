import { test, expect } from './fixtures'

/**
 * Claude Agent provider against the REAL Claude Code installed on this machine.
 *
 * Opt-in (`NOVAPAD_CLAUDE_SMOKE=1 pnpm test:e2e tests/claudeAgent.spec.ts`): it needs `claude`
 * installed and signed in, and the last step spends one short Haiku turn on that account.
 * CI has neither, so it is skipped there. Pure logic is covered by tests/unit/claudeAgentLogic.test.ts.
 */
test.skip(!process.env.NOVAPAD_CLAUDE_SMOKE, 'Set NOVAPAD_CLAUDE_SMOKE=1 to run against a local Claude Code')

test.use({ app: { config: { aiEnabled: true, aiProvider: 'claude-agent', aiModel: 'haiku' } } })

interface StreamEvent {
  channel: string
  requestId: string
  text?: string
  error?: string
}

test('Claude Agent finds Claude Code, reads the account without a message, and answers', async ({ page }) => {
  await test.step('status reports the local install and offers no key field', async () => {
    const status = await page.evaluate(() => window.api.ai.status('claude-agent'))
    expect(status).toMatchObject({ hasKey: true, auth: 'claudeCode' })
    expect(status.hint).toMatch(/^v\d+\.\d+\.\d+$/)

    const setKey = await page.evaluate(() => window.api.ai.setKey('claude-agent', 'sk-ant-should-not-store'))
    expect(setKey.error).toMatch(/Claude Code sign-in/)
  })

  await test.step('Test lists the account models with no turn spent', async () => {
    const res = await page.evaluate(() => window.api.ai.test('claude-agent'))
    expect(res.error).toBeNull()
    expect(res.ok).toBe(true)
    expect(res.models.map((m) => m.id)).toEqual(expect.arrayContaining(['haiku', 'sonnet']))
  })

  await test.step('the provider list offers Claude Agent', async () => {
    const providers = await page.evaluate(() => window.api.ai.providers())
    expect(providers).toContainEqual(expect.objectContaining({ id: 'claude-agent', label: 'Claude Agent', auth: 'claudeCode' }))
  })

  await test.step('a chat turn streams text and finishes', async () => {
    const events = await page.evaluate(async () => {
      const seen: StreamEvent[] = []
      const offs = ['ai:stream-chunk', 'ai:stream-done', 'ai:stream-error'].map((channel) =>
        window.api.on(channel, (payload) => seen.push({ channel, ...(payload as Omit<StreamEvent, 'channel'>) }))
      )
      const { requestId, error } = await window.api.ai.send('claude-agent', {
        mode: 'chat',
        prompt: 'Reply with exactly the word: pong',
        context: null,
        contextLabel: null,
        history: [],
        model: 'haiku'
      })
      if (!requestId) throw new Error(error ?? 'no request id')
      const deadline = Date.now() + 120_000
      while (!seen.some((e) => e.requestId === requestId && e.channel !== 'ai:stream-chunk')) {
        if (Date.now() > deadline) break
        await new Promise((r) => setTimeout(r, 200))
      }
      offs.forEach((off) => off())
      return seen.filter((e) => e.requestId === requestId)
    })

    const end = events.at(-1)
    expect(end?.error).toBeUndefined()
    expect(end?.channel).toBe('ai:stream-done')
    const text = events.filter((e) => e.channel === 'ai:stream-chunk').map((e) => e.text).join('')
    expect(text.toLowerCase()).toContain('pong')
  })
})
