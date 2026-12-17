/**
 * Keeps ServerCore's automatic control off, as the pack ships it. It cuts mobs and distances once a tick passes
 * 40 ms, still a full 20 TPS, so every boss fight played smaller. Earlier versions of the app turned it on.
 */
export function withoutDynamicDistances(config: string): string {
  return config.replace(/(^dynamic:\s*(?:#.*\s*)*enabled: )true/m, '$1false')
}

const SECTION_START = /(?=^[^\s#])/m
const COMBAT_MATCHER = /^ +- ['"]?typeof:(?:monster|flying_monster|raider|projectile)['"]?[ \t]*(?:#.*)?$/m
const MOB_MATCHER = /^ +- ['"]?typeof:mob['"]?[ \t]*(?:#.*)?$/m
const NEARBY_RANGE = 32

export function withNearbyTicks(config: string, combatRange: number): string {
  return config.split(SECTION_START).map((section) => {
    if (!/^activation-range:[ \t]*(?:#.*)?\r?\n/.test(section) || !/^  enabled: +true[ \t]*(?:#.*)?$/m.test(section)) return section
    // Do not widen unrelated categories such as villagers and farm animals.
    return section.split(/(?=^    - name:)/m).map((group, index) => {
      if (index === 0 && !/^  default-activation-type:[ \t]*(?:#.*)?$/m.test(group)) return group
      const combat = COMBAT_MATCHER.test(group)
      if (index > 0 && !combat && !MOB_MATCHER.test(group)) return group
      const blocks = combat ? combatRange : NEARBY_RANGE
      const rangeKey = index === 0 ? /^(    activation-range: +)([1-9]\d*)(?=[ \t]*(?:#.*)?$)/m
        : /^(      activation-range: +)([1-9]\d*)(?=[ \t]*(?:#.*)?$)/m
      return group.replace(rangeKey, (match, prefix, range) =>
        Number(range) < blocks ? prefix + blocks : match)
    }).join('')
  }).join('')
}
