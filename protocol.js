// Shared Relay Room protocol constants and session identity helpers.
export const API_VERSION = 3
export const PRESET = 'relay-room'
export const ANCHOR_PREFIX = 'relay-room-nav-'
export const DM_PREFIX = 'relay-dm-'

// Counts only image parts, never ordinary group files or desktop path references.
export function checkImageBatch(images, limits = {}) {
  const {maxImagesPerMessage: count,maxImageBytes: single,maxMessageImageBytes: batch}=limits
  if(images.length>count)throw Error(`本次共 ${images.length} 张图片，DSH 每条消息最多 ${count} 张，请分批发送。`)
  let total=0
  for(const {name,bytes} of images){
    if(bytes>single)throw Error(`图片「${name}」为 ${bytes} 字节，超过 DSH 单图上限 ${single} 字节，请压缩图片。`)
    total+=bytes
  }
  if(total>batch)throw Error(`本次图片合计 ${total} 字节，超过 DSH 单条消息图片上限 ${batch} 字节，请压缩或分批发送。`)
}

// Host Workspaces use environments since DSH 0.4. Never fall back to an old
// directory if a newer host cannot resolve the current environment.
export function workspaceDirectory(registry, workspace) {
  if (!workspace) return undefined
  if (!registry.environments && workspace.defaultEnvironmentId === undefined) return workspace.path
  const id = workspace.defaultEnvironmentId
  if (!id || !registry.environments?.mainDirectory) throw Error('无法解析 DSH 工作区默认环境')
  const root = registry.environments.mainDirectory(id)
  if (typeof root !== 'string' || !root) throw Error('工作区默认环境缺少主目录')
  return root
}

export function checkSessionOwner(registry, workspaceId, sessionId) {
  const owner = registry.resolveBySession?.(sessionId)
  if (owner && owner.id !== workspaceId) throw Error('会话已归属其他工作区，请先核对工作区绑定')
}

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
