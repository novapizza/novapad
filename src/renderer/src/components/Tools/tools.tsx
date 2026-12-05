import React from 'react'
import { Hash, Link, Key, Shield, Clock, Palette, Timer, Fingerprint, Type } from 'lucide-react'
import type { IconComponent } from '../nova/Icon'
import { HashPanel } from './panels/HashPanel'
import { UrlPanel } from './panels/UrlPanel'
import { JwtPanel } from './panels/JwtPanel'
import { CspPanel } from './panels/CspPanel'
import { EpochPanel } from './panels/EpochPanel'
import { ColorPanel } from './panels/ColorPanel'
import { CronPanel } from './panels/CronPanel'
import { UuidPanel } from './panels/UuidPanel'
import { LoremPanel } from './panels/LoremPanel'

export type ToolGroup = 'Hash' | 'Encoding & Web' | 'Converters' | 'Generators'

export interface ToolDef {
  id: string
  label: string
  group: ToolGroup
  icon: IconComponent
  description: string
  Component: React.ComponentType
}

export const TOOL_GROUPS: ToolGroup[] = ['Hash', 'Encoding & Web', 'Converters', 'Generators']

export const TOOLS: ToolDef[] = [
  { id: 'hash', label: 'Hash', group: 'Hash', icon: Hash, description: 'MD5, SHA-1, SHA-256 and SHA-512 hashes of text or files.', Component: HashPanel },
  { id: 'url', label: 'URL encoder', group: 'Encoding & Web', icon: Link, description: 'Encode or decode URL parts and whole URLs, and read query strings.', Component: UrlPanel },
  { id: 'jwt', label: 'JWT decoder', group: 'Encoding & Web', icon: Key, description: 'Decode a JSON Web Token and read its claims.', Component: JwtPanel },
  { id: 'csp', label: 'CSP checker', group: 'Encoding & Web', icon: Shield, description: 'Check a Content-Security-Policy for weak spots.', Component: CspPanel },
  { id: 'epoch', label: 'Epoch converter', group: 'Converters', icon: Clock, description: 'Convert between Unix timestamps and dates.', Component: EpochPanel },
  { id: 'color', label: 'Colour converter', group: 'Converters', icon: Palette, description: 'Convert between HEX, RGB, HSL and OKLCH, and check WCAG contrast.', Component: ColorPanel },
  { id: 'cron', label: 'Cron builder', group: 'Converters', icon: Timer, description: 'Build and read cron expressions, and see the next runs.', Component: CronPanel },
  { id: 'uuid', label: 'UUID generator', group: 'Generators', icon: Fingerprint, description: 'Generate UUID v1, v4 and v7 and ULID identifiers.', Component: UuidPanel },
  { id: 'lorem', label: 'Lorem ipsum', group: 'Generators', icon: Type, description: 'Generate placeholder text in several languages.', Component: LoremPanel }
]

export function getTool(id: string | null): ToolDef | undefined {
  return TOOLS.find((t) => t.id === id)
}
