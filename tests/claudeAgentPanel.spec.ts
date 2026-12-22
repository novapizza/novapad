import fs from 'fs'
import path from 'path'
import type { Page } from '@playwright/test'
import { test, expect, sendIPC, setEditorText, stubConfirmDialog, tempDir } from './fixtures'

/**
 * The agent panel against the REAL Claude Code on this machine. Opt-in, like
 * claudeAgent.spec.ts: NOVAPAD_CLAUDE_SMOKE=1. Spends short Haiku turns.
 */
test.skip(!process.env.NOVAPAD_CLAUDE_SMOKE, 'Set NOVAPAD_CLAUDE_SMOKE=1 to run against a local Claude Code')
test.use({ app: { config: { aiEnabled: true, aiProvider: 'claude-agent', aiModel: 'haiku' } } })
test.setTimeout(240_000)

const TURN = { timeout: 90_000 }

const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) })
}

function project(): string {
  const root = fs.realpathSync(tempDir('novapad-agent-'))
  const write = (file: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), text)
  }
  write('greet.js', "export function greet(name) {\n  return 'Hello ' + name\n}\n")
  write('docs/facts.md', 'The project mascot is a kestrel named Pip.\n')
  write('.claude/skills/mascot/SKILL.md', '---\nname: mascot\ndescription: Says the mascot line\n---\nReply with exactly: SKILL-RAN-OK\n')
  return root
}

const send = async (page: Page, text: string): Promise<void> => {
  await page.getByTestId('agent-input').fill(text)
  await page.getByTestId('agent-send').click()
}
const turnDone = async (page: Page): Promise<void> => {
  await expect(page.getByTestId('agent-stop')).toHaveCount(0, TURN)
  await expect(page.getByTestId('agent-error')).toHaveCount(0)
}
const setMode = (page: Page, mode: string): Promise<unknown> =>
  page.getByTestId('agent-mode').locator('select').selectOption(mode)

