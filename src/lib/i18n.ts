import { shallowRef } from 'vue'
import chinese from '../locales/zh-CN.json' with { type: 'json' }


type Messages = { [key: string]: string | Messages }
type Params = Record<string, unknown>
const fallback = chinese as unknown as Messages
const active = shallowRef<Messages>(fallback)
function entry(source: Messages, path: string[]): string | Messages | undefined {
  let node: string | Messages | undefined = source
  for (const key of path) {
    if (!node || typeof node !== 'object' || !Object.hasOwn(node, key)) return undefined
    node = node[key]
  }
  return node
}

function interpolate(value: string, params: Params): string {
  return value.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (match, name: string) => Object.hasOwn(params, name) ? String(params[name] ?? '') : match)
}

export function t(key: string, params: Params = {}, defaultValue = key): string {
  const value = entry(active.value, key.split('.'))
  return interpolate(typeof value === 'string' ? value : defaultValue, params)
}

/** Source messages stay readable in code; values are edited in locales/zh-CN.json. */
export function text(message: string, params: Params = {}): string {
  const value = entry(active.value, ['messages', message])
  return interpolate(typeof value === 'string' ? value : message, params)
}

/** Stable references keep existing label consumers and Vue computed values reactive. */
export function messageTable(namespace: string): Record<string, string> {
  const path = namespace.split('.')
  const table = () => {
    const value = entry(active.value, path)
    return typeof value === 'object' ? value : {}
  }
  return new Proxy(Object.create(null) as Record<string, string>, {
    get: (_, key) => typeof key === 'string' && Object.hasOwn(table(), key) && typeof table()[key] === 'string' ? table()[key] : undefined,
    ownKeys: () => Object.keys(table()),
    getOwnPropertyDescriptor: (_, key) => typeof key === 'string' && Object.hasOwn(table(), key) ? { enumerable: true, configurable: true } : undefined,
    set: () => false,
  })
}

export const attributeNames = messageTable('attributes')
export const fieldNames = messageTable('fields')
export const skillNames = messageTable('skills')
export function attributeName(id: string, defaultValue = id) { return attributeNames[id] || defaultValue }
export function skillName(id: string, defaultValue = id) { return skillNames[id] || defaultValue }
export function fieldName(id: string) { return fieldNames[id] || attributeNames[id] || id }
export function enumName(id: string, field = '', defaultValue = id): string {
  const contextual = entry(active.value, ['enums', 'fields', field, id])
  const generic = entry(active.value, ['enums', 'common', id])
  return typeof contextual === 'string' ? contextual : typeof generic === 'string' ? generic : defaultValue
}

export function referenceName(collection: string, id: string, authoredName?: unknown): string {
  if (typeof authoredName === 'string' && authoredName.trim()) return authoredName
  const value = entry(active.value, ['references', collection, id])
  return typeof value === 'string' ? value : id
}
