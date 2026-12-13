<script setup lang="ts">
import { text as i18nText } from '@/lib/i18n'
import { messageTable } from '@/lib/i18n'
import { attributeName } from '@/lib/i18n'
import { computed } from 'vue'
import { conditionLabels, defaultCondition, convertLegacyCondition, periodLabels, groupLabels } from '@/lib/skillActivation'
import type { JsonObject, JsonValue } from '@/lib/contentEditor'
const props=withDefaults(defineProps<{modelValue:JsonValue; mode?:string; event?:string; targetType?:string; depth?:number; showIds?:boolean; attributes?:Record<string,string>;skills?:Record<string,string>;effects?:Record<string,string>}>(),{showIds:true,mode:'active',targetType:'single',depth:1,attributes:()=>({}),skills:()=>({}),effects:()=>({})})
const emit=defineEmits<{'update:modelValue':[value:JsonValue]}>()
const node=computed(()=>props.modelValue as JsonObject)
const legacy=computed(()=>!!node.value?.logic_type)
const kind=computed(()=>node.value?.all?'all':node.value?.any?'any':node.value?.not?'not':String(node.value?.kind || 'resource'))
const children=computed(()=>(node.value?.[kind.value] || []) as JsonObject[])
const kinds=computed(()=>Object.entries(conditionLabels).filter(([key])=>(key!=='event'||props.mode==='reactive')&&(props.depth<8||!['all','any','not','entities'].includes(key))))
const subjects=computed(()=>props.mode==='reactive'?{self:i18nText("自身"),target:i18nText("目标"),attacker:i18nText("攻击者")}:{self:i18nText("自身"),target:i18nText("目标")})
const ops={bigger:i18nText("大于"),equal:i18nText("等于"),smaller:i18nText("小于"),bigger_or_equal:i18nText("大于等于"),smaller_or_equal:i18nText("小于等于"),not_equal:i18nText("不等于")}
const eventFields=computed(()=>Object.fromEntries(Object.entries({damage:i18nText("实际伤害"),raw_damage:i18nText("原始伤害"),blocked:i18nText("格挡"),evaded:i18nText("闪避"),critical:i18nText("暴击"),damage_type:i18nText("伤害类型"),skill_id:i18nText("技能 ID"),is_basic:i18nText("基础攻击"),source:i18nText("事件来源"),sequence:i18nText("触发机会序号")}).filter(([key])=>!props.event||key==='sequence'||(['hit_dealt','hit_received','kill'].includes(props.event))||props.event==='skill_used'&&['skill_id','is_basic','source'].includes(key))))
const groupOptions=computed(()=>Object.entries(groupLabels).filter(([key])=>(key!=='attacker'||props.mode==='reactive')&&(key!=='target'||props.targetType==='single')))
const battleAttributes=computed(()=>Object.fromEntries(Object.entries(props.attributes).map(([id, name])=>[id,attributeName(id,name)])))
function set(key:string,value:JsonValue){ emit('update:modelValue',{...node.value,[key]:value}) }
function choose(value:string){const next=defaultCondition(value);if(value==='effect_stacks')next.effect_id=Object.keys(props.effects)[0] || '';if(value==='last_skill')next.skill_id=Object.keys(props.skills)[0] || '__basic_attack__';emit('update:modelValue',next)}
function setChild(index:number,value:JsonValue){const next=[...children.value];next[index]=value as JsonObject;set(kind.value,next)}
function remove(index:number){set(kind.value,children.value.filter((_,i)=>i!==index))}
function number(key:string,event:Event){const value=Number((event.target as HTMLInputElement).value);if(Number.isFinite(value))set(key,value)}
const booleanFields=['blocked','evaded','critical','is_basic'],stringFields=['damage_type','skill_id','source']
function setField(field:string){emit('update:modelValue',{...node.value,field,op:'equal',value:booleanFields.includes(field)?false:field==='damage_type'?'physical':field==='source'?'active':field==='skill_id'?Object.keys(props.skills)[0] || '__basic_attack__':0})}
const legacyKeys=messageTable('activation.legacyConditions')
function setLegacy(index:number,key:string,value:JsonValue){const rows=[...(node.value.normal_condition as JsonObject[])];rows[index]={...rows[index],[key]:value};set('normal_condition',rows)}
</script>
<template>
  <details class="condition-editor" open>
    <summary>{{ legacy?i18nText("旧条件"):conditionLabels[kind] || kind }}</summary>
    <template v-if="legacy">
      <select :value="String(node.logic_type).toLowerCase()" :aria-label="i18nText('旧条件逻辑')" @change="set('logic_type',($event.target as HTMLSelectElement).value)"><option value="and">{{ i18nText("全部满足") }}</option><option value="or">OR</option></select>
      <div v-for="(row,index) in (node.normal_condition as JsonObject[])" :key="index" class="fields">
        <select :value="row.key" :aria-label="i18nText('旧条件对象')" @change="setLegacy(index,'key',($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in legacyKeys" :key="id" :value="id">{{ name }}</option></select>
        <select :value="row.comparison_type" :aria-label="i18nText('比较方式')" @change="setLegacy(index,'comparison_type',($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in ops" :key="id" :value="id">{{ name }}</option></select>
        <input type="number" :value="row.value" step="any" :aria-label="i18nText('条件数值')" @input="setLegacy(index,'value',Number(($event.target as HTMLInputElement).value))" />
      </div>
      <button type="button" :disabled="!convertLegacyCondition(node)" @click="emit('update:modelValue',convertLegacyCondition(node)!)">{{ i18nText("转换为条件组") }}</button>
    </template>
    <template v-else-if="depth<=8">
      <label>{{ i18nText("条件类型") }} <select :value="kind" @change="choose(($event.target as HTMLSelectElement).value)"><option v-for="([id,name]) in kinds" :key="id" :value="id">{{ name }}</option></select></label>
      <template v-if="kind==='all'||kind==='any'">
        <div v-for="(child,index) in children" :key="index" class="child"><ConditionEditor :model-value="child" :mode="mode" :event="event" :target-type="targetType" :skills="skills" :effects="effects" :attributes="attributes" :depth="depth+1" :show-ids="showIds" @update:model-value="setChild(index,$event)" /><button type="button" :disabled="children.length<=1" :aria-label="i18nText('删除条件')" @click="remove(index)">×</button></div>
        <button type="button" :disabled="depth>=8||children.length>=64" @click="set(kind,[...children,defaultCondition()])">{{ i18nText("＋ 添加条件") }}</button>
      </template>
      <ConditionEditor v-else-if="kind==='not'" :model-value="node.not!" :mode="mode" :event="event" :target-type="targetType" :skills="skills" :effects="effects" :attributes="attributes" :depth="depth+1" :show-ids="showIds" @update:model-value="set('not',$event)" />
      <template v-else-if="kind==='entities'"><label>{{ i18nText("阵营") }} <select :value="node.side" @change="set('side',($event.target as HTMLSelectElement).value)"><option value="enemy">{{ i18nText("敌方") }}</option><option value="ally">{{ i18nText("己方") }}</option></select></label><label>{{ i18nText("集合判断") }} <select :value="node.quantifier" @change="set('quantifier',($event.target as HTMLSelectElement).value)"><option value="any">{{ i18nText("任一") }}</option><option value="all">{{ i18nText("全部") }}</option></select></label><ConditionEditor :model-value="node.condition!" :mode="mode" :event="event" :target-type="targetType" :skills="skills" :effects="effects" :attributes="attributes" :depth="depth+1" :show-ids="showIds" @update:model-value="set('condition',$event)" /></template>
      <div v-else class="fields">
        <label v-if="kind==='resource'||kind==='attribute'||kind==='effect_stacks'">{{ i18nText("对象") }} <select :value="node.subject" @change="set('subject',($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in subjects" :key="id" :value="id">{{ name }}</option></select></label>
        <label v-if="kind==='effect_stacks'">{{ i18nText("效果") }} <select :value="node.effect_id" @change="set('effect_id',($event.target as HTMLSelectElement).value)"><option value="">{{ i18nText("请选择…") }}</option><option v-for="(name,id) in effects" :key="id" :value="id">{{ name }}</option></select></label>
        <label v-if="kind==='last_skill'">{{ i18nText("技能") }} <select :value="node.skill_id" @change="set('skill_id',($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in skills" :key="id" :value="id">{{ showIds ? name + ' · ' + id : name }}</option></select></label>
        <template v-if="kind==='resource'"><label>{{ i18nText("资源") }} <select :value="node.resource" @change="set('resource',($event.target as HTMLSelectElement).value)"><option value="hp">{{ i18nText("生命") }}</option><option value="mp">{{ i18nText("魔力") }}</option><option value="sp">{{ i18nText("耐力") }}</option></select></label><label>{{ i18nText("指标") }} <select :value="node.metric" @change="set('metric',($event.target as HTMLSelectElement).value)"><option value="value">{{ i18nText("当前点数") }}</option><option value="ratio">{{ i18nText("当前比例（0–1）") }}</option></select></label></template>
        <label v-if="kind==='attribute'">{{ i18nText("属性") }} <select :value="node.attribute" @change="set('attribute',($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in battleAttributes" :key="id" :value="id">{{ name }}</option></select></label>
        <label v-if="kind==='entity_count'">{{ i18nText("阵营") }} <select :value="node.side" @change="set('side',($event.target as HTMLSelectElement).value)"><option value="enemy">{{ i18nText("敌方") }}</option><option value="ally">{{ i18nText("己方") }}</option></select></label>
        <label v-if="kind==='event'">{{ i18nText("命中结果") }} <select :value="node.field" @change="setField(($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in eventFields" :key="id" :value="id">{{ name }}</option></select></label>
        <template v-if="kind==='uses'"><label>{{ i18nText("计数周期") }} <select :value="node.period" @change="set('period',($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in periodLabels" :key="id" :value="id">{{ name }}</option></select></label><label>{{ i18nText("计数对象") }} <select :value="node.group_by" @change="set('group_by',($event.target as HTMLSelectElement).value)"><option v-for="([id,name]) in groupOptions" :key="id" :value="id">{{ name }}</option></select></label></template>
        <label>{{ i18nText("比较方式") }} <select :value="node.op" @change="set('op',($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in ops" v-show="!(kind==='last_skill'||kind==='event'&&[...booleanFields,...stringFields].includes(String(node.field)))||['equal','not_equal'].includes(id)" :key="id" :value="id">{{ name }}</option></select></label>
        <label v-if="kind!=='last_skill'">{{ i18nText("数值") }} <input v-if="kind==='event'&&booleanFields.includes(String(node.field))" type="checkbox" :checked="Boolean(node.value)" @change="set('value',($event.target as HTMLInputElement).checked)" /><select v-else-if="kind==='event'&&node.field==='damage_type'" :value="node.value" @change="set('value',($event.target as HTMLSelectElement).value)"><option value="physical">{{ i18nText("物理") }}</option><option value="magic">{{ i18nText("奥术") }}</option></select><select v-else-if="kind==='event'&&node.field==='source'" :value="node.value" @change="set('value',($event.target as HTMLSelectElement).value)"><option value="active">{{ i18nText("主动技能") }}</option><option value="reactive">{{ i18nText("被动技能") }}</option></select><select v-else-if="kind==='event'&&node.field==='skill_id'" :value="node.value" @change="set('value',($event.target as HTMLSelectElement).value)"><option v-for="(name,id) in skills" :key="id" :value="id">{{ showIds ? name + ' · ' + id : name }}</option></select><input v-else type="number" step="any" :min="node.metric==='ratio'?0:undefined" :max="node.metric==='ratio'?1:undefined" :value="node.value" @input="number('value',$event)" /></label>
      </div>
    </template>
    <span v-else class="error">{{ i18nText("条件层数超限") }}</span>
  </details>
</template>
<style scoped>
.condition-editor{width:100%;min-width:0;border:1px solid var(--border);border-radius:10px;padding:10px;background:var(--surface-2)}
summary{cursor:pointer;margin-bottom:10px;font-weight:700}label{display:grid;gap:5px;font-size:12px}.fields{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.fields label{flex:1;min-width:115px}.child{display:flex;gap:6px;margin:8px 0}select,input{min-width:0;max-width:100%}.error{color:var(--danger)}
</style>
