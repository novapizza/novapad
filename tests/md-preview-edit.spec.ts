// E2E: edit Markdown in the preview — double-click a block, edit its raw source, and the change
// lands in the editor's text (and so the file on save). Seeds a markdown buffer via the
// deeplink:new IPC and opens the side preview so the source editor stays visible next to it.
import type { ElectronApplication, Page } from 'playwright'
import { test, expect, sendIPC } from './fixtures'

test.use({ app: { seedBuffer: false } })

const DOC =
  '# Heading\n\nsome text\n\n| Name | Qty |\n|---|---|\n| apple | 3 |\n\n' +
  'Energy $E=mc^2$ inline.\n\n$$\nx+1\n$$\n'

async function openPreview(electronApp: ElectronApplication, page: Page): Promise<void> {
  await sendIPC(electronApp, 'deeplink:new', { title: 'notes.md', content: DOC, language: 'markdown' })
  await page.locator('[data-testid="preview-toggle-side"]').click()
  await expect(page.locator('[data-md-preview] h1')).toHaveText('Heading', { timeout: 10_000 })
}

const preview = (page: Page) => page.locator('[data-md-preview]')
const blockEditor = (page: Page) => page.locator('[data-testid="md-block-editor"]')
const source = (page: Page) => page.locator('.monaco-editor .view-lines').first()

