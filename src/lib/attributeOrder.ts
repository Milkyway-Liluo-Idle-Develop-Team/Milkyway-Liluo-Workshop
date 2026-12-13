import {globalProductionAttributes} from './productionAttributes.ts'
const globals = Object.keys(globalProductionAttributes)
const professions = ['felling', 'mining', 'planting', 'crafting', 'forging', 'enhancing']
const suffixes = ['speed_multiplier', 'exp_gain_multiplier', 'level_buff', 'level_production_multiplier', 'production_multiplier', 'cost_multiplier', 'reward_mult', 'reward_flat']
function rank(id: string): number {
  const global = globals.indexOf(id)
  if (global >= 0) return global
  const common = ['exp_gain_multiplier', 'reward_mult', 'reward_flat'].indexOf(id)
  if (common >= 0) return 10 + common
  for (const [index, skill] of professions.entries()) {
    if (id.startsWith(skill + '_')) {
      const suffix = suffixes.indexOf(id.slice(skill.length + 1))
      return 100 + index * 20 + (suffix < 0 ? 19 : suffix)
    }
  }
  if (id.startsWith('furnace_')) return 300
  if (id.startsWith('pool_')) return 301
  if (id.startsWith('equipment_')) return 302
  if (id.startsWith('food_')) return 303
  return 400
}
export function compareAttributes(left: string, right: string): number {
  return rank(left) - rank(right) || left.localeCompare(right, 'en')
}