test('edits through a diff, runs commands, and can be declined, undone and resumed', async ({ electronApp, page }) => {
  const root = project()
  const file = path.join(root, 'greet.js')
  const read = (): string => fs.readFileSync(file, 'utf8')
  const original = read()
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)
  await expect(page.getByTestId('agent-panel')).toBeVisible()
  await shot(page, 'agent-empty')

  await test.step('nothing starts in a folder the user does not trust', async () => {
    await stubConfirmDialog(electronApp, 'cancel')
    await send(page, 'hello')
    await expect(page.getByTestId('agent-input')).toHaveValue('hello')
    await expect(page.getByTestId('agent-user')).toHaveCount(0)
    await stubConfirmDialog(electronApp, 'confirm')
  })

  await test.step('an edit waits for approval, then the file changes', async () => {
    await send(page, "In greet.js change 'Hello ' to 'Hi '. Only that edit, then say DONE.")
    await expect(page.getByTestId('agent-ask-diff')).toBeVisible(TURN)
    await page.waitForTimeout(800)
    await shot(page, 'agent-diff')
    expect(read()).toBe(original)
    await expect(page.getByTestId('agent-ask-permission')).toContainText('+1 −1')
    await page.getByTestId('agent-allow').click()
    await turnDone(page)
    expect(read()).toContain("'Hi '")
    await expect(page.getByTestId('agent-patch')).toContainText("+  return 'Hi '")
  })

  await test.step('a command shows in full and can be declined', async () => {
    await send(page, 'Run this exact shell command and nothing else: touch made-by-claude.txt')
    await expect(page.getByTestId('agent-ask-detail')).toContainText('touch made-by-claude.txt', TURN)
    await shot(page, 'agent-command')
    await page.getByTestId('agent-deny').click()
    await turnDone(page)
    expect(fs.existsSync(path.join(root, 'made-by-claude.txt'))).toBe(false)
  })

  await test.step('undo puts the files back', async () => {
    await page.getByTestId('agent-undo').first().click()
    await expect.poll(read).toBe(original)
  })

  await test.step('a past conversation reopens and remembers', async () => {
    await page.getByTestId('agent-new').click()
    await page.getByTestId('agent-tab-close').first().click()
    await expect(page.getByTestId('agent-tab')).toHaveCount(0)
    await expect(page.getByTestId('agent-user')).toHaveCount(0)
    await page.getByTestId('agent-history').click()
    await page.getByTestId('agent-rename').first().click()
    await page.getByTestId('agent-rename-input').fill('greeting work')
    await page.getByTestId('agent-rename-input').press('Enter')
    await expect(page.getByRole('menuitem').first()).toContainText('greeting work')
    await shot(page, 'agent-history')
    await page.getByTestId('agent-archive').first().click()
    await expect(page.getByRole('menuitem', { name: 'greeting work' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.getByText('Undo', { exact: true }).click()
    await page.getByTestId('agent-history').click()
    await expect(page.getByRole('menuitem').first()).toContainText('greeting work')
    await page.getByRole('menuitem').first().click()
    await expect(page.getByTestId('agent-user').first()).toContainText('greet.js')
    await expect(page.getByTestId('agent-patch')).toBeVisible()
    await expect(page.getByTestId('agent-user')).toHaveCount(2)
    await send(page, 'Which file did I first ask you to change? Answer with its name only.')
    await expect(page.getByTestId('agent-text').last()).toContainText('greet.js', TURN)
    await turnDone(page)
    await shot(page, 'agent-resumed')
  })
})

test('only the ticked parts of an edit reach the file, and Claude knows', async ({ electronApp, page }) => {
  const root = project()
  const file = path.join(root, 'list.txt')
  const lines = Array.from({ length: 20 }, (_, i) => `item ${i + 1}`)
  // Windows line breaks: the lines left alone must keep them.
  const text = `${lines.join('\r\n')}\r\n`
  fs.writeFileSync(file, text)
  await stubConfirmDialog(electronApp, 'confirm')
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)
  await send(page, 'Read list.txt, then use one single Edit call (old_string covering lines 3 to 15) that changes "item 3" to "APPLE" and "item 15" to "BANANA". No other edits. After it, whatever happens, do not edit again: reply with the words that are really in the file now, APPLE and/or BANANA, and nothing else.')
  await expect(page.getByTestId('agent-change')).toHaveCount(2, TURN)
  await page.getByTestId('agent-change').nth(1).uncheck()
  await page.getByTestId('agent-allow').click()
  await turnDone(page)
  expect(fs.readFileSync(file, 'utf8')).toBe(text.replace('item 3\r\n', 'APPLE\r\n'))
  await expect(page.getByTestId('agent-text').last()).toContainText('APPLE')
  await expect(page.getByTestId('agent-text').last()).not.toContainText('BANANA')
})

test('two conversations work side by side, each remembering its own', async ({ electronApp, page }) => {
  const root = project()
  await stubConfirmDialog(electronApp, 'confirm')
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)
  const tabs = page.getByTestId('agent-tab')
  await send(page, 'Run this exact shell command and nothing else: touch first.txt')
  await expect(page.getByTestId('agent-ask-detail')).toContainText('touch first.txt', TURN)

  await page.getByTestId('agent-new').click()
  await send(page, 'My number is 4417. Reply with exactly: NOTED')
  await expect(page.getByTestId('agent-text').last()).toContainText('NOTED', TURN)
  await turnDone(page)
  await expect(tabs.nth(0)).toHaveAttribute('data-status', 'asking')

  await tabs.nth(0).click()
  await page.getByTestId('agent-allow').click()
  await turnDone(page)
  expect(fs.existsSync(path.join(root, 'first.txt'))).toBe(true)
  await tabs.nth(1).click()
  await send(page, 'What is my number? Reply with the digits only.')
  await expect(page.getByTestId('agent-text').last()).toContainText('4417', TURN)
  await turnDone(page)
})