test.describe('Edit Markdown in preview', () => {
  test('double-click edits heading and table row; Escape cancels', async ({ electronApp, page }) => {
    await openPreview(electronApp, page)

    await test.step('double-click a heading, edit, Enter → source and preview update', async () => {
      await preview(page).locator('h1').dblclick()
      await expect(blockEditor(page)).toHaveValue('# Heading')
      await blockEditor(page).fill('# Renamed')
      await blockEditor(page).press('Enter')
      await expect(blockEditor(page)).toHaveCount(0)
      await expect(preview(page).locator('h1')).toHaveText('Renamed')
      await expect(source(page)).toContainText('# Renamed')
      await expect(source(page)).toContainText('some text')
    })

    await test.step('double-click a table cell edits its whole row', async () => {
      await preview(page).locator('td', { hasText: 'apple' }).dblclick()
      await expect(blockEditor(page)).toHaveValue('| apple | 3 |')
      await blockEditor(page).fill('| pear | 5 |')
      await blockEditor(page).press('Enter')
      await expect(preview(page).locator('td').first()).toHaveText('pear')
      await expect(source(page)).toContainText('| pear | 5 |')
    })

    await test.step('LaTeX renders; double-click a formula edits its $$ block', async () => {
      await expect(preview(page).locator('p .katex')).toHaveCount(1)
      const block = preview(page).locator('.math-block')
      await expect(block.locator('.katex-display')).toBeVisible()
      await block.dblclick()
      await expect(blockEditor(page)).toHaveValue('$$\nx+1\n$$')
      await blockEditor(page).fill('$$\nx+2\n$$')
      await blockEditor(page).press('Control+Enter')
      await expect(blockEditor(page)).toHaveCount(0)
      await expect(source(page)).toContainText('x+2')
      await expect(preview(page).locator('.math-block .katex-display')).toBeVisible()
    })

    await test.step('Escape cancels without touching the source', async () => {
      await preview(page).locator('p', { hasText: 'some text' }).dblclick()
      await blockEditor(page).fill('changed')
      await blockEditor(page).press('Escape')
      await expect(blockEditor(page)).toHaveCount(0)
      await expect(preview(page).locator('p', { hasText: 'some text' })).toBeVisible()
      await expect(source(page)).not.toContainText('changed')
    })
  })

  test('Mermaid diagrams use the style from Settings, unless the source names one', async ({ electronApp, page }) => {
    const content =
      '# Heading\n\n```mermaid\nflowchart LR\nA[One] --> B[Two]\n```\n\n' +
      '```mermaid\n%%{init: {"look": "technical"}}%%\nflowchart LR\nC[Three] --> D[Four]\n```\n'
    await sendIPC(electronApp, 'deeplink:new', { title: 'diagrams.md', content, language: 'markdown' })
    await page.locator('[data-testid="preview-toggle-side"]').click()
    const label = (text: string) => preview(page).locator('svg text', { hasText: text })
    let technical: string | null = null

    await test.step('Modern by default: bold labels', async () => {
      await expect(label('One')).toHaveAttribute('font-weight', '700', { timeout: 10_000 })
      await expect(label('Three')).toHaveAttribute('font-weight', '500')
      technical = await label('Three').getAttribute('fill')
    })

    await test.step('Settings › Choose diagram style redraws them', async () => {
      await page.getByTestId('settings-menu-trigger').click()
      const select = page.getByLabel('Diagram style', { exact: true })
      await expect(select).toHaveValue('modern')
      await select.selectOption({ label: 'Classic' })
      await page.getByTestId('settings-menu-trigger').click()
      await expect(label('One')).toHaveAttribute('font-weight', '500')
      await expect(label('One')).not.toHaveAttribute('fill', technical!)
      await expect(label('Three')).toHaveAttribute('fill', technical!)
    })

    await test.step('dark in dark mode, light in the exported HTML, and light after switching', async () => {
      const card = preview(page).locator('.flowchart-renderer').first()
      const darkFill = await label('One').getAttribute('fill')
      const darkCard = await card.evaluate((el) => el.style.background)
      const exported = await page.evaluate(async () => {
        const original = URL.createObjectURL
        const blob = new Promise<Blob>((resolve) => {
          URL.createObjectURL = (b) => { resolve(b as Blob); return 'blob:none' }
        })
        document.querySelector<HTMLElement>('[aria-label="Export as HTML"]')!.click()
        const html = await (await blob).text()
        URL.createObjectURL = original
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const one = [...doc.querySelectorAll('svg text')].find((t) => t.textContent?.includes('One'))
        return {
          fill: one?.getAttribute('fill'),
          card: doc.querySelector<HTMLElement>('.flowchart-renderer')?.style.background,
          diagrams: doc.querySelectorAll('.flowchart-renderer svg').length,
          leaked: html.includes('data-diagram-'),
        }
      })
      // The export left the preview dark.
      await expect(label('One')).toHaveAttribute('fill', darkFill!)
      await page.evaluate(() => document.documentElement.classList.remove('dark'))
      await expect(label('One')).not.toHaveAttribute('fill', darkFill!)
      const lightCard = await card.evaluate((el) => el.style.background)
      expect(lightCard).not.toBe(darkCard)
      expect(exported).toEqual({ fill: await label('One').getAttribute('fill'), card: lightCard, diagrams: 2, leaked: false })
    })
  })

  test.describe('with a style merslim does not know in config.json', () => {
    test.use({ app: { seedBuffer: false, config: { mdDiagramLook: 'fancy' } } })

    test('falls back to Modern', async ({ electronApp, page }) => {
      await sendIPC(electronApp, 'deeplink:new', { title: 'd.md', content: '```mermaid\nflowchart LR\nA[One] --> B[Two]\n```\n', language: 'markdown' })
      await page.locator('[data-testid="preview-toggle-side"]').click()
      await expect(preview(page).locator('svg text', { hasText: 'One' })).toHaveAttribute('font-weight', '700', { timeout: 10_000 })
    })
  })

  test.describe('with the setting off', () => {
    // Seeded into this test's own config.json — no toggling (and restoring) the real setting.
    test.use({ app: { seedBuffer: false, config: { mdPreviewEdit: false } } })

    test('setting off → double-click does not open the editor', async ({ electronApp, page }) => {
      await openPreview(electronApp, page)
      await preview(page).locator('h1').dblclick()
      await expect(blockEditor(page)).toHaveCount(0)
      await expect(preview(page).locator('[data-md-src]')).toHaveCount(0)
    })
  })
})
