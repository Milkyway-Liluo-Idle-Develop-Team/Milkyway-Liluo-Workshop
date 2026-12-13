<script setup lang="ts">
import { text as i18nText } from '@/lib/i18n'
import { computed, ref } from 'vue'
import { fieldName, attributeName, messageTable, referenceName, enumName } from '@/lib/i18n'
import ConditionEditor from './ConditionEditor.vue'
import {buffAttributes,typedEquipment,equipmentTypeChoices} from '@/lib/equipmentBuffs'
import {isPassiveSkill} from '@/lib/skillEquipping'
import {compareAttributes} from '@/lib/attributeOrder'
import {filterItemChoices, enchantmentTargetChoices} from '@/lib/contentEditor'
import { defaultValue, duplicateArrayItem, resolveSchema, labels, fieldChoices, canonicalFieldValue, choiceLabel, attributeKeyChoices, hitReceivedSkillTemplate, vulnerabilitySkillTemplate, convertLegacyGrowth, convertGearAttributes, type JsonValue, type JsonObject, type FieldSchema, type ContentDocument } from '@/lib/contentEditor'

const props = withDefaults(defineProps<{
  modelValue: JsonValue; schema: FieldSchema; root: FieldSchema; document: ContentDocument;
  label?: string; path?: string; depth?: number; referenceKind?: string; activationMode?: string; activationEvent?:string; owner?:JsonObject; skillDefinition?:JsonObject; attributeField?: boolean; rawLabel?: boolean; displayLabel?: string
}>(), { label: '', path: '', depth: 0 })
const emit = defineEmits<{ 'update:modelValue': [value: JsonValue] }>()
const schema = computed(() => resolveSchema(props.schema, props.root))
const type = computed(() => Array.isArray(schema.value.type) ? schema.value.type.find((t) => t !== 'null') : schema.value.type)
const object = computed(() => (props.modelValue && typeof props.modelValue === 'object' && !Array.isArray(props.modelValue) ? props.modelValue : {}) as JsonObject)
const isTypedEffect=computed(()=>Boolean(schema.value.properties?.status_id || schema.value.properties?.skill_id && schema.value.properties?.attribute))
const effectFields=['status_id','stacks','parameters']
const legacyEffectFields=['attribute','mode','value','scaling','max_stacks','stacking']
const summonFields = ['summon_enemy_id', 'attribute_multiplier']
const isUpgradeEvent = computed(() => /^\/events\/[^/]+$/.test(props.path) && object.value.type === 'upgrade')
const hasConstructionToggle = computed(() => isUpgradeEvent.value || object.value.upgrade_action === true)
const isConstructionCurve = computed(() => /^\/events\/[^/]+\/upgrade_curve$/.test(props.path))
const isConstructionReward = computed(() => /^\/events\/[^/]+\/upgrade_curve\/\d+\/rewards\/\d+$/.test(props.path))
const flatModes = ['flat', 'add', 'additive', 'plus', 'value']
function canSetAdditionPhase(value: JsonObject) {
  return !!schema.value.properties?.post_addition && (isConstructionReward.value ? value.type === 'attribute'
    : (value.type === undefined || value.type === 'attribute') && flatModes.includes(String(value.mode)))
}
const hasAdditionToggle = computed(() => canSetAdditionPhase(object.value))
const defaultPostAddition = computed(() =>
  (isConstructionReward.value || props.path.includes('/passive_effects/'))
  && !['food_recovery_multiplier', 'food_effect_multiplier'].includes(String(object.value.attribute))
  && !!props.root.$defs?.battle_attribute_id?.enum?.includes(object.value.attribute ?? ''))
const phasedExpression = computed(() => schema.value['x-widget'] === 'phased-expression')
const expressionValue = computed(() => phasedExpression.value && Object.hasOwn(object.value, 'value')
  ? object.value.value ?? null : props.modelValue)
