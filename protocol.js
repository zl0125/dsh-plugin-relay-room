// Shared Relay Room protocol constants and session identity helpers.
export const API_VERSION = 2
export const PRESET = 'relay-room'
export const ANCHOR_PREFIX = 'relay-room-nav-'
export const DM_PREFIX = 'relay-dm-'

export const UUID_RE = /^[0-9a-f-]{36}$/i
export const ANCHOR_RE = /^relay-room-nav-[0-9a-f-]{36}$/i
export const DM_RE = /^relay-dm-([a-f0-9-]{36})-([a-f0-9-]{36})-(\d+)-(main|side2?)$/
export const DM_ANY_RE = /^relay-dm-([a-f0-9-]{36})-([a-f0-9-]{36})-(\d+)(-side2?|-main)?$/

export const isUuid = id => typeof id === 'string' && UUID_RE.test(id)
export const anchorId = roomId => ANCHOR_PREFIX + roomId
export const isAnchorId = id => typeof id === 'string' && ANCHOR_RE.test(id)
export const dmId = (roomId, memberId, generation, suffix = 'main') => `${DM_PREFIX}${roomId}-${memberId}-${generation}-${suffix}`
export const isDmId = id => typeof id === 'string' && DM_RE.test(id)

export function parseDmId(id) {
  const m = typeof id === 'string' ? DM_RE.exec(id) : null
  return m ? { roomId: m[1], memberId: m[2], generation: Number(m[3]), kind: m[4] } : null
}

export function parseAnyDmId(id) {
  const m = typeof id === 'string' ? DM_ANY_RE.exec(id) : null
  return m ? { roomId: m[1], memberId: m[2], generation: Number(m[3]), suffix: m[4] || '' } : null
}
