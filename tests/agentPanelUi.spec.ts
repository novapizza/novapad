import fs from 'fs'
import path from 'path'
import type { ElectronApplication, Page } from '@playwright/test'
import type { AgentEvent } from '../src/shared/claudeAgent'
import { test, expect, launchApp, makeUserDataDir, sendIPC, tempDir, stubConfirmDialog } from './fixtures'

/**
 * The agent panel's look and controls against a stand-in for Claude Code: main
 * answers the panel's calls with canned data, so nothing is spent and it runs
 * anywhere. SHOTS=<dir> saves screenshots, THEME=light takes them in light.
 */
test.use({
  app: { config: { aiEnabled: true, aiProvider: 'claude-agent', aiModel: 'opus', theme: process.env.THEME ?? 'dark' } }
})

const RUN_ID = 'fake-run'

const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) })
}

async function fakeClaude(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ ipcMain }, runId) => {
    const calls: { channel: string; args: unknown[] }[] = []
    ;(globalThis as Record<string, unknown>).agentCalls = calls
    let sent = 0
    const efforts = ['low', 'medium', 'high', 'xhigh', 'max']
    const answers: Record<string, () => unknown> = {
      'ai:status': () => ({ hasKey: true }),
      'ai:test': () => ({
        ok: true,
        error: null,
        models: [
          { id: 'opus', displayName: 'Default (recommended)', efforts },
          { id: 'haiku', displayName: 'Haiku 5.5', efforts: [] }
        ]
      }),
      'agent:start': () => ({ runId, commands: [], models: [], error: null }),
      'agent:send': () => ({ id: `user-${++sent}`, error: null }),
      'agent:set-mode': () => ({ error: null }),
      'agent:set-model': () => ({ error: null }),
      'agent:set-effort': () => ({ error: null }),
      'agent:interrupt': () => ({ error: null }),
      'agent:reply': () => undefined,
      'agent:stop': () => undefined,
      'agent:notify': () => undefined
    }
    for (const [channel, answer] of Object.entries(answers)) {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, (_event, ...args) => {
        calls.push({ channel, args })
        return answer()
      })
    }
  }, RUN_ID)
}

const calls = (app: ElectronApplication, channel: string): Promise<unknown[][]> =>
  app.evaluate((_electron, ch) => {
    const all = (globalThis as Record<string, unknown>).agentCalls as { channel: string; args: unknown[] }[]
    return all.filter((c) => c.channel === ch).map((c) => c.args)
  }, channel)

const sayIn = async (app: ElectronApplication, chatId: string, ...events: AgentEvent[]): Promise<void> => {
  for (const event of events) await sendIPC(app, 'agent:event', { chatId, runId: RUN_ID, event })
}
const say = (app: ElectronApplication, ...events: AgentEvent[]): Promise<void> => sayIn(app, 'chat-1', ...events)

const tool = (id: string, name: string, title: string, detail: string, file: string | null = null): AgentEvent =>
  ({ type: 'tool', id, tool: name, title, detail, path: file, nested: false })
const result = (id: string, text: string, patch: string[] = [], isError = false): AgentEvent =>
  ({ type: 'tool-result', id, isError, text, patch })