function setExpressionValue(value: JsonValue) {
  emit('update:modelValue', phasedExpression.value && typeof object.value.post_addition === 'boolean'
    ? { value, post_addition: object.value.post_addition } : value)
}
const constructionFieldVisible = (key: string) => {
  if (key === 'post_addition') return false
  if (key === 'upgrade_action') return false
  if (/^\/events\/[^/]+$/.test(props.path) && ['upgrade_action_type', 'upgrade_curve'].includes(key)) return object.value.upgrade_action === true
  if (key === 'attribute' && isConstructionReward.value) return object.value.type === 'attribute'
  return true
}
const effectType = computed(() => String(object.value.type || 'attribute'))
const requiredEffectFields: Record<string, string[]> = {
  attribute: ['attribute', 'mode', 'value'],
  status: ['status_id'],
  replace_basic_attack: ['skill_id'],
  summon: summonFields,
}
const hiddenEffectFields: Record<string, string[]> = {
  attribute: [...effectFields, 'skill_id', ...summonFields],
  status: [...legacyEffectFields, 'skill_id', ...summonFields],
  replace_basic_attack: [...legacyEffectFields, ...effectFields, 'equipment_type', ...summonFields],
  summon: [...legacyEffectFields, ...effectFields, 'skill_id', 'equipment_type', 'target', 'duration', 'duration_seconds', 'post_addition'],
}
const requiredField=(key:string)=>schema.value.required?.includes(key)||object.value.upgrade_action===true&&['upgrade_action_type','upgrade_curve'].includes(key)||isConstructionReward.value&&object.value.type==='attribute'&&key==='attribute'||key==='equipment_type'&&object.value.attribute===typedEquipment||isTypedEffect.value&&requiredEffectFields[effectType.value]?.includes(key)
const hiddenEffectField=(key:string)=>key==='equipment_type'&&object.value.attribute!==typedEquipment||isTypedEffect.value&&(key==='type'||hiddenEffectFields[effectType.value]?.includes(key))
const slotFieldAllowed=(key:string)=>!['enchantment_slots','empowerment_slots'].includes(key)||object.value.tool||object.value.equipment
const statusParameters=computed(()=>(props.document.statuses?.[String(props.owner?.status_id)]?.parameters || {}) as Record<string,JsonObject>)
const isQueueReward = computed(() => !isConstructionReward.value && /\/rewards\/\d+$/.test(props.path) && object.value.type === 'queue_capacity')
const isDuration = computed(() => props.label === 'duration' && schema.value.properties?.kind?.enum?.includes('entity_lifetime'))
const array = computed(() => Array.isArray(props.modelValue) ? props.modelValue : [])
const canAddItem = computed(() => schema.value.maxItems === undefined || array.value.length < schema.value.maxItems)
const legacyGear = computed(() => ['equipment_details','tool_details'].includes(props.label) && !Object.hasOwn(object.value, 'attributes') && Object.keys(object.value).some(key => /_(basic|upgrade)_data$/.test(key)))
const optional = computed(() => Object.keys(schema.value.properties || {}).filter((k) => constructionFieldVisible(k)&&slotFieldAllowed(k)&&!hiddenEffectField(k)&&!Object.hasOwn(object.value, k)&&!schema.value.properties?.[k]?.['x-hidden']&&!schema.value.properties?.[k]?.['x-legacy-gear']&&!(legacyGear.value&&k==='attributes')&&!(isQueueReward.value&&['id','skill_id'].includes(k))&&(k!=='passive_scope'||isPassiveSkill(object.value)&&!props.path.startsWith('/enemies/'))))
const visibleFields=computed(()=>Object.fromEntries(Object.entries(object.value).filter(([key])=>constructionFieldVisible(key)&&!hiddenEffectField(key)&&!childSchema(key)['x-hidden']&&!(isQueueReward.value&&['id','skill_id'].includes(key))).sort(([a],[b])=>schema.value['x-key-reference']?compareAttributes(a,b):0)))
const currentSkill=computed(()=>/^\/learnable_skills\/[^/]+$/.test(props.path)||object.value.target_type&&object.value.id?object.value:props.skillDefinition)
const effectIds=computed(()=>Object.fromEntries(((currentSkill.value?.effects || []) as JsonObject[]).filter(e=>e.id).map(e=>[String(e.id),String(e.id)])))
const skillIds=computed(()=>{
  const result:Record<string,string>={__basic_attack__:i18nText("基础攻击"),__enemy_basic_attack__:i18nText("敌人基础攻击")}
  for (const [id, skill] of Object.entries(props.document.learnable_skills || {})) result['learned:' + id] = String(skill.name || id)
  for(const item of Object.values(props.document.items))for(const details of ['equipment_details','tool_details'])for(const skill of ((item[details] as JsonObject | undefined)?.battle_skills || []) as JsonObject[])result[String(skill.id)]=String(skill.name || skill.id)
  for(const enemy of Object.values(props.document.enemies))for(const entry of (enemy.battle_skill || []) as JsonObject[]){const skill=entry.battle_skill as JsonObject;result[String(skill.id)]=String(skill.name || skill.id)}
  return result
})
const replacementIds=computed(()=>{
  const ids:Record<string,string>={__basic_attack__:i18nText('基础攻击'),__enemy_basic_attack__:i18nText('敌人基础攻击')}
  for(const [id,skill] of Object.entries(props.document.learnable_skills || {}))if(!isPassiveSkill(skill))ids['learned:'+id]=String(skill.name || id)
  for(const item of Object.values(props.document.items))for(const details of ['equipment_details','tool_details'])for(const skill of ((item[details] as JsonObject | undefined)?.battle_skills || []) as JsonObject[])if(!isPassiveSkill(skill))ids[String(skill.id)]=String(skill.name || skill.id)
  for(const enemy of Object.values(props.document.enemies))for(const entry of (enemy.battle_skill || []) as JsonObject[]){const skill=entry.battle_skill as JsonObject;if(!isPassiveSkill(skill))ids[String(skill.id)]=String(skill.name || skill.id)}
  return ids
})
const enumOptions = computed(() => {
  const options=fieldChoices(schema.value,props.modelValue,props.label)
  return props.label==='group_by'&&props.activationMode!=='reactive'?options?.filter(value=>value!=='attacker'||value===props.modelValue) || null:options
})
const enumValue = computed(() => canonicalFieldValue(schema.value, props.modelValue, props.label))
const newKey = ref('')
const attributeKeys = computed(() => props.label === 'variable_bonuses'
  ? Object.keys(props.document.learnable_skills?.[String(props.owner?.skill_id)]?.variables || {}).filter(id => !Object.hasOwn(object.value, id)).map(id => ({id, name:id}))
  : props.label==='parameters'&&props.owner?.type==='status' ? Object.entries(statusParameters.value).filter(([id])=>!Object.hasOwn(object.value,id)).map(([id,entry])=>({id,name:String(entry.name || id)}))
  : attributeKeyChoices(schema.value, props.root, object.value))
