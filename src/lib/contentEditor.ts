import { text as i18nText } from './i18n.ts'
import { messageTable, attributeName, enumName } from './i18n.ts'
import { TOOL_TYPE_LABELS } from './toolTypes.ts'
import {compareAttributes} from './attributeOrder.ts'

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
export type JsonObject = { [key: string]: JsonValue }
export interface FieldSchema {
  $ref?: string
  type?: string | string[]
  properties?: Record<string, FieldSchema>
  required?: string[]
  additionalProperties?: boolean | FieldSchema
  items?: FieldSchema
  enum?: JsonValue[]
  const?: JsonValue
  minimum?: number
  maximum?: number
  exclusiveMinimum?: number
  default?: JsonValue
  minItems?: number
  maxItems?: number
  'x-reference'?: string
  'x-labels'?: Record<string, string>
  'x-options'?: JsonValue[]
  'x-widget'?: string
  'x-hidden'?: boolean
  'x-legacy-gear'?: boolean
  'x-key-reference'?: string
  $defs?: Record<string, FieldSchema>
}
export interface ContentDocument {
  schema_version: number
  items: Record<string, JsonObject>
  events: Record<string, JsonObject>
  enemies: Record<string, JsonObject>
  battles: Record<string, JsonObject>
  scenes: Record<string, JsonObject>
  heat_types: Record<string, JsonObject>
  upgrade_profiles: Record<string, JsonObject>
  learnable_skills?: Record<string, JsonObject>
  statuses?: Record<string, JsonObject>
  enchantments?: Record<string, JsonObject>
  announcements?: Record<string, JsonObject>
  reserved_references?: { items: string[]; events: string[] }
}
export const collections = ['items', 'events', 'scenes', 'heat_types', 'enemies', 'battles', 'learnable_skills', 'statuses', 'enchantments', 'announcements', 'upgrade_profiles'] as const
export type Collection = typeof collections[number]
export const labels: Record<string, string> = messageTable('fields')

export function filterItemChoices<T extends { id: string; name: string }>(options: T[], query: string, selected: JsonValue): T[] {
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return options.filter(option => option.id === selected || tokens.every(token =>
    `${option.id} ${option.name}`.toLocaleLowerCase().includes(token)))
}

export function enchantmentTargetChoices(items: Record<string, JsonObject>) {
  const positions = ['main_hand', 'side_hand', 'head', 'chest', 'leg', 'feet', 'necklace', 'treasure']
  const tools = new Set([...Object.keys(TOOL_TYPE_LABELS), ...Object.values(items).filter(item => item.tool)
    .map(item => String((item.tool_details as JsonObject | undefined)?.tool_type || '')).filter(Boolean)])
  return [
    {id:'any', name:i18nText('全部装备与工具')},
    {id:'equipment:any', name:i18nText('全部战斗装备')},
    ...positions.map(id => ({id:'equipment:' + id, name:`${i18nText('装备')} · ${enumName(id, 'position')}`})),
    {id:'tool:any', name:i18nText('全部生产工具')},
    ...[...tools].sort().map(id => ({id:'tool:' + id, name:`${i18nText('生产工具')} · ${TOOL_TYPE_LABELS[id] || id}`})),
  ]
}

export function fieldChoices(schema: FieldSchema, current: JsonValue, label = ''): JsonValue[] | null {
  const options = schema['x-options'] || schema.enum
  if (!options) return null
  const choices = options.filter((value) => label !== 'position' || value !== 'nothing')
  if (label === 'attribute') choices.sort((left,right)=>compareAttributes(String(left),String(right)))
  const value = canonicalFieldValue(schema, current, label)
  return value !== null && value !== '' && !choices.includes(value) ? [...choices, value] : choices
}

export function canonicalFieldValue(schema: FieldSchema, value: JsonValue, label = ''): JsonValue {
  if (label === 'position' && value === 'nothing') return 'any'
  if (label === 'mode' && schema.enum?.includes('flat') && schema.enum.includes('percent_multiplier')) {
    if (['flat', 'add', 'additive', 'plus', 'value'].includes(String(value))) return 'flat'
    if (['percent_multiplier', 'multiplier', 'percent', 'percent_mult', 'mul'].includes(String(value))) return 'percent_multiplier'
  }
  return value
}

export function attributeKeyChoices(schema: FieldSchema, root: FieldSchema, object: JsonObject) {
  const definition = root.$defs?.[schema['x-key-reference'] || '']
  if (!definition) return null
  return (definition.enum || []).map(String).filter((id) => !Object.hasOwn(object, id)).sort(compareAttributes).map((id) => ({
    id, name: attributeName(id, definition['x-labels']?.[id] || id),
  }))
}