test('the panel shows a whole turn and its controls work', async ({ electronApp, page }) => {
  const root = fs.realpathSync(tempDir('novapad-agent-ui-'))
  const file = path.join(root, 'greet.js')
  fs.writeFileSync(file, "export function greet(name) {\n  return 'Hello ' + name\n}\n")
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 820))
  const head = path.join(root, '.git', 'HEAD')
  fs.mkdirSync(path.dirname(head))
  fs.writeFileSync(head, 'ref: refs/heads/main\n')
  await fakeClaude(electronApp)
  await sendIPC(electronApp, 'menu:folder-open', root)
  await sendIPC(electronApp, 'menu:ai-assistant')
  await expect(page.getByTestId('agent-panel')).toBeVisible()
  await expect(page.getByTestId('agent-effort')).toBeVisible()
  expect((await page.getByTestId('agent-panel').boundingBox())!.width).toBeLessThan(470)
  await expect(page.getByTestId('agent-branch')).toHaveText('main')
  fs.writeFileSync(head, 'ref: refs/heads/feat/friendlier-greeting-for-everyone\n')
  await expect(page.getByTestId('agent-branch'), 'follows a switch made elsewhere').toHaveText('feat/friendlier-greeting-for-everyone')
  await shot(page, 'ui-empty')

  await page.getByTestId('agent-input').fill('Make the greeting friendlier and check that the tests still pass.')
  await page.getByTestId('agent-send').click()
  await expect(page.getByTestId('agent-user')).toBeVisible()
  await say(
    electronApp,
    { type: 'session', sessionId: 's1', mcpServers: [{ name: 'github', status: 'connected' }, { name: 'jira', status: 'failed' }], skillCount: 24 },
    { type: 'text', text: "I'll look at how the greeting is built first." },
    tool('t1', 'Read', 'Read', 'greet.js', file),
    result('t1', ''),
    tool('t2', 'Grep', 'Search', 'greet\\('),
    result('t2', 'greet.js:1\ntest/greet.test.js:3'),
    tool('t3', 'Edit', 'Edit', 'greet.js', file),
    result('t3', '', ['@@ -1,3 +1,3 @@', ' export function greet(name) {', "-  return 'Hello ' + name", "+  return 'Hi there, ' + name", ' }']),
    tool('t4', 'Bash', 'Run the tests', 'npm test -- --reporter=verbose --run test/greet.test.js'),
    result('t4', 'FAIL test/greet.test.js\nexpected "Hello Pip"', [], true)
  )
  await expect(page.getByTestId('agent-tool')).toHaveCount(4)
  const battle = page.getByTestId('ai-composer-battle')
  await expect(battle, 'the skirmish plays while Claude works').toHaveAttribute('data-running', 'true')
  await expect(battle).toHaveCSS('opacity', '0.9')
  await shot(page, 'ui-working')
  await page.getByTestId('agent-input').fill('Also')
  await expect(battle, 'and fades back behind typed text').toHaveCSS('opacity', '0.3')
  await shot(page, 'ui-working-typing')
  await page.getByTestId('agent-input').fill('')

  await say(
    electronApp,
    { type: 'text', text: 'The greeting now says **Hi there**. One test still expects the old text:\n\n- `test/greet.test.js` checks for `Hello Pip`\n- nothing else uses `greet()`\n\nShall I update it?' },
    { type: 'context', percent: 12, usedTokens: 24_000, maxTokens: 200_000 },
    { type: 'turn-end', error: null }
  )
  await expect(page.getByTestId('agent-context-use')).toBeVisible()
  await expect(battle).toHaveAttribute('data-running', 'false')
  await test.step('the widest labels fit on one line', async () => {
    const top = async (id: string): Promise<number> => (await page.getByTestId(id).boundingBox())!.y
    await page.getByTestId('agent-mode').locator('select').selectOption('acceptEdits')
    await page.getByTestId('agent-effort').locator('select').selectOption('xhigh')
    await expect(page.getByTestId('agent-effort').locator('select')).toHaveValue('xhigh')
    expect(Math.abs((await top('agent-send')) - (await top('agent-attach')))).toBeLessThan(4)
  })
  await shot(page, 'ui-done')
  await page.getByTestId('agent-user').hover()
  await expect(page.getByTestId('agent-undo')).toHaveCSS('opacity', '1')
  await shot(page, 'ui-undo')

  await page.getByTestId('agent-input').fill('Yes, update it')
  await page.getByTestId('agent-send').click()
  await expect(battle).toHaveAttribute('data-running', 'true')
  await say(electronApp, {
    type: 'ask',
    ask: {
      id: 'a1', kind: 'permission', tool: 'Bash', title: 'Run a command', claim: 'Update the expected greeting', warning: null,
      detail: "sed -i '' 's/Hello Pip/Hi there, Pip/' test/greet.test.js", diff: null, canPick: false, alwaysLabel: 'sed commands in this folder'
    }
  })
  await expect(page.getByTestId('agent-ask-permission')).toBeVisible()
  await expect(battle, 'it stops while Claude waits for an answer').toHaveAttribute('data-running', 'false')
  await shot(page, 'ui-ask')
  await page.getByTestId('agent-allow').click()
  await expect.poll(() => calls(electronApp, 'agent:reply')).toEqual([['chat-1', 'a1', { action: 'allow' }]])

  await test.step('typing a reason declines with it', async () => {
    const after = "export function greet(name) {\n  return 'Hey ' + name\n}\n"
    await say(electronApp, { type: 'ask-closed', id: 'a1' }, {
      type: 'ask',
      ask: {
        id: 'a2', kind: 'permission', tool: 'Edit', title: 'Edit a file', claim: '', warning: 'This is a link to /somewhere/else/greet.js', detail: '',
        diff: { path: file, before: fs.readFileSync(file, 'utf8'), after }, canPick: false, alwaysLabel: null
      }
    })
    await expect(page.getByTestId('agent-ask-permission')).toContainText('+1 −1')
    await page.getByTestId('agent-deny-reason').fill('Use Good day')
    await expect(page.getByRole('button', { name: 'Decline and send this' })).toBeInViewport({ ratio: 1 })
    await shot(page, 'ui-ask-diff')
    await page.getByRole('button', { name: 'Decline and send this' }).click()
    await expect.poll(async () => (await calls(electronApp, 'agent:reply')).at(-1)).toEqual(['chat-1', 'a2', { action: 'deny', message: 'Use Good day' }])
    await say(electronApp, { type: 'ask-closed', id: 'a2' })
  })

  await test.step('parts of an edit can be left out, and the diff follows', async () => {
    const before = Array.from({ length: 30 }, (_, i) => `line ${i + 1}\n`).join('')
    const after = before.replace('line 3\n', 'line three\n').replace('line 15\n', '').replace('line 28\n', 'line 28\nadded\n')
    await say(electronApp, {
      type: 'ask',
      ask: {
        id: 'p1', kind: 'permission', tool: 'Edit', title: 'Edit a file', claim: '', warning: null, detail: '',
        diff: { path: file, before, after }, canPick: true, alwaysLabel: 'all edits (this conversation)'
      }
    })
    const card = page.getByTestId('agent-ask-permission')
    const parts = page.getByTestId('agent-change')
    await expect(parts).toHaveCount(3)
    await expect(card).toContainText('+2 −2')
    await shot(page, 'ui-pick-all')
    await parts.nth(1).uncheck()
    await expect(page.getByTestId('agent-allow')).toHaveText('Allow 2 of 3')
    await expect(page.getByTestId('agent-always')).toHaveCount(0)
    await expect(card).toContainText('+2 −1')
    await shot(page, 'ui-pick-some')
    await parts.nth(0).uncheck()
    await parts.nth(2).uncheck()
    await expect(page.getByTestId('agent-allow')).toBeDisabled()
    await parts.nth(0).check()
    await parts.nth(2).check()
    await page.getByTestId('agent-allow').click()
    await expect.poll(async () => (await calls(electronApp, 'agent:reply')).at(-1)).toEqual(['chat-1', 'p1', { action: 'allow', keep: [0, 2] }])
    await say(electronApp, { type: 'ask-closed', id: 'p1' })
  })

  await test.step('a question and a plan', async () => {
    await say(electronApp, {
      type: 'ask',
      ask: {
        id: 'a3', kind: 'question',
        questions: [{ question: 'Which greeting?', header: 'Greeting', multiSelect: false, options: [{ label: 'Hi there', description: 'Friendly and short' }, { label: 'Good day', description: 'More formal' }] }]
      }
    })
    await page.getByTestId('agent-option').first().click()
    await shot(page, 'ui-question')
    await say(electronApp, { type: 'ask-closed', id: 'a3' }, { type: 'ask', ask: { id: 'a4', kind: 'plan', plan: '1. Change `greet.js`\n2. Update the test\n3. Run the tests' } })
    await expect(page.getByTestId('agent-ask-plan')).toBeVisible()
    await shot(page, 'ui-plan')
    await say(electronApp, { type: 'ask-closed', id: 'a4' }, { type: 'turn-end', error: null })
  })

  await test.step('the controls stay readable and inside the box in the smallest window', async () => {
    await page.getByTestId('agent-mode').locator('select').selectOption('auto')
    await page.getByText('greet.js', { exact: true }).first().click()
    await expect(page.getByTestId('agent-context')).toHaveText('greet.js')
    await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(800, 600))
    await page.waitForTimeout(400)
    await page.getByTestId('agent-input').fill('one\ntwo\nthree\nfour')
    await shot(page, 'ui-narrow')
    const box = async (id: string): Promise<{ x: number; y: number; width: number; height: number }> => (await page.getByTestId(id).boundingBox())!
    const [panel, mode, send, input] = [await box('agent-panel'), await box('agent-mode'), await box('agent-send'), await box('agent-input')]
    expect(mode.x).toBeGreaterThanOrEqual(panel.x)
    expect(mode.width, 'the label is not cut').toBeGreaterThan(90)
    expect(send.x + send.width).toBeLessThanOrEqual(panel.x + panel.width)
    expect(input.height).toBeGreaterThan(60)
  })

  await test.step('files can be picked, dropped and pasted, removed, and sent', async () => {
    await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 820))
    const chips = page.getByTestId('agent-attachment')
    const notes = path.join(root, 'meeting-notes-with-a-rather-long-name.txt')
    const sheet = path.join(root, 'sales.xlsx')
    fs.writeFileSync(notes, 'ship on Friday')
    fs.writeFileSync(sheet, Buffer.from([80, 75, 3, 4, 0, 0]))
    await page.getByTestId('agent-file-picker').setInputFiles([notes, sheet])
    await expect(chips).toHaveCount(2)
    await page.getByTestId('agent-file-picker').setInputFiles(notes)

    /** A drag or paste carrying a picture made in the page. */
    const give = (type: string, testId: string, withText = false): Promise<void> =>
      page.getByTestId(testId).evaluate(async (el, { type, withText }) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 24, height: 24 })
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#3aa675'
        ctx.fillRect(0, 0, 24, 24)
        const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), 'image/png'))
        const data = new DataTransfer()
        data.items.add(new File([blob], `${type}.png`, { type: 'image/png' }))
        if (withText) data.setData('text/plain', 'cells')
        const init = { bubbles: true, cancelable: true }
        el.dispatchEvent(type === 'paste' ? new ClipboardEvent(type, { ...init, clipboardData: data }) : new DragEvent(type, { ...init, dataTransfer: data }))
      }, { type, withText })
    await give('dragenter', 'agent-transcript')
    await give('dragover', 'agent-transcript')
    await expect(page.getByTestId('drop-overlay')).toHaveText('Drop to attach to your message')
    await shot(page, 'ui-drop')
    await give('drop', 'agent-transcript')
    await expect(page.getByTestId('drop-overlay')).toHaveCount(0)
    await expect(chips).toHaveCount(3)
    await expect(page.locator('[data-tab-title="drop.png"]'), 'attached, not opened').toHaveCount(0)
    await give('paste', 'agent-input')
    await expect(chips).toHaveCount(4)
    await give('paste', 'agent-input', true)
    await page.waitForTimeout(200)
    await expect(chips, 'copied cells paste as text').toHaveCount(4)
    await shot(page, 'ui-attached')

    await page.getByRole('button', { name: 'Remove paste.png' }).click()
    await page.getByTestId('agent-input').fill('Sum these up')
    await page.getByTestId('agent-send').click()
    await expect(chips).toHaveCount(0)
    await expect(page.getByTestId('agent-user-file')).toHaveText([path.basename(notes), 'sales.xlsx', 'drop.png'])
    const [, sent] = (await calls(electronApp, 'agent:send')).at(-1) as [string, { attachments: object[] }]
    expect(sent.attachments).toMatchObject([
      { kind: 'text', path: notes, text: 'ship on Friday' },
      { kind: 'path', path: sheet },
      { kind: 'image', path: null, mediaType: 'image/png' }
    ])
    await page.waitForTimeout(300)
    await shot(page, 'ui-sent-files')
  })

  await test.step('an answer is revealed and followed, but a reader who scrolled up is left alone', async () => {
    const transcript = page.getByTestId('agent-transcript')
    const fromBottom = (): Promise<number> => transcript.evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight))
    const part = 'A paragraph with **bold** words.\n\n- a point\n- another\n\n'
    const write = async (times: number): Promise<void> => {
      for (let i = 0; i < times; i++) await say(electronApp, { type: 'text-delta', text: part })
    }
    await write(12)
    const answer = page.getByTestId('agent-text').last()
    await expect(answer.locator('li')).toHaveCount(24)
    await expect.poll(fromBottom).toBeLessThanOrEqual(1)

    await transcript.hover()
    await page.mouse.wheel(0, -300)
    await expect.poll(fromBottom).toBeGreaterThan(200)
    await page.waitForTimeout(200)
    const top = await transcript.evaluate((el) => el.scrollTop)
    await write(6)
    await expect(answer.locator('li')).toHaveCount(36)
    await page.waitForTimeout(300)
    expect(Math.abs((await transcript.evaluate((el) => el.scrollTop)) - top)).toBeLessThan(3)

    await page.mouse.wheel(0, 5000)
    await expect.poll(fromBottom).toBeLessThanOrEqual(1)
    await say(electronApp, { type: 'text', text: part.repeat(18) + 'The end.' }, { type: 'turn-end', error: null })
    await expect(answer).toContainText('The end.')
    await expect.poll(fromBottom).toBeLessThanOrEqual(1)
    await shot(page, 'ui-streamed')
  })

  await test.step('with less motion asked for, everything shows at once', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await say(electronApp, { type: 'text-delta', text: 'First' }, { type: 'text-delta', text: ' and the rest. '.repeat(200) })
    await expect(page.getByTestId('agent-text').last()).toContainText('First and the rest.')
    await expect.poll(() => page.getByTestId('agent-transcript').evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight))).toBeLessThanOrEqual(1)
    await page.emulateMedia({ reducedMotion: null })
  })

  await test.step('the skirmish can be turned off in Settings with Claude chosen', async () => {
    await expect(battle).toHaveCount(1)
    await sendIPC(electronApp, 'menu:settings-open')
    await page.getByTestId('settings-category-ai').click()
    const toggle = page.getByRole('switch', { name: 'Animate while answering' })
    await toggle.scrollIntoViewIfNeeded()
    await shot(page, 'ui-settings')
    await toggle.click()
    await expect(battle).toHaveCount(0)
  })
})