const fieldLabel = computed(() => props.displayLabel || (props.rawLabel ? props.label : props.attributeField ? attributeName(props.label) : props.label==='mode'&&schema.value.enum?.includes('active')?i18nText("发动模式"):fieldName(props.label)))
const childActivationMode=computed(()=>String((props.label==='activation'?object.value.mode:undefined) || (currentSkill.value?.activation as JsonObject | undefined)?.mode || props.activationMode || 'active'))
const childActivationEvent=computed(()=>props.label==='activation'?String(object.value.event || props.activationEvent || ''):props.activationEvent)
const itemSearch = ref('')
const isItemReference = computed(() => (props.referenceKind || schema.value['x-reference']) === 'items')
const filteredReferences = computed(() => isItemReference.value
  ? filterItemChoices(references.value || [], itemSearch.value, props.modelValue) : references.value)
const references = computed(() => {
  const kind = props.referenceKind || schema.value['x-reference']
  if (!kind) return null
  if(kind==='enchantment_targets')return enchantmentTargetChoices(props.document.items)
  if(kind==='battle_skills')return Object.entries(props.owner?.type==='replace_basic_attack'?replacementIds.value:skillIds.value).map(([id,name])=>({id,name}))
  if(kind==='equipment_types')return equipmentTypeChoices(props.document.items)
  if (kind === 'construction_attributes') {
    const definition = props.root.$defs?.construction_attribute_id
    return (definition?.enum || []).map(String).sort(compareAttributes).map(id => ({ id, name: attributeName(id) }))
  }
  if (kind === 'attributes' || kind === 'battle_attributes' || kind === 'production_attributes' || kind === 'passive_attributes' || kind === 'status_attributes') {
    const definition = kind === 'passive_attributes' ? props.root.$defs?.passive_attribute_id : kind === 'status_attributes' ? props.root.$defs?.status_attribute_id : kind === 'battle_attributes' ? props.root.$defs?.battle_attribute_id : kind === 'production_attributes' ? props.root.$defs?.production_attribute_id : props.root.$defs?.attribute_id
    return (definition?.enum || []).map(String).sort(compareAttributes).map((id) => ({ id, name: attributeName(id, definition?.['x-labels']?.[id] || id) }))
  }
  if (kind === 'skills') return Object.entries(messageTable('skills')).filter(([id])=>id!=='none').map(([id,name])=>({id,name}))
  const entries = kind === 'items' ? { ...props.document.items, ...props.document.heat_types }
    : (props.document as unknown as Record<string, Record<string, JsonObject>>)[kind] || {}
  const options = Object.entries(entries).filter(([,entry])=>props.label==='fluid_id'?entry.classification==='fluid':props.label==='empty_item_id'?!entry.fluid_container&&!['fluid','heat','important','ores'].includes(String(entry.classification)):true).map(([id, entry]) => ({ id, name: referenceName(kind, id, entry.name) }))
  const reserved = props.document.reserved_references?.[kind as 'items' | 'events'] || []
  const result = [...options, ...reserved.filter((id) => !Object.hasOwn(entries, id)).map((id) => ({ id, name: i18nText("{id}（待定义）", { id: (id) }) }))]
  if (typeof props.modelValue === 'string' && props.modelValue && !result.some((entry) => entry.id === props.modelValue)) {
    result.push({ id: props.modelValue, name: props.modelValue })
  }
  return result
})
function childSchema(key: string): FieldSchema {
  if(props.label==='parameters'&&props.owner?.type==='status')return {...(schema.value.additionalProperties as FieldSchema),default:statusParameters.value[key]?.default ?? 0}
  if (key === 'mode' && (String(object.value.attribute || '').endsWith('_level_buff') || buffAttributes.has(String(object.value.attribute))) && props.path.includes('/passive_effects/')) return {type:'string',enum:['flat']}
  if (isQueueReward.value && ['num','value'].includes(key)) return {type:'integer', minimum:1, maximum:1000}
  if (isConstructionReward.value && key === 'value' && object.value.type !== 'attribute') return { type: 'integer', minimum: 0, maximum: 1000 }
  if (key === 'value' && /(requirements)\/\d+$/.test(props.path)) {
    return object.value.type === 'attribute' ? { type: 'number' } : { type: 'number', minimum: 0 }
  }
  return schema.value.properties?.[key] || (typeof schema.value.additionalProperties === 'object' ? schema.value.additionalProperties : {})
}
function referenceKind(key: string) {
  if (key !== 'id' || !/(requirements|rewards)\/\d+$/.test(props.path)) return undefined
  if (object.value.type === 'event') return 'events'
  if (object.value.type === 'battle' || object.value.type === 'battle_finished') return 'battles'
  if (object.value.type === 'attribute') return 'attributes'
  if (object.value.type === 'skill' || object.value.type === 'experience') return 'skills'
  return 'items'
}
function toggleConstruction(event: Event) {
  const input = event.target as HTMLInputElement
  const curve = object.value.upgrade_curve as JsonObject[] | undefined
  if (!input.checked && curve?.length && (curve.length > 1 || (curve[0]?.rewards as JsonValue[])?.length)) {
    if (!window.confirm(i18nText('关闭强化行动会移除已配置的等级和奖励。继续？'))) {
      input.checked = true
      return
    }
  }
  setKey('upgrade_action', input.checked)
}
function setKey(key: string, value: JsonValue) {
  const next = { ...object.value, [key]: value }
  if (hasConstructionToggle.value && key === 'upgrade_action') {
    const requirements = (next.requirements || []) as JsonObject[]
    if (value) {
      const isCost = (req: JsonObject) => ['item', 'fluid'].includes(String(req.type)) && req.comparison_types == null && Number(req.value) > 0
      next.upgrade_action_type = 'construction'
      next.upgrade_curve = [{ requirements: requirements.filter(isCost), rewards: [] }]
      next.requirements = requirements.filter(req => !isCost(req))
    } else {
      const curve = next.upgrade_curve as JsonObject[]
      next.requirements = [...requirements, ...((curve?.[0]?.requirements || []) as JsonValue[])]
      delete next.upgrade_action_type
      delete next.upgrade_curve
      delete next.upgrade_action
    }
  }
  if (isConstructionReward.value && key === 'type') {
    if (value === 'attribute') next.attribute ??= ''
    else delete next.attribute
  }
  if ((key === 'type' || key === 'mode') && !canSetAdditionPhase(next)) {
    delete next.post_addition
  }
  if (['tool','equipment'].includes(key)) {
    if (next.tool || next.equipment) {
      next.enchantment_slots ??= null
      next.empowerment_slots ??= 2
    } else {
      delete next.enchantment_slots
      delete next.empowerment_slots
    }
  }
  if((key==='activation'||key==='kind')&&!isPassiveSkill(next))delete next.passive_scope
  if(key==='attribute'&&props.path.includes('/passive_effects/')) {
    if(value===typedEquipment)next.equipment_type??=equipmentTypeChoices(props.document.items)[0]!.id
    else delete next.equipment_type
    if(buffAttributes.has(String(value)))next.mode='flat'
  }
  if(isTypedEffect.value&&key==='type') {
    for (const field of hiddenEffectFields[String(value)] || []) delete next[field]
    if(value==='replace_basic_attack'){
      if (schema.value.properties?.target) next.target ??= 'self'
      next.skill_id=Object.keys(replacementIds.value)[0] || ''
    }else if(value==='status'){
      next.target ??= 'self'
      next.status_id=Object.keys(props.document.statuses || {})[0] || '';next.stacks=1
    }else if(value==='summon'){
      next.target = 'self'
      next.summon_enemy_id = Object.keys(props.document.enemies)[0] || ''
      next.attribute_multiplier = 1
    }else{
      if (schema.value.properties?.target) next.target ??= 'self'
      next.attribute=props.path.includes('/passive_effects/')?'production_speed_multiplier':'physical_power';next.mode='flat';next.value=0
    }
  }
  if(isTypedEffect.value&&key==='status_id'&&next.parameters){
    const known=(props.document.statuses?.[String(value)]?.parameters || {}) as JsonObject
    next.parameters=Object.fromEntries(Object.entries(next.parameters as JsonObject).filter(([name])=>Object.hasOwn(known,name)))
  }
  if (key === 'kind' && value === 'production' && props.path.startsWith('/learnable_skills/')) {
    next.experience_per_use = 0
    next.passive_effects ??= []
    for (const field of ['damage','effects','activation']) delete next[field]
  }
  if (key === 'type' && value === 'queue_capacity' && !isConstructionReward.value && /\/rewards\/\d+$/.test(props.path)) {
    delete next.id
    delete next.skill_id
    delete next.num
    next.value = 1
  }
  if (key === 'classification' && value === 'seed' && !next.seed_details) {
    next.seed_details = defaultValue(childSchema('seed_details'), props.root)
  }
  if (key === 'classification' && value === 'skill_book' && !next.learning) next.learning = defaultValue(childSchema('learning'), props.root)
  if (key === 'classification' && value === 'consumable' && !next.consumable_details) next.consumable_details = defaultValue(childSchema('consumable_details'), props.root)
  if (key === 'classification' && value !== 'consumable') delete next.consumable_details
  if (key === 'duration') delete next.duration_seconds
  if (key === 'duration_seconds') delete next.duration
  if (isDuration.value && key === 'kind') {
    if (value === 'seconds') next.seconds ??= 10
    else delete next.seconds
  }
  if (key === 'type' && value === 'attribute' && !isTypedEffect.value && !isConstructionReward.value) {
    if (!props.root.$defs?.attribute_id?.enum?.includes(next.id ?? '')) next.id = ''
    next.comparison_types ??= 'bigger_or_equal'
    next.value ??= 0
  }
  emit('update:modelValue', next)
}
function deleteKey(key: string) { const next = { ...object.value }; delete next[key]; emit('update:modelValue', next) }
function addKey() {
  const key = newKey.value.trim()
  if (!key || ['__proto__', 'constructor', 'prototype'].includes(key) || Object.hasOwn(object.value, key)) return
  if (schema.value.properties && !Object.hasOwn(schema.value.properties, key) && !schema.value.additionalProperties) return
  if (attributeKeys.value && !attributeKeys.value.some((option) => option.id === key)) return
  setKey(key, defaultValue(childSchema(key), props.root)); newKey.value = ''
}
function setIndex(index: number, value: JsonValue) { const next = [...array.value]; next[index] = value; emit('update:modelValue', next) }
function removeIndex(index: number) { emit('update:modelValue', array.value.filter((_, i) => i !== index)) }
function copyIndex(index: number) { if (canAddItem.value) emit('update:modelValue', duplicateArrayItem(array.value, index, props.label)) }
function moveIndex(index: number, offset: number) { const next = [...array.value]; const [value] = next.splice(index, 1); next.splice(index + offset, 0, value!); emit('update:modelValue', next) }
function numberInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  emit('update:modelValue', raw === '' ? null : Number(raw))
}
</script>