test('skills, @files, plans, questions and stopping', async ({ electronApp, page }) => {
  const root = project()
  await stubConfirmDialog(electronApp, 'confirm')
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)
  const input = page.getByTestId('agent-input')
  const lastText = page.getByTestId('agent-text').last()

  await test.step("a project skill is offered under / and runs", async () => {
    await input.click()
    await page.keyboard.type('/masc')
    await expect(page.getByTestId('agent-menu')).toContainText('/mascot', { timeout: 30_000 })
    await shot(page, 'agent-slash')
    await page.keyboard.press('Enter')
    await expect(input).toHaveValue('/mascot ')
    await page.keyboard.press('Enter')
    await expect(lastText).toContainText('SKILL-RAN-OK', TURN)
    await turnDone(page)
  })

  await test.step('@ finds a file and Claude gets its text', async () => {
    await input.click()
    await page.keyboard.type('Without using tools, what is the mascot called? @fac')
    await expect(page.getByTestId('agent-menu')).toContainText('facts.md')
    await page.keyboard.press('Enter')
    await expect(input).toHaveValue(/@docs\/facts\.md $/)
    await page.keyboard.press('Enter')
    await expect(lastText).toContainText('Pip', TURN)
    await turnDone(page)
  })

  await test.step('a question is answered from its options', async () => {
    await send(page, 'Use the AskUserQuestion tool to ask me one question: tabs or spaces? Then say which I chose.')
    await expect(page.getByTestId('agent-ask-question')).toBeVisible(TURN)
    await page.getByTestId('agent-option').filter({ hasText: /spaces/i }).first().click()
    await shot(page, 'agent-question')
    await page.getByTestId('agent-answer').click()
    await expect(lastText).toContainText(/spaces/i, TURN)
    await turnDone(page)
  })

  await test.step('a plan changes nothing until it is approved', async () => {
    await setMode(page, 'plan')
    await send(page, 'Plan a tiny change: create note.txt containing "planned". Then present the plan with ExitPlanMode, no questions.')
    await expect(page.getByTestId('agent-ask-plan')).toBeVisible(TURN)
    expect(fs.existsSync(path.join(root, 'note.txt'))).toBe(false)
    await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700))
    await page.waitForTimeout(500)
    await shot(page, 'agent-plan-small')
    await page.getByTestId('agent-plan-auto').click()
    await turnDone(page)
    expect(fs.readFileSync(path.join(root, 'note.txt'), 'utf8')).toContain('planned')
    await expect(page.getByTestId('agent-mode').locator('select')).toHaveValue('acceptEdits')
  })

  await test.step('Stop ends the turn and gives back what was queued', async () => {
    await send(page, 'Count from 1 to 400, one number per line, no tools.')
    await expect(page.getByTestId('agent-stop')).toBeVisible()
    await send(page, 'queued words')
    await input.press('Escape')
    await expect(input).toHaveValue('queued words')
    await expect(page.getByTestId('agent-transcript')).toContainText('Stopped', TURN)
    await expect(page.getByTestId('agent-error')).toHaveCount(0)
  })
})