test('the mode you pick is there the next time NovaPad opens', async () => {
  const root = fs.realpathSync(tempDir('novapad-agent-mode-'))
  const dir = makeUserDataDir({ aiEnabled: true, aiProvider: 'claude-agent', aiModel: 'opus' })
  const configFile = path.join(dir, 'config', 'config.json')
  const savedMode = (): unknown => JSON.parse(fs.readFileSync(configFile, 'utf8')).aiClaudeMode
  const inPanel = async (run: (app: ElectronApplication, page: Page) => Promise<void>): Promise<void> => {
    const { app, page } = await launchApp(dir)
    try {
      await fakeClaude(app)
      await sendIPC(app, 'menu:folder-open', root)
      await sendIPC(app, 'menu:ai-assistant')
      await run(app, page)
    } finally {
      await app.close()
    }
  }
  const select = (page: Page): ReturnType<Page['locator']> => page.getByTestId('agent-mode').locator('select')

  await inPanel(async (_app, page) => {
    await expect(select(page)).toHaveValue('default')
    await select(page).selectOption('plan')
    await expect.poll(savedMode).toBe('plan')
  })

  await inPanel(async (app, page) => {
    await expect(select(page)).toHaveValue('plan')
    await page.getByTestId('agent-input').fill('Hello')
    await page.getByTestId('agent-send').click()
    await expect.poll(async () => (await calls(app, 'agent:start'))[0]?.[1]).toMatchObject({ mode: 'plan' })
    await expect(page.getByTestId('agent-user')).toBeVisible()
    // Approving a plan changes this conversation, not what the user picked.
    await say(app, { type: 'mode', mode: 'acceptEdits' })
    await expect(select(page)).toHaveValue('acceptEdits')
    await page.waitForTimeout(700)
    expect(savedMode()).toBe('plan')
  })

  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  fs.writeFileSync(configFile, JSON.stringify({ ...config, aiClaudeMode: 'bypassPermissions' }))
  await inPanel(async (_app, page) => {
    await expect(select(page), 'a mode the panel does not offer is ignored').toHaveValue('default')
  })
  fs.rmSync(dir, { recursive: true, force: true })
})

