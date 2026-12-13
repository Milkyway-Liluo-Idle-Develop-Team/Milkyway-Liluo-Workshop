import { messageTable } from './i18n.ts'
import type { JsonObject } from './contentEditor.ts'
export const periodLabels: Record<string,string> = messageTable('activation.periods')
export const groupLabels: Record<string,string> = messageTable('activation.groups')
export const conditionLabels: Record<string,string> = messageTable('activation.conditions')
export function defaultCondition(kind='resource'): JsonObject {
  if(kind==='all'||kind==='any') return {[kind]:[defaultCondition()]}
  if(kind==='not') return {not:defaultCondition()}
  if(kind==='attribute') return {kind,subject:'self',attribute:'physical_power',op:'bigger_or_equal',value:0}
  if(kind==='event') return {kind,field:'damage',op:'bigger_or_equal',value:1}
  if(kind==='entity_count') return {kind,side:'enemy',op:'bigger_or_equal',value:1}
  if(kind==='uses') return {kind,period:'battle',group_by:'none',op:'smaller',value:1}
  if(kind==='effect_stacks')return {kind,subject:'self',effect_id:'',op:'smaller',value:1}
  if(kind==='last_skill')return {kind,skill_id:'__basic_attack__',op:'equal'}
  if(kind==='entities')return {kind,side:'enemy',quantifier:'any',condition:{...defaultCondition(),subject:'target'}}
  return {kind:'resource',subject:'self',resource:'hp',metric:'ratio',op:'smaller_or_equal',value:.3}
}

export function convertLegacyCondition(node: JsonObject): JsonObject | null {
  const parts:JsonObject[]=[]
  for(const raw of (node.normal_condition || []) as JsonObject[]) {
    const key=String(raw.key)
    const match=key.match(/^(self|target)_(hp|mp|sp)(_ratio)?$/)
    if(!match) return null
    parts.push({kind:'resource',subject:match[1]!,resource:match[2]!,metric:match[3]?'ratio':'value',op:raw.comparison_type!,value:raw.value!})
  }
  const groups:JsonObject[]=[]
  if(parts.length) groups.push(parts.length===1?parts[0]!:{all:parts})
  if(node.complex_condition) {
    const child=convertLegacyCondition(node.complex_condition as JsonObject)
    if(!child) return null
    groups.push(child)
  }
  if(!groups.length) return null
  const logic=String(node.logic_type || 'and').toLowerCase()
  const combined=groups.length===1?groups[0]!:{[logic==='and'?'all':'any']:groups}
  return logic==='nor'?{not:combined}:combined
}
