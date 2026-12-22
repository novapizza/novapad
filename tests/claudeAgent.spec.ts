import { test, expect } from './fixtures'

/**
 * Claude Agent provider against the REAL Claude Code installed on this machine.
 *
 * Opt-in (`NOVAPAD_CLAUDE_SMOKE=1 pnpm test:e2e tests/claudeAgent.spec.ts`): it needs `claude`
 * installed and signed in. It sends no message; claudeAgentPanel.spec.ts does.
 * CI has neither, so it is skipped there. Pure logic is covered by tests/unit/claudeAgentLogic.test.ts.
 */
test.skip(!process.env.NOVAPAD_CLAUDE_SMOKE, 'Set NOVAPAD_CLAUDE_SMOKE=1 to run against a local Claude Code')

test.use({ app: { config: { aiEnabled: true, aiProvider: 'claude-agent', aiModel: 'haiku' } } })

test('Claude Agent finds Claude Code, and reads the account without a message', async ({ page }) => {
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
})