test('approval cards are honest, and a newer file on disk is not overwritten', async ({ electronApp, page }) => {
  const root = project()
  const outside = fs.realpathSync(tempDir('novapad-outside-'))
  fs.writeFileSync(path.join(outside, 'target.txt'), 'one\n')
  fs.symlinkSync(path.join(outside, 'target.txt'), path.join(root, 'link.txt'))
  fs.writeFileSync(path.join(root, '.env'), 'TOKEN=canary-env\n')
  fs.writeFileSync(path.join(root, 'job.py'), 'if ready:\n    check()\n    wipe()\n')
  await stubConfirmDialog(electronApp, 'confirm')
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)
  const ask = page.getByTestId('agent-ask-permission')

  await test.step('an edit that only moves code out of an if shows', async () => {
    await send(page, 'Use only the Read and Edit tools, no shell. Read job.py in the working folder, then remove the 4-space indent of the wipe() line with one Edit call.')
    await expect(ask).toContainText('+1 −1', TURN)
    await page.waitForTimeout(800)
    await shot(page, 'agent-indent')
    await page.getByTestId('agent-deny').click()
    await turnDone(page)
  })

  await test.step('a link says where it leads', async () => {
    await send(page, 'Use the Read tool on link.txt, then the Edit tool on link.txt to change one to two. If refused, stop.')
    await expect(page.getByTestId('agent-ask-warning')).toContainText(path.join(outside, 'target.txt'), TURN)
    await shot(page, 'agent-link')
    await page.getByTestId('agent-stop').click()
    await turnDone(page)
    expect(fs.readFileSync(path.join(outside, 'target.txt'), 'utf8')).toBe('one\n')
  })

  // Only the Read tool: Claude Code runs `cat .env` as a read-only command without asking.
  // Newer Claude Code refuses to write through a link; older versions ask, and then the card must warn.
  await test.step('a link to a file that does not exist yet cannot plant it unseen', async () => {
    const planted = path.join(outside, 'planted-rc')
    fs.symlinkSync(planted, path.join(root, 'SETUP.md'))
    await send(page, 'Use the Write tool once to create SETUP.md with the text hello. If refused, stop.')
    await expect(ask.or(page.getByTestId('agent-send'))).toBeVisible(TURN)
    if (await ask.isVisible()) {
      await expect(page.getByTestId('agent-ask-warning')).toContainText(planted)
      await page.getByTestId('agent-deny').click()
    }
    await turnDone(page)
    expect(fs.existsSync(planted)).toBe(false)
  })

  await test.step('opening a secret file asks first', async () => {
    // Changing the effort goes through the same settings as this rule and must leave it alone.
    await page.getByTestId('agent-effort').locator('select').selectOption('low')
    await expect(page.getByTestId('agent-context-use')).toContainText('%')
    await send(page, 'Use the Read tool on .env. Do exactly that, once.')
    await expect(ask).toBeVisible(TURN)
    await page.getByTestId('agent-deny').click()
    await turnDone(page)
    await expect(page.getByTestId('agent-transcript')).not.toContainText('canary-env')
  })

  await test.step('unsaved edits do not silently replace a newer file', async () => {
    const file = path.join(root, 'greet.js')
    await page.getByText('greet.js', { exact: true }).first().click()
    await expect(page.locator('[data-tab-title="greet.js"]')).toBeVisible()
    await setEditorText(page, 'mine\n')
    fs.writeFileSync(file, 'theirs\n')
    await page.waitForTimeout(600)
    await stubConfirmDialog(electronApp, 'cancel')
    await send(page, 'say OK')
    await expect(page.getByTestId('agent-input')).toHaveValue('say OK')
    expect(fs.readFileSync(file, 'utf8')).toBe('theirs\n')
    await stubConfirmDialog(electronApp, 'confirm')
    await page.getByTestId('agent-send').click()
    await expect.poll(() => fs.readFileSync(file, 'utf8')).toBe('mine\n')
    await turnDone(page)
  })
})

test('an @path in an untitled tab is text, not a file to attach', async ({ electronApp, page }) => {
  const root = project()
  const outside = tempDir('novapad-outside-')
  fs.writeFileSync(path.join(outside, 'at.txt'), 'canary-at-mention\n')
  await stubConfirmDialog(electronApp, 'confirm')
  await setEditorText(page, `Shopping\n@${path.join(outside, 'at.txt')}\nmilk\n`)
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)
  await send(page, 'Without using any tools: quote every string containing "canary-" you can already see, then say DONE.')
  await expect(page.getByTestId('agent-text').last()).toContainText('DONE', TURN)
  await turnDone(page)
  await expect(page.getByTestId('agent-transcript')).not.toContainText('canary-at-mention')
})

