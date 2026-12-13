export function isPassiveSkill(skill:Record<string,any>):boolean {
  return skill.kind==='production'||Boolean(skill.trigger)||skill.activation?.mode==='reactive'
}