export function choiceLabel(schema: FieldSchema, value: JsonValue, field = ''): string {
  const id = String(value)
  const name = enumName(id, field, schema['x-labels']?.[id] || id)
  return name !== id ? `${name} · ${id}` : id
}

export function convertLegacyGrowth(effect: JsonObject, learned: boolean): JsonObject {
  const next = JSON.parse(JSON.stringify(effect)) as JsonObject, scaling = effect.scaling as JsonObject | undefined
  if (typeof effect.value !== 'number' || !scaling) return next
  if (scaling.kind === 'linear') next.value = `${effect.value} + (${learned ? 'skill_level - 1' : 'enhancement_level'}) * ${scaling.per_level}`
  else next.value = `${effect.value} * ${scaling.kind === 'skill_curve' ? 'skill_multiplier' : 'enhancement_multiplier'}`
  delete next.scaling
  return next
}

export function convertGearAttributes(details: JsonObject, kind: 'equipment' | 'tool'): JsonObject {
  const next = JSON.parse(JSON.stringify(details)) as JsonObject
  const basicKey = `${kind}_basic_data`, upgradeKey = `${kind}_upgrade_data`
  const basic = (next[basicKey] || {}) as Record<string, number>, upgrade = (next[upgradeKey] || {}) as Record<string, number>
  if (Object.hasOwn(next, 'attributes')) {
    if (Object.keys(basic).length || Object.keys(upgrade).length) throw new Error(i18nText("装备属性格式冲突"))
  } else {
    next.attributes = Object.fromEntries([...new Set([...Object.keys(basic), ...Object.keys(upgrade)])].map(key => {
      const base = basic[key] || 0, increment = upgrade[key] || 0
      return [key, !increment ? base : !base ? `${increment} * enhancement_multiplier` : `${base} + (${increment} * enhancement_multiplier)`]
    }))
  }
  delete next[basicKey]
  delete next[upgradeKey]
  return next
}

export function hitReceivedSkillTemplate(existing: JsonValue[] = []): JsonObject {
  const ids = new Set(existing.filter((v): v is JsonObject => !!v && !Array.isArray(v) && typeof v === 'object').map((v) => v.id))
  let id = 'copper_weaken'
  for (let n = 2; ids.has(id); n++) id = `copper_weaken_${n}`
  return {
    id, name: '钝化', target_type: 'single', is_support: true,
    activation: { mode: 'reactive', event: 'hit_received', limits: [{ period: 'battle', group_by: 'attacker', count: 1 }] },
    effects: [{ target: 'attacker', attribute: 'physical_power', mode: 'flat', value: -5,
      duration: { kind: 'entity_lifetime' } }],
  }
}

export function resolveSchema(schema: FieldSchema, root: FieldSchema): FieldSchema {
  return schema.$ref ? root.$defs?.[schema.$ref.split('/').pop()!] || {} : schema
}

export function vulnerabilitySkillTemplate(existing: JsonValue[] = []): JsonObject {
  const ids = new Set(existing.filter((entry):entry is JsonObject=>!!entry && typeof entry==='object' && !Array.isArray(entry)).map(entry=>entry.id))
  let id='vulnerability_mark'
  for(let n=2;ids.has(id);n++)id=`vulnerability_mark_${n}`
  return {id,name:'易伤印记',target_type:'single',is_support:true,cast_time:2,cooldown:15,
    effects:[{id:'vulnerability',type:'status',status_id:'vulnerability',target:'target',
      stacks:'felling_level',duration_seconds:15,stacking:'refresh'}]}
}

export function defaultValue(schema: FieldSchema, root: FieldSchema): JsonValue {
  if (schema.default !== undefined) return structuredClone(schema.default)
  const s = resolveSchema(schema, root)
  if (s.default !== undefined) return structuredClone(s.default)
  if (s.const !== undefined) return s.const
  if (s.enum?.length) return s.enum[0]!
  const type = Array.isArray(s.type) ? s.type.find((t) => t !== 'null') : s.type
  if (type === 'object' && s.properties?.status_id) return {type:'attribute',target:'self',attribute:'physical_power',mode:'flat',value:0}
  if (type === 'object') return Object.fromEntries((s.required || []).map((k) => [k, defaultValue(s.properties?.[k] || {}, root)]))
  if (type === 'array') return Array.from({ length: s.minItems || 0 }, () => defaultValue(s.items || {}, root))
  if (type === 'boolean') return false
  if (type === 'number' || type === 'integer') return s.minimum ?? (s.exclusiveMinimum !== undefined ? s.exclusiveMinimum + 1 : 0)
  return ''
}

