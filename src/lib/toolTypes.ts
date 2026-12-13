import { messageTable } from './i18n.ts'
export const TOOL_TYPE_LABELS: Record<string, string> = messageTable('tools')
export function toolTypeLabel(value: unknown): string {
  const id = String(value ?? '').trim()
  return TOOL_TYPE_LABELS[id] || id
}
