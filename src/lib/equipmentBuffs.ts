import {enumName,text} from './i18n.ts'
import {toolTypeLabel} from './toolTypes.ts'

export const allEquipment = 'equipment_attribute_multiplier'
export const typedEquipment = 'equipment_type_attribute_multiplier'
export const buffAttributes = new Set([allEquipment,typedEquipment])
const defaults = ['equipment:weapon','equipment:shield','equipment:wear','equipment:necklace','equipment:relics','equipment:ornament',
  'tool:axe','tool:pickaxe','tool:hoe','tool:crafting_table','tool:hammer','tool:enhancing_table']

export function equipmentTypeLabel(target:string):string {
  const [kind,...parts]=target.split(':');const id=parts.join(':')
  return (kind==='tool'?text('工具'):text('装备'))+' · '+(kind==='tool'?toolTypeLabel(id):enumName(id,'type',id))
}
export function equipmentTypeChoices(items:Record<string,any>):Array<{id:string;name:string}> {
  const ids=new Set(defaults)
  for(const item of Object.values(items))for(const kind of ['equipment','tool']) {
    const id=item[kind+'_details']?.[kind==='tool'?'tool_type':'type']
    if(id)ids.add(kind+':'+id)
  }
  return [...ids].map(id=>({id,name:equipmentTypeLabel(id)}))
}
