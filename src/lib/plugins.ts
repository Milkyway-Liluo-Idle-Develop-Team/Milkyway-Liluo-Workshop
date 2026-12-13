import Ajv from 'ajv/dist/2020.js'
import {
  collections,
  walkReferences,
  type ContentDocument,
  type FieldSchema,
  type JsonObject,
} from './contentEditor.ts'

export const kinds = collections.filter((k) => k !== 'announcements')
export type Kind = (typeof kinds)[number]
export type Plugin = {
  id: string
  version: string
  requires: Record<string, string>
  entries: Partial<Record<Kind, Record<string, JsonObject>>>
}
export type Bundle = { format: 'liluo-plugin/1'; plugins: Plugin[] }
export const maxBytes = 64 * 1024
export const size = (s: string) => new TextEncoder().encode(s).length
const identifier = /^[a-z][a-z0-9_]{0,63}$/
const version = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/
const record = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x)
export const validId = (id: string) =>
  identifier.test(id) && !(id in Object.prototype) && id !== 'prototype'

function checkTree(value: unknown, depth = 0): number {
  if (depth > 40) throw Error('插件嵌套过深')
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
  )
    throw Error('数值越界')
  if (!value || typeof value !== 'object') return 0
  let count = 0
  for (const [key, child] of Object.entries(value)) {
    if (key in Object.prototype || key === 'prototype') throw Error('非法字段 ' + key)
    count += Number(!Array.isArray(value)) + checkTree(child, depth + 1)
  }
  return count
}

export function parseBundle(raw: string): Bundle {
  if (size(raw) > maxBytes) throw Error('插件包超过 64 KiB')
  const bundle = JSON.parse(raw)
  // JSON.parse collapses duplicate keys. Count key tokens before accepting the result.
  const keys =
    raw.match(/"(?:[^"\\]|\\.)*"\s*:|"(?:[^"\\]|\\.)*"/g)?.filter((s) => s.endsWith(':')).length ??
    0
  if (checkTree(bundle) !== keys) throw Error('JSON 字段重复')
  if (
    !record(bundle) ||
    bundle.format !== 'liluo-plugin/1' ||
    Object.keys(bundle).length !== 2 ||
    !Array.isArray(bundle.plugins) ||
    !bundle.plugins.length ||
    bundle.plugins.length > 32
  )
    throw Error('插件包格式错误')
  const byId = new Map<string, Plugin>()
  for (const p of bundle.plugins as Plugin[]) {
    if (
      !record(p) ||
      Object.keys(p).length !== 4 ||
      typeof p.id !== 'string' ||
      !validId(p.id) ||
      typeof p.version !== 'string' ||
      !version.test(p.version) ||
      !record(p.requires) ||
      !record(p.entries)
    )
      throw Error('插件 ID、版本或清单无效')
    if (byId.has(p.id)) throw Error('插件 ID 冲突 · ' + p.id)
    byId.set(p.id, p)
    let count = 0
    for (const [kind, group] of Object.entries(p.entries)) {
      if (!kinds.includes(kind as Kind) || !record(group)) throw Error('不支持的分类 · ' + kind)
      for (const [id, entry] of Object.entries(group)) {
        if (!validId(id) || !record(entry)) throw Error('无效条目 · ' + kind + '/' + id)
        count++
      }
    }
    if (!count) throw Error('空插件 · ' + p.id)
  }
  const visiting = new Set<string>(),
    done = new Set<string>()
  function visit(p: Plugin) {
    if (visiting.has(p.id)) throw Error('循环依赖 · ' + p.id)
    if (done.has(p.id)) return
    visiting.add(p.id)
    for (const [id, v] of Object.entries(p.requires)) {
      const dep = byId.get(id)
      if (!dep || dep.version !== v)
        throw Error(p.id + ' 需要 ' + id + '@' + v + ' · ' + (dep?.version ?? '缺失'))
      visit(dep)
    }
    visiting.delete(p.id)
    done.add(p.id)
  }
  visit(bundle.plugins.at(-1))
  if (done.size !== byId.size) throw Error('包含未声明的插件')
  return bundle
}

export function mergePlugins(base: ContentDocument, plugins: Plugin[]) {
  const document = { ...base }
  for (const k of kinds) document[k] = { ...base[k] }
  const owners = new Map<string, Plugin>()
  const conflicts: string[] = []
  for (const plugin of plugins)
    for (const kind of kinds) {
      for (const [id, entry] of Object.entries(plugin.entries[kind] ?? {})) {
        const path = kind + '/' + id
        const group = document[kind]!
        if (
          Object.hasOwn(group, id) ||
          ((kind === 'items' || kind === 'events') &&
            base.reserved_references?.[kind]?.includes(id)) ||
          (kind === 'items' && Object.hasOwn(document.heat_types, id)) ||
          (kind === 'heat_types' && Object.hasOwn(document.items, id))
        ) {
          conflicts.push(path + ' · ' + plugin.id)
          continue
        }
        group[id] = entry
        owners.set(path, plugin)
      }
    }
  if (conflicts.length) throw Error('ID 冲突 · ' + conflicts.join('、'))
  return { document, owners }
}

// Use the bundled schema for both snapshots and plugins.
export function pluginValidator(schema: FieldSchema) {
  const validate = new Ajv({ strict: false, ownProperties: true }).compile(schema)
  function checkDocument(document: ContentDocument) {
    if (!validate(document)) {
      const err = validate.errors![0]!
      throw Error(err.instancePath + ' ' + err.message + ' ' + JSON.stringify(err.params))
    }
  }
  function snapshot(value: unknown): ContentDocument {
    if (!record(value)) throw Error('无效内容库')
    const source = value as Record<string, unknown>
    const data = (Object.hasOwn(source, 'document') ? source.document : source) as ContentDocument
    checkTree(data)
    if (!record(data)) throw Error('无效内容库')
    const { announcements: _, ...content } = data
    checkDocument(content)
    return content
  }
  function checkPlugin(base: ContentDocument, raw: string) {
    const bundle = parseBundle(raw)
    const { document, owners } = mergePlugins(base, bundle.plugins)
    checkDocument(document)
    walkReferences(document, (kind, id, owner) => {
      const source = owners.get(owner.collection + '/' + owner.id)
      if (!source) return
      const target = owners.get(kind + '/' + id)
      if (target && target !== source && source.requires[target.id] !== target.version)
        throw Error(source.id + ' 缺少前置 · ' + target.id)
      if (
        !Object.hasOwn(document[kind] ?? {}, id) &&
        !(
          (kind === 'items' || kind === 'events') &&
          document.reserved_references?.[kind]?.includes(id)
        )
      )
        throw Error(owner.path + ' · 未找到 ' + kind + '/' + id)
    })
    return { bundle, document, owners }
  }
  return Object.assign(checkPlugin, { snapshot })
}
