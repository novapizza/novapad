import fs from 'fs'
import path from 'path'
import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser'

/**
 * Read a VS Code colour theme file for Settings › Editor colours › Import:
 * JSON with comments and trailing commas, its `include` chain merged the
 * way VS Code does (the including file's colours win; token rules append).
 * The renderer maps the result (utils/vscodeTheme.ts).
 *
 * Guards: only .json / .jsonc, at most 2 MB a file, `include` only to a file
 * in the same folder or below, at most 3 levels deep.
 */

export const MAX_THEME_BYTES = 2 * 1024 * 1024
export const MAX_INCLUDE_DEPTH = 3
const THEME_EXTENSIONS = ['.json', '.jsonc']

export type ThemeJson = Record<string, unknown>

const isObject = (v: unknown): v is ThemeJson => !!v && typeof v === 'object' && !Array.isArray(v)

function parseThemeText(text: string, fileName: string): ThemeJson {
  const errors: ParseError[] = []
  const value: unknown = parse(text.replace(/^\uFEFF/, ''), errors, { allowTrailingComma: true })
  if (errors.length > 0 || !isObject(value)) {
    const why = errors.length > 0 ? printParseErrorCode(errors[0].error) : 'not a JSON object'
    throw new Error(`${fileName} is not a valid theme file (${why}).`)
  }
  return value
}

/** Where a theme's files come from: the file system, or a .vsix in memory
 *  (main/openVsx.ts). `read` returns a file's text or throws a message the
 *  user can see; `resolve` turns an `include` into a path inside the
 *  theme's own folder tree, or throws. */
export interface ThemeFiles {
  read(p: string): string
  resolve(include: string, fromFile: string): string
}

function checkName(p: string): string {
  const name = path.posix.basename(p.replace(/\\/g, '/'))
  if (!THEME_EXTENSIONS.includes(path.extname(name).toLowerCase())) {
    throw new Error(`${name} is not a .json theme file.`)
  }
  return name
}

/** The file system, `include`s kept inside `root`'s folder tree. */
function diskFiles(root: string): ThemeFiles {
  return {
    read(filePath) {
      const name = path.basename(filePath)
      if (fs.statSync(filePath).size > MAX_THEME_BYTES) throw new Error(`${name} is larger than 2 MB.`)
      return fs.readFileSync(filePath, 'utf8')
    },
    resolve(include, fromFile) {
      const resolved = path.resolve(path.dirname(fromFile), include)
      const rel = path.relative(root, resolved)
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`The theme includes ${include}, outside its own folder.`)
      }
      return resolved
    },
  }
}

function merge(base: ThemeJson, own: ThemeJson): ThemeJson {
  const tokens = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
  const obj = (v: unknown): ThemeJson => (isObject(v) ? v : {})
  return {
    ...base,
    ...own,
    colors: { ...obj(base.colors), ...obj(own.colors) },
    tokenColors: [...tokens(base.tokenColors), ...tokens(own.tokenColors)],
    semanticTokenColors: { ...obj(base.semanticTokenColors), ...obj(own.semanticTokenColors) },
  }
}

function readWithIncludes(files: ThemeFiles, filePath: string, depth: number): ThemeJson {
  const name = checkName(filePath) // before reading: a .tmTheme is never opened
  const own = parseThemeText(files.read(filePath), name)
  if (typeof own.include !== 'string') return own
  if (depth >= MAX_INCLUDE_DEPTH) throw new Error('The theme nests includes too deeply.')
  const base = readWithIncludes(files, files.resolve(own.include, filePath), depth + 1)
  return merge(base, own)
}

/** The theme at `filePath` among `files`, includes merged. */
export function readThemeFrom(files: ThemeFiles, filePath: string): ThemeJson {
  return readWithIncludes(files, filePath, 0)
}

/** The theme at `filePath`, includes merged. Throws an Error whose message
 *  can be shown to the user. */
export function readVscodeTheme(filePath: string): ThemeJson {
  return readThemeFrom(diskFiles(path.dirname(filePath)), filePath)
}