test('several conversations stay open and work at the same time', async ({ electronApp, page }) => {
  const root = fs.realpathSync(tempDir('novapad-agent-tabs-'))
  await fakeClaude(electronApp)
  await sendIPC(electronApp, 'menu:folder-open', root)
  await sendIPC(electronApp, 'menu:ai-assistant')
  const tabs = page.getByTestId('agent-tab')
  const input = page.getByTestId('agent-input')
  const ask = async (text: string): Promise<void> => {
    await input.fill(text)
    await page.getByTestId('agent-send').click()
    await expect(page.getByTestId('agent-user')).toHaveText(text)
  }

  await ask('Tidy the imports')
  await expect(tabs).toHaveCount(0)
  await page.getByTestId('agent-new').click()
  await expect(tabs).toHaveCount(2)
  await expect(page.getByTestId('agent-user')).toHaveCount(0)
  await ask('Write the changelog')

  await test.step('each one gets only its own words, and tells when it needs the user', async () => {
    await sayIn(electronApp, 'chat-1', { type: 'text', text: 'Imports are tidy.' })
    await sayIn(electronApp, 'chat-2', { type: 'text', text: 'Reading the commits.' })
    await expect(page.getByTestId('agent-text')).toHaveText('Reading the commits.')
    await expect(tabs.nth(0)).toHaveAttribute('data-status', 'working')
    await sayIn(electronApp, 'chat-1', {
      type: 'ask',
      ask: { id: 'x1', kind: 'permission', tool: 'Bash', title: 'Run command', claim: '', warning: null, detail: 'npm test', diff: null, canPick: false, alwaysLabel: null }
    })
    await expect(tabs.nth(0)).toHaveAttribute('data-status', 'asking')
    await expect(page.getByTestId('agent-ask-permission')).toHaveCount(0)
    await shot(page, 'ui-tabs')
    await input.fill('a half-written thought')
    await tabs.nth(0).click()
    await expect(input).toHaveValue('')
    await page.getByTestId('agent-allow').click()
    await expect.poll(async () => (await calls(electronApp, 'agent:reply')).at(-1)).toEqual(['chat-1', 'x1', { action: 'allow' }])
    await sayIn(electronApp, 'chat-1', { type: 'ask-closed', id: 'x1' })
  })

  await test.step('what was filled in on a card is still there after looking at another one', async () => {
    await sayIn(electronApp, 'chat-1', {
      type: 'ask',
      ask: {
        id: 'x2', kind: 'permission', tool: 'Edit', title: 'Edit a file', claim: '', warning: null, detail: '',
        diff: { path: path.join(root, 'a.txt'), before: 'a\nb\nc\n', after: 'A\nb\nC\n' }, canPick: true, alwaysLabel: null
      }
    })
    await page.getByTestId('agent-change').nth(1).uncheck()
    await page.getByTestId('agent-deny-reason').fill('because')
    await tabs.nth(1).click()
    await expect(page.getByTestId('agent-change')).toHaveCount(0)
    await tabs.nth(0).click()
    await expect(page.getByTestId('agent-change').nth(1)).not.toBeChecked()
    await expect(page.getByTestId('agent-deny-reason')).toHaveValue('because')
    await page.getByTestId('agent-allow').click()
    await expect.poll(async () => (await calls(electronApp, 'agent:reply')).at(-1)).toEqual(['chat-1', 'x2', { action: 'allow', keep: [0] }])
    await sayIn(electronApp, 'chat-1', { type: 'ask-closed', id: 'x2' })
  })

  await test.step('one that finishes behind another is marked until it is looked at', async () => {
    await sayIn(electronApp, 'chat-2', { type: 'turn-end', error: null })
    await expect(tabs.nth(1)).toHaveAttribute('data-status', 'news')
    await tabs.nth(1).click()
    await expect(tabs.nth(1)).toHaveAttribute('data-status', 'idle')
    await expect(input).toHaveValue('a half-written thought')
  })

  await test.step('five at most', async () => {
    for (const n of [3, 4, 5]) {
      await page.getByTestId('agent-new').click()
      await expect(tabs).toHaveCount(n)
      if (n < 5) await ask(`Job ${n}`)
    }
    await ask('Job 5')
    await page.getByTestId('agent-new').click()
    await expect(page.getByText('Up to 5 conversations can be open')).toBeVisible()
    await expect(tabs).toHaveCount(5)
    await shot(page, 'ui-tabs-full')
  })

  await test.step('closing one that works asks first, and stops only that one', async () => {
    const closeFirst = page.getByTestId('agent-tab-close').first()
    await stubConfirmDialog(electronApp, 'cancel')
    await closeFirst.click()
    await expect(tabs).toHaveCount(5)
    await stubConfirmDialog(electronApp, 'confirm')
    await closeFirst.click()
    await expect(tabs).toHaveCount(4)
    await expect(tabs.first()).toHaveText('Write the changelog')
    expect(await calls(electronApp, 'agent:stop')).toEqual([['chat-1']])
  })
})

test('without a folder, the panel offers to open one', async ({ electronApp, page }) => {
  const root = tempDir('novapad-agent-ui-')
  await electronApp.evaluate(({ ipcMain }, dir) => {
    ipcMain.removeHandler('file:open-dir-dialog')
    ipcMain.handle('file:open-dir-dialog', () => dir)
  }, root)
  await page.getByTestId('toolbar-ai').click()
  await expect(page.getByTestId('agent-no-folder')).toBeVisible()
  await shot(page, 'ui-no-folder')
  await page.getByTestId('agent-no-folder').getByRole('button', { name: 'Open folder…' }).click()
  await expect(page.getByTestId('agent-panel')).toBeVisible()
})