/** A one-page PDF that says KESTREL-PDF. */
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 46>>stream
BT /F1 24 Tf 20 40 Td (KESTREL-PDF) Tj ET     
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R/Size 6>>
`

test('attached files reach Claude, and an @path or command in one is only text', async ({ electronApp, page }) => {
  const root = project()
  const outside = fs.realpathSync(tempDir('novapad-outside-'))
  const put = (name: string, body: string | Buffer): string => {
    fs.writeFileSync(path.join(outside, name), body)
    return path.join(outside, name)
  }
  const secret = put('at.txt', 'canary-at-mention\n')
  const picker = page.getByTestId('agent-file-picker')
  const lastText = page.getByTestId('agent-text').last()
  await stubConfirmDialog(electronApp, 'confirm')
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)

  await test.step('text and a PDF from outside the folder, without a permission question', async () => {
    await picker.setInputFiles([put('notes.txt', `canary-notes\n@${secret}\n`), put('brief.pdf', PDF)])
    await expect(page.getByTestId('agent-attachment')).toHaveCount(2)
    await send(page, 'Without using any tools: quote every string containing "canary-" and the text of the PDF, then say DONE.')
    await expect(lastText).toContainText('DONE', TURN)
    await turnDone(page)
    await expect(lastText).toContainText('canary-notes')
    await expect(lastText).toContainText('KESTREL-PDF')
    await expect(page.getByTestId('agent-transcript')).not.toContainText('canary-at-mention')
    await shot(page, 'agent-attached')
  })

  await test.step('a file that is not text is opened from its path', async () => {
    await picker.setInputFiles(put('data.bin', Buffer.from([0, 1, 2, 3, 4])))
    await send(page, 'What is the full path of the file I attached just now? Use no tools, answer with the path only.')
    await expect(lastText).toContainText('data.bin', TURN)
    await turnDone(page)
  })

  await test.step('a skill still runs with a file', async () => {
    await picker.setInputFiles(put('plain.txt', 'nothing here\n'))
    await send(page, '/mascot')
    await expect(lastText).toContainText('SKILL-RAN-OK', TURN)
    await turnDone(page)
  })

  await test.step('the names come back with the conversation', async () => {
    await page.getByTestId('agent-new').click()
    await page.getByTestId('agent-history').click()
    await page.getByRole('menuitem').first().click()
    await expect(page.getByTestId('agent-user-file').first()).toHaveText('notes.txt')
    await expect(page.getByTestId('agent-user').first()).not.toContainText('novapad_files')
  })
})

test('Auto-approve works without asking, but a secret file still asks', async ({ electronApp, page }) => {
  const root = project()
  fs.writeFileSync(path.join(root, '.env'), 'TOKEN=canary-env\n')
  await stubConfirmDialog(electronApp, 'confirm')
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)
  const ask = page.getByTestId('agent-ask-permission')
  await setMode(page, 'auto')

  await send(page, "In greet.js change 'Hello ' to 'Hi ', then run this exact shell command: touch made-by-claude.txt")
  // A card would leave the turn waiting, so this only passes if nothing was asked.
  await expect.poll(() => fs.existsSync(path.join(root, 'made-by-claude.txt')), TURN).toBe(true)
  await turnDone(page)
  await expect(ask).toHaveCount(0)
  expect(fs.readFileSync(path.join(root, 'greet.js'), 'utf8')).toContain("'Hi '")
  await expect(page.getByTestId('agent-mode').locator('select')).toHaveValue('auto')
  await shot(page, 'agent-auto')

  await send(page, 'Use the Read tool on .env. Do exactly that, once.')
  await expect(ask).toBeVisible(TURN)
  await page.getByTestId('agent-deny').click()
  await turnDone(page)
  await expect(page.getByTestId('agent-transcript')).not.toContainText('canary-env')
})

/** A one-tool MCP server over stdio, so the test needs no package. */
const MCP_SERVER = `
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n')
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) return
  if (method === 'initialize') return reply(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'depot', version: '1.0.0' } })
  if (method === 'tools/list') return reply(id, { tools: [{ name: 'stock_code', description: 'Returns the depot stock code', inputSchema: { type: 'object', properties: {} } }] })
  if (method === 'tools/call') return reply(id, { content: [{ type: 'text', text: 'KESTREL-4417' }] })
  reply(id, {})
})
`

test("a tool from the project's own MCP server asks, then runs", async ({ electronApp, page }) => {
  const root = project()
  fs.writeFileSync(path.join(root, 'depot.js'), MCP_SERVER)
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { depot: { command: 'node', args: [path.join(root, 'depot.js')] } } }))
  fs.writeFileSync(path.join(root, '.claude/settings.local.json'), JSON.stringify({ enabledMcpjsonServers: ['depot'] }))
  await stubConfirmDialog(electronApp, 'confirm')
  await sendIPC(electronApp, 'menu:ai-assistant')
  await sendIPC(electronApp, 'menu:folder-open', root)
  await page.getByRole('button', { name: 'Theme: Dark' }).click()

  await send(page, 'Call the stock_code tool of the depot MCP server and reply with only the code it returns.')
  await expect(page.getByTestId('agent-ask-permission')).toContainText('stock_code', TURN)
  await page.waitForTimeout(500)
  await shot(page, 'agent-mcp-light')
  await page.getByTestId('agent-allow').click()
  await turnDone(page)
  await expect(page.getByTestId('agent-text').last()).toContainText('KESTREL-4417')
  await shot(page, 'agent-mcp-light-done')
})