<template>
  <ConditionEditor v-if="schema['x-widget']==='skill-condition'" :model-value="modelValue" :mode="activationMode || 'active'" :event="activationEvent" :target-type="String(currentSkill?.target_type || 'single')" :skills="skillIds" :effects="effectIds" :attributes="root.$defs?.battle_attribute_id?.['x-labels'] || {}" @update:model-value="emit('update:modelValue',$event)" />
  <div v-else-if="isDuration" class="duration-fields">
    <label class="content-field"><span>{{ fieldLabel }}</span>
      <select :value="object.kind" :aria-label="i18nText('效果存续时间')" @change="setKey('kind', ($event.target as HTMLSelectElement).value)">
        <option v-for="kind in schema.properties?.kind?.enum" :key="String(kind)" :value="kind">{{ choiceLabel(schema.properties?.kind || {}, kind, 'kind') }}</option>
      </select>
    </label>
    <label v-if="object.kind === 'seconds'" class="content-field"><span>{{ i18nText("秒数") }}</span>
      <input type="number" :aria-label="i18nText('效果持续秒数')" :value="object.seconds" min="0.001" step="any" @input="setKey('seconds', Number(($event.target as HTMLInputElement).value))" />
    </label>
  </div>
  <details v-else-if="type === 'object'" class="content-object" :open="depth < 2">
    <summary>{{ fieldLabel || i18nText("定义") }} <small>{{ i18nText("{length} 个字段", { length: (Object.keys(object).length) }) }}</small></summary>
    <label v-if="hasConstructionToggle" class="content-field">
      <span>{{ fieldName('upgrade_action') }}</span>
      <input type="checkbox" :checked="object.upgrade_action === true" @change="toggleConstruction" />
    </label>
    <label v-if="isTypedEffect" class="content-field"><span>{{ i18nText('效果类型') }}</span><select :value="object.type || 'attribute'" @change="setKey('type',($event.target as HTMLSelectElement).value)"><option v-for="kind in (schema.properties?.type?.enum || ['attribute','status'])" :key="String(kind)" :value="kind">{{ enumName(String(kind),'effect_type') }}</option></select></label>
    <div class="field-list">
      <div v-for="(value, key) in visibleFields" :key="key" class="field-row">
        <ContentField :model-value="value" :schema="childSchema(String(key))" :root="root" :document="document"
          :label="String(key)" :display-label="label==='parameters'&&owner?.type==='status'?String(statusParameters[String(key)]?.name || key):undefined" :raw-label="['variables','variable_bonuses','parameters'].includes(label)" :attribute-field="Boolean(schema['x-key-reference'])" :path="`${path}/${key}`" :depth="depth + 1" :reference-kind="referenceKind(String(key))" :activation-mode="childActivationMode" :activation-event="childActivationEvent" :owner="object" :skill-definition="currentSkill"
          @update:model-value="setKey(String(key), $event)" />
        <button v-if="!requiredField(String(key))" class="field-remove" type="button" :aria-label="i18nText('移除 {value1}', { value1: (['variables','variable_bonuses'].includes(label) ? key : schema['x-key-reference'] ? attributeName(String(key)) : fieldName(String(key))) })" @click="deleteKey(String(key))">×</button>
      </div>
      <label v-if="hasAdditionToggle" class="content-field">
        <span>{{ fieldName('post_addition') }}</span>
        <input type="checkbox" :checked="typeof object.post_addition === 'boolean' ? object.post_addition : defaultPostAddition"
          @change="setKey('post_addition', ($event.target as HTMLInputElement).checked)" />
      </label>
      <div v-if="optional.length || schema.additionalProperties" class="field-add">
        <select v-if="optional.length" v-model="newKey" :aria-label="i18nText('为{fieldLabel}添加字段', { fieldLabel: (fieldLabel) })"><option value="">{{ i18nText("选择可选字段…") }}</option><option v-for="key in optional" :key="key" :value="key">{{ fieldName(key) }}</option></select>
        <select v-else-if="attributeKeys" v-model="newKey" :aria-label="i18nText('为{fieldLabel}添加属性', { fieldLabel: (fieldLabel) })"><option value="">{{ i18nText("选择属性…") }}</option><option v-for="option in attributeKeys" :key="option.id" :value="option.id">{{ option.name }} · {{ option.id }}</option></select>
        <input v-else v-model="newKey" :placeholder="i18nText('属性名称')" :aria-label="i18nText('新属性名称')" @keydown.enter.prevent="addKey" />
        <button type="button" @click="addKey" :disabled="!newKey">{{ i18nText("添加字段") }}</button>
      </div>
    </div>
    <button v-if="legacyGear" type="button" @click="emit('update:modelValue', convertGearAttributes(object, label === 'tool_details' ? 'tool' : 'equipment'))">{{ i18nText("合并为属性表达式") }}</button>
    <button v-if="object.scaling && typeof object.value === 'number'" type="button" @click="emit('update:modelValue', convertLegacyGrowth(object, path.startsWith('/learnable_skills/')))">{{ i18nText("转为表达式") }}</button>
  </details>
  <details v-else-if="type === 'array'" class="content-array" :open="depth < 2">
    <summary>{{ fieldLabel }} <small>{{ i18nText("{length} 项", { length: (array.length) }) }}</small></summary>
    <div v-for="(value, index) in array" :key="`${path}-${index}`" class="array-row">
      <ContentField :model-value="value" :schema="schema.items || {}" :root="root" :document="document"
        :label="`${index + 1}`" :display-label="isConstructionCurve ? `Lv.${index + 1}` : undefined" :path="`${path}/${index}`" :depth="depth + 1" :activation-mode="activationMode" :activation-event="activationEvent" :skill-definition="currentSkill" @update:model-value="setIndex(index, $event)" />
      <div class="array-actions"><button type="button" :disabled="index === 0" :aria-label="i18nText('上移')" @click="moveIndex(index, -1)">↑</button><button type="button" :disabled="index === array.length - 1" :aria-label="i18nText('下移')" @click="moveIndex(index, 1)">↓</button><button type="button" :disabled="!canAddItem" :aria-label="i18nText('复制此项')" @click="copyIndex(index)">{{ i18nText('复制') }}</button><button type="button" :aria-label="i18nText('删除此项')" @click="removeIndex(index)">×</button></div>
    </div>
    <button class="field-add-button" type="button" :disabled="!canAddItem" @click="emit('update:modelValue', [...array, defaultValue(schema.items || {}, root)])">{{ i18nText("＋ 添加一项") }}</button>
    <button v-if="label === 'battle_skills' && root.$defs?.battle_skill?.properties?.activation" class="field-add-button" type="button" @click="emit('update:modelValue', [...array, hitReceivedSkillTemplate(array)])">{{ i18nText("＋ 受击削弱") }}</button>
    <button v-if="label==='battle_skills'&&document.statuses?.vulnerability" class="field-add-button" type="button" @click="emit('update:modelValue',[...array,vulnerabilitySkillTemplate(array)])">{{ i18nText('＋ 施加易伤') }}</button>
  </details>
  <label v-else class="content-field">
    <span>{{ fieldLabel }}<small v-if="!rawLabel && fieldLabel !== label">{{ label }}</small></span>
    <div v-if="schema['x-widget'] === 'slot-capacity'" class="reference-fields">
      <select :aria-label="fieldLabel" :value="modelValue === null ? 'unlimited' : 'limited'" @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value === 'unlimited' ? null : 0)"><option value="unlimited">{{ i18nText('不限') }}</option><option value="limited">{{ i18nText('指定数量') }}</option></select>
      <input v-if="modelValue !== null" type="number" min="0" step="1" :value="modelValue" :aria-label="i18nText('槽位数量')" @input="numberInput" />
    </div>
    <div v-else-if="schema['x-widget'] === 'number-expression' || phasedExpression" class="expression-field">
      <select :aria-label="i18nText('数值方式')" :value="typeof expressionValue === 'string' ? 'expression' : 'number'" @change="setExpressionValue(($event.target as HTMLSelectElement).value === 'expression' ? String(expressionValue ?? 0) : Number.isFinite(Number(expressionValue)) ? Number(expressionValue) : 0)"><option value="number">{{ i18nText("数值") }}</option><option value="expression">{{ i18nText("表达式") }}</option></select>
      <input v-if="typeof expressionValue === 'string'" :value="expressionValue" @input="setExpressionValue(($event.target as HTMLInputElement).value)" />
      <input v-else type="number" step="any" :value="expressionValue"
        @input="setExpressionValue(($event.target as HTMLInputElement).value === '' ? null : ($event.target as HTMLInputElement).valueAsNumber)" />
      <span v-if="phasedExpression">
        <input type="checkbox" :aria-label="fieldName('post_addition')" :checked="object.post_addition === true"
          @change="emit('update:modelValue', { value: expressionValue, post_addition: ($event.target as HTMLInputElement).checked })" />
        {{ fieldName('post_addition') }}
      </span>
    </div>
    <input v-else-if="type === 'boolean'" type="checkbox" :checked="Boolean(modelValue)" @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)" />
    <div v-else-if="references" class="reference-fields">
      <input v-if="isItemReference" v-model="itemSearch" type="search" :placeholder="i18nText('搜索物品名称或 ID')" :aria-label="i18nText('搜索物品名称或 ID')" />
      <select :value="modelValue" :aria-label="fieldLabel" @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)">
        <option value="">{{ i18nText("请选择…") }}</option><option v-for="option in filteredReferences" :key="option.id" :value="option.id">{{ option.name }} · {{ option.id }}</option>
      </select>
    </div>
    <select v-else-if="enumOptions" :value="enumValue" @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)"><option value="">{{ i18nText("请选择…") }}</option><option v-for="option in enumOptions" :key="String(option)" :value="option">{{ choiceLabel(schema, option, label) }}</option></select>
    <input v-else-if="type === 'integer' || type === 'number'" type="number" :value="modelValue" :step="type === 'integer' ? 1 : 'any'" :min="schema.minimum" :max="schema.maximum" @input="numberInput" />
    <textarea v-else-if="label === 'description' || label === 'task_text'" :value="String(modelValue ?? '')" rows="4" @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)" />
    <input v-else :value="String(modelValue ?? '')" @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
  </label>
