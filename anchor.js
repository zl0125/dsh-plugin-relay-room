// A native Workspace row is backed by a real Session, not by a participant.
// rc.2's sessionListMetadata only clears `blank` on turn/start. The native
// driver explicitly supports completing a first turn with zero entered steps.
import { PRESET, anchorId, isAnchorId, isUuid, workspaceDirectory, checkSessionOwner } from './protocol.js'

const isAnchor = session => session.header.agentPreset === PRESET &&
  isAnchorId(session.id) && !session.header.parentSession && !session.header.isSeeded

export function createAnchor(ctx) {
  const pending = new Map()
  const starters = new WeakMap()
  // Also gate a navigation session opened later through the ordinary DSH UI.
  ctx.on('agent/pre-step', async ({ agent, messages }, next) => {
    if (!isAnchor(agent.session)) return next()
    const id = starters.get(agent)
    if (id && messages.length === 1 && messages[0].id === id) {
      starters.delete(agent)
      return { kind: 'enter', messages: [] }
    }
    return { kind: 'reject' }
  })

  async function upsert(room, cwd, sessionId) {
    const checkWorkspace = () => {
      const current = ctx.workspaceRegistry.get(room.workspaceId)
      if (!current || workspaceDirectory(ctx.workspaceRegistry, current) !== cwd) throw Error('群聊导航工作区不匹配')
      checkSessionOwner(ctx.workspaceRegistry, room.workspaceId, sessionId)
      return current
    }
    checkWorkspace()
    if (ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) throw Error('群聊导航已归档，请先在 DSH 恢复该条目')
    const check = agent => {
      if (!isAnchor(agent.session) || agent.id !== sessionId || agent.session.header.cwd !== cwd ||
          agent.inbox.nextTurn.length || agent.inbox.nextStep.length) throw Error('群聊导航会话归属或队列异常')
    }
    const active = ctx.agents.get(sessionId)
    let handle
    if (!active) {
      const stored = await ctx.sessionPersistence.stat(sessionId)
      if (stored && (!isAnchor({id: sessionId,header: stored.header}) || stored.header.cwd !== cwd)) throw Error('群聊导航标识冲突')
      const setup = async (scope, agent) => {
        check(agent)
        await ctx.agentPresets.mount(scope, PRESET)
        scope.tools.restrict({allow:[]})
        scope.tools.guard(()=> '导航会话不执行工具')
        // Never allow a provider call, even if another pre-step listener rewrites the decision.
        scope.on('session/event', (session,event) => {
          if (session === agent.session && event.type === 'step/start') agent.cancel({kind:'user'})
        })
      }
      const agentOptions = {provider:'relay-room-navigation',model:'navigation-only'}
      handle = stored ? await ctx.agents.resume({resumeSessionId:sessionId,agentOptions,setup}) :
        await ctx.agents.create({sessionId,meta:{cwd,agentPreset:PRESET},agentOptions,setup})
    }
    const agent = active || handle.agent
    try {
      check(agent)
      const session = agent.session
      if (ctx.sessionQuery.getListMetadata(session).blank) {
        if (!handle || agent.status !== 'idle') throw Error('请关闭正在使用的空导航会话，再打开群聊')
        const id = crypto.randomUUID()
        starters.set(agent,id)
        agent.followup({id,role:'user',content:[{type:'text',text:'Relay Room navigation'}],source:{kind:'relay-room-navigation',roomId:room.id}})
        await agent.whenIdle()
        if (starters.has(agent) || ctx.sessionQuery.getListMetadata(session).blank || session.requestHeader()) throw Error('未能初始化无模型群聊导航')
      }
      const current = checkWorkspace()
      const title='👥 群聊 · '+room.name
      if (ctx.sessionTitle.get(session)?.title !== title) ctx.sessionTitle.rename(session,title)
      if (!current.sessionIds.includes(sessionId)) await current.attachSession(sessionId)
      return sessionId
    } finally {
      starters.delete(agent)
      await handle?.dispose()
    }
  }
  return async function ensure(room,cwd) {
    const id = anchorId(room.id)
    if (!isUuid(room.id) || (room.anchorId && room.anchorId !== id)) throw Error('无效群聊导航标识')
    const previous=pending.get(id)
    if(previous && previous.name===room.name && previous.cwd===cwd) return previous.promise
    const promise=(previous?.promise ?? Promise.resolve()).then(()=>upsert(room,cwd,id))
    pending.set(id,{name:room.name,cwd,promise})
    try { return await promise } finally { if(pending.get(id)?.promise===promise) pending.delete(id) }
  }
}