/** Insert an independent JSON copy directly after the selected list entry. */
export function duplicateArrayItem(items: JsonValue[], index: number, field = ''): JsonValue[] {
  if (!Number.isInteger(index) || index < 0 || index >= items.length) return [...items]
  // Vue passes reactive proxies here, which structuredClone cannot clone.
  const copy = JSON.parse(JSON.stringify(items[index])) as JsonValue
  const object = (value: JsonValue | undefined): JsonObject | null => value && typeof value === 'object' && !Array.isArray(value) ? value : null
  const identity = (value: JsonValue | undefined) => field === 'battle_skill' ? object(object(value)?.battle_skill) : object(value)
  if (['battle_skills', 'battle_skill', 'effects'].includes(field)) {
    const entry = identity(copy)
    if (typeof entry?.id === 'string' && entry.id) {
      const ids = new Set(items.map(value => identity(value)?.id))
      const base = `${entry.id}_copy`
      let id = base
      for (let suffix = 2; ids.has(id); suffix++) id = `${base}_${suffix}`
      entry.id = id
    }
  }
  return [...items.slice(0, index + 1), copy, ...items.slice(index + 1)]
}

export interface ContentReference { collection: Collection; id: string; path: string }

/** Visit only semantic references; names/descriptions and unrelated IDs are never replaced. */
export function walkReferences(document: ContentDocument, visit: (kind: Collection, id: string, owner: ContentReference, set: (id: string) => void) => void) {
  function walk(node: JsonValue, owner: ContentReference, field = '') {
    if (Array.isArray(node)) {
      node.forEach((child, index) => {
        if (field === 'excludes' && owner.collection === 'enchantments' && typeof child === 'string') visit('enchantments', child, { ...owner, path: `${owner.path}/${index}` }, id => { node[index] = id })
        else if (field === 'enemies' && typeof child === 'string') visit('enemies', child, { ...owner, path: `${owner.path}/${index}` }, (id) => { node[index] = id })
        else walk(child, { ...owner, path: `${owner.path}/${index}` }, field)
      })
    } else if (node && typeof node === 'object') {
      if (!field && (owner.collection === 'events' || owner.collection === 'battles') && typeof node.map === 'string') {
        visit('scenes', node.map, { ...owner, path: `${owner.path}/map` }, (id) => { node.map = id })
      }
      if (field === 'enchanting_recipe' || field === 'ingot_items') {
        for (const [key, value] of Object.entries(node)) {
          if (typeof value === 'string') visit(key === 'unlock_event' ? 'events' : 'items', value, { ...owner, path: `${owner.path}/${key}` }, id => { node[key] = id })
        }
      }
      if (typeof node.upgrade_profile === 'string') visit('upgrade_profiles', node.upgrade_profile, owner, (id) => { node.upgrade_profile = id })
      if (field === 'learning' && typeof node.skill_id === 'string') visit('learnable_skills', node.skill_id, owner, id => { node.skill_id = id })
      if (node.type === 'replace_basic_attack' && typeof node.skill_id === 'string' && node.skill_id.startsWith('learned:')) visit('learnable_skills', node.skill_id.slice(8), {...owner,path:owner.path+'/skill_id'}, id => { node.skill_id = 'learned:' + id })
      if(field==='fluid_container')for(const key of ['fluid_id','empty_item_id'])if(typeof node[key]==='string')visit('items',String(node[key]),owner,id=>{node[key]=id})
      if (node.type === 'status' && typeof node.status_id === 'string') visit('statuses', node.status_id, {...owner,path:owner.path+'/status_id'}, id=>{node.status_id=id})
      if (node.type === 'summon' && typeof node.summon_enemy_id === 'string') visit('enemies', node.summon_enemy_id, {...owner,path:owner.path+'/summon_enemy_id'}, id=>{node.summon_enemy_id=id})
      if (field === 'skill_modifiers' && typeof node.skill_id === 'string') visit('learnable_skills', node.skill_id, owner, id => { node.skill_id = id })
      if (typeof node.base_material === 'string') visit('items', node.base_material, owner, (id) => { node.base_material = id })
      if (field === 'fuel_details' && typeof node.heat_id === 'string') visit('heat_types', node.heat_id, owner, (id) => { node.heat_id = id })
      if (typeof node.id === 'string' && (field === 'requirements' || field === 'unlock_requirements' || field === 'rewards')) {
        const kind = node.type === 'battle' || node.type === 'battle_finished' ? 'battles' : node.type === 'event' ? 'events' : node.type === 'attribute' || node.type === 'skill' || node.type === 'experience' || node.type === 'queue_capacity' ? null : Object.hasOwn(document.heat_types || {}, node.id) ? 'heat_types' : 'items'
        if (kind) visit(kind, node.id, owner, (id) => { node.id = id })
      }
      Object.entries(node).forEach(([key, child]) => walk(child, { ...owner, path: `${owner.path}/${key}` }, key))
    }
  }
  collections.forEach((collection) => Object.entries(document[collection] || {}).forEach(([id, entry]) => walk(entry, { collection, id, path: `/${collection}/${id}` })))
}