</template>

<style scoped>
summary { cursor: pointer; font-weight: 700; padding: 10px 0; color: var(--text); }
small { color: var(--muted); font-weight: 400; font-size: 11px; margin-left: 8px; }
.content-object, .content-array { min-width: 0; width: 100%; }
.reference-fields { display: grid; gap: 6px; min-width: 0; }
.duration-fields { display: grid; gap: 8px; flex: 1; min-width: 0; }
.field-list { display: grid; gap: 12px; padding: 6px 0 10px 12px; border-left: 2px solid var(--border); }
.field-row, .array-row { display: flex; gap: 8px; align-items: flex-start; min-width: 0; }
.array-row { border-bottom: 1px solid var(--border); padding: 8px 0 8px 12px; }
.array-actions { display: flex; flex: 0 0 auto; gap: 3px; padding-top: 8px; white-space: nowrap; }
.content-field { display: grid; grid-template-columns: minmax(100px, .7fr) minmax(130px, 1.3fr); gap: 12px; align-items: center; flex: 1; min-width: 0; }
.content-field > span { font-size: 13px; overflow-wrap: anywhere; }
.content-field small { display: block; margin: 3px 0 0; }
input, select, textarea { width: 100%; box-sizing: border-box; min-width: 0; }
input[type='checkbox'] { width: 20px; height: 20px; accent-color: var(--brand); }
.field-remove { flex: 0 0 28px; padding: 4px; color: var(--muted); }
.field-add { display: flex; gap: 8px; }
.field-add-button { margin: 10px 0; }
@media(max-width: 700px) { .content-field { grid-template-columns: 1fr; gap: 5px; } .field-list { padding-left: 8px; } .array-actions { flex: 0 0 auto; display: grid; grid-template-columns: repeat(2, auto); } }
</style>
