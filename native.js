// New members own normal root Sessions. Existing side Sessions stay readable.
import {memberFiles} from './member-files.js'
import {lookupActions} from './lookup.js'
const privateActions=['members','goal','tell_member',...Object.keys(lookupActions)]
const avatarActions=[...privateActions,'publish_files']
const PRESET = 'relay-room'
function memberHeader(id,h,anchor){
  if(!h||h.isSeeded||h.agentPreset===PRESET||h.delegationDepth>0)return false
  return id.endsWith('-main')?!h.parentSession&&!h.origin:
    /-side2?$/.test(id)&&h.origin==='side'&&h.parentSession===anchor
}
const actions = {
  ...lookupActions,
  goal:'{} 查询当前群目标，不是个人目标',goal_history:'{revision?} 授权旧版目标',goal_reference:'{} 目标引用，文件用 file 获取',goal_progress:'{before?} 目标进展',
  goal_report:'{text} 公开报告实际进展和证据',goal_check:'{text} 公开核对要求及差距',goal_propose:'{text} 公开建议修订，不改变目标',goal_blocked:'{text} 暂停并说明所需决定',goal_ready:'{text} 提议完成及依据，须人类确认',
  members: '{}',
  tell_member: '{target:成员代号,text} 用户明确授权时，将 text 单独公开给一名群成员；不要包含私聊原文或其他私密背景',
  invite: '{target:成员代号,question,returnToMe?:boolean} 异步邀请，不直接执行',
  delegate: '{target:成员代号,task} 委派具体任务并请求返回结果',
  wait: '{target:成员代号,label} 等待指定结果，无需轮询', outcome: '{id?,label?,text} 按 handoffs 的 id 提交委派结果，或按 label 提交具名成果',
  review: '{id,verdict,text,target?} 对 handoffs 中的结果复查：pass 成员认可、rework 返回修改（可另指 target）、blocked 暂停请人决定；text 写依据或具体意见',
  revision: '{title,text,base?} 提交候选版本', list: '{path?,offset?} 浏览文件目录，默认工作区根目录', read: '{path,offset?} 读取文件，项目相对路径或本机绝对路径',
  write: '{path,text,expectedSha256} 更新需提供上次读取的哈希，新建传空字符串',
  move: '{path,destination,expectedSha256} 用户明确要求时移动或重命名已读文件，不覆盖目标',
  delete: '{path,expectedSha256} 仅在用户明确要求时删除已读文件',
}
const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value)
const hasPending = agent => agent.inbox.nextTurn.length > 0 || agent.inbox.nextStep.length > 0
// The standard DSH preset appends these trusted context blocks after pre-step.
// They can never commit a delivery or authorize a room tool by themselves.
const contextKinds=new Set(['agent-instructions','runtime-context','ptc-mode','skill-catalog','time-context','tool-registry'])
const contextOnly=msg=>contextKinds.has(msg.source?.kind)
const textOf = message => message.content.filter(b => b.type === 'text').map(b => b.text).join('')
function withRoster(decision,text){
  const message={id:crypto.randomUUID(),role:'user',source:{kind:'relay-room-roster'},content:[{type:'text',text}]}
  return {...decision,messages:[...decision.messages,message]}
}

function relayTool(mode, authorize, onTool, channel='public') {
  const names = Object.keys(actions).filter(name => {
    if(channel!=='public')return name==='members'||(['private','direct'].includes(channel)&&privateActions.includes(name))
    if(name==='tell_member')return false
    if (name === 'write') return mode === 'write'||mode==='project'
    if (name === 'move'||name==='delete')return mode==='project'
    if (name === 'list') return mode==='project'||mode==='inspect'
    if (name === 'read') return ['read','write','project','inspect'].includes(mode)
    return true
  })
  return Object.freeze({
    name: 'relay', host: 'independent',
    description: (channel==='public'?'仅对当前群聊使用。':'仅对当前成员私聊使用；私聊默认不公开，只有用户明确要求转达时才能调用 tell_member，且仅公开其 text 字段。') + 'action 对应的字段放入 args：' + names.map(n => n + ' ' + actions[n]).join('；'),
    parameters: {
      type: 'object', additionalProperties: false, required: ['action', 'args'],
      properties: { action: { type: 'string', enum: names }, args: { type: 'object', additionalProperties: true } },
    },
    output: { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] },
    async execute(input, exec) {
      if (!authorize(exec)) throw new Error('群工具授权已失效')
      if (!isObject(input) || !names.includes(input.action) || !isObject(input.args)) throw new Error('请提供有效的 action 与 args 对象')
      exec.signal.throwIfAborted()
      const result = await onTool(input.action, input.args, exec.signal, exec)
      exec.signal.throwIfAborted()
      return JSON.stringify(result ?? null)
    },
  })
}

function addUsage(state, usage) {
  if (!usage) return
  state.usage ??= {}
  const total = usage.totalTokens ?? (usage.inputTokens + usage.outputTokens)
  for (const key of ['inputTokens', 'outputTokens', 'totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens']) {
    const value = key === 'totalTokens' ? total : usage[key]
    if (Number.isFinite(value)) state.usage[key] = (state.usage[key] ?? 0) + value
  }
}

// Ordinary private input belongs to this Session but is never replayed to the room.
async function checkHistory(session, ownerId, requestId) {
  for (const { type, data } of await session.readEvents()) {
    if (type !== 'user/message' && type !== 'agent/inbox/spliced') continue
    for (const msg of type === 'user/message' ? [data] : data.inserted) {
      if (msg.source.kind !== PRESET) continue
      if (msg.source.ownerId !== ownerId) throw new Error('会话属于其他成员')
      if (msg.source.requestId === requestId) throw new Error('该请求已投递，请核对原生会话，禁止自动重发')
    }
  }
}

function scopeDelivery(ctx, agent, options, state, route, valid) {
  const { mode, channel='public', onTool, onDelta, signal } = options
  const scoped = agent.ctx
  const permitted = exec => state.committed && !state.reason && !state.invalid && !signal.aborted &&
    exec.agent === agent && exec.name === 'relay' && exec.definition === tool && !exec.parent &&
    exec.toolStep?.agent === agent && exec.toolStep.declares(tool) && state.calls.has(exec.callId) && valid()
  const files=memberFiles(ctx,options,agent.session)
  const tool = relayTool(mode, permitted, (action, args, signal, exec) => {
    if (action === 'write') {
      const policy = ctx.sandboxPolicy?.resolve({ session: exec.agent.session })
      if (!policy || !['workspace-write', 'danger-full-access'].includes(policy.mode) ||
          policy.sessionId !== options.sessionId || policy.workspaceRoot !== options.cwd) {
        throw new Error('DSH 当前成员的沙箱策略不允许写入此工作区')
      }
    }
    return onTool(action, args, signal,files)
  },channel)
  const keep=dispose=>state.cleanup.push(dispose)
  const on=(name,fn)=>keep(scoped.on(name,fn))
  // A persistent native preset can already own the root. Never replace it.
  // Keep the preset's registry intact on ordinary turns. Relay's call-id
  // checks apply only to relay, never to DSH's own tools or nested calls.
  const nativeAllowed=()=>options.nativeTools?.()===true
  if(options.acquireTools)on('tools/pre-execute',async(exec,next)=>{
    if(exec.agent!==agent||exec.name==='relay'||['read','glob','grep','read_image'].includes(exec.name))return next()
    if(!await options.acquireTools(exec.signal)||!nativeAllowed()||signal.aborted||exec.signal.aborted)return {kind:'deny',reason:'群聊工具已取消、暂停或授权已变更'}
    return next()
  })
  keep(scoped.tools.guard(exec => {
    if(exec.name==='relay')return permitted(exec)?undefined:'群工具授权已失效'
    if(exec.name==='relay_room_private'||exec.agent!==agent||!state.committed||state.invalid||state.reason||signal.aborted||!valid()||!nativeAllowed())return '当前轮次已结束、暂停或限制了原生工具'
  }))
  if(!nativeAllowed())keep(scoped.tools.restrict({allow:[]}))
  keep(scoped.tools.register(tool))
  function checkTools() {
    const entries = scoped.tools.getAll(agent)
    if (!entries.includes(tool)&&!entries.some(t=>t.name==='run_code')) throw new Error('当前预设不支持群聊工具')
  }
  const ours = msg => msg.source.kind === PRESET && msg.source.ownerId === state.ownerId &&
    msg.source.requestId === options.requestId && state.sent.has(msg.id)
  on('agent/inbox/inserted', ({ message }) => {
    if (!ours(message)&&!contextOnly(message)) state.invalid = true
  })
  let lastRoster=options.roster,lastSupplement=0
  on('agent/pre-step', async (event, next) => {
    const { messages, turn, modelSelection } = event
    if (!state.started || state.invalid || !valid() || !messages.every(m=>ours(m)||contextOnly(m)) ||
        (state.turn == null ? !messages.some(m => m.id === state.id) : state.turn !== turn) ||
        modelSelection.provider !== route.provider || modelSelection.model !== route.model ||
        modelSelection.reasoningEffort !== route.reasoningEffort || ++state.steps > 32) {
      if(state.steps>32)state.stepLimit=true
      state.invalid = true
      return { kind: 'reject' }
    }
    state.turn = turn
    checkTools()
    const decision = await next()
    if (decision.kind === 'enter' && (state.invalid || !valid() ||
        !decision.messages.every(m => ours(m) || contextOnly(m)) ||
        !messages.every(m => decision.messages.some(x => x.id === m.id)))) {
      state.invalid = true
      return { kind: 'reject' }
    }
    if(decision.kind==='enter'&&options.currentRoster){
      const roster=options.currentRoster()
      const notes=options.supplements?.(lastSupplement)||[]
      if(roster!==lastRoster||notes.length){
        const updated=withRoster(decision,[roster!==lastRoster?roster:'',...notes.map(n=>n.text)].filter(Boolean).join('\n'))
        if(notes.length)lastSupplement=notes.at(-1).seq
        state.rosterId=updated.messages.at(-1).id
        lastRoster=roster
        return updated
      }
    }
    return decision
  })
  on('session/event', (session, { type, data, seq }) => {
    if (session !== agent.session || !state.started || state.invalid) return
    if (type === 'user/message') {
      if (contextOnly(data)||data.source?.kind==='relay-room-roster'&&data.id===state.rosterId) return
      if (!ours(data)) state.invalid = true
      else if (data.id === state.id) {state.committed = true;state.inputSeq=seq}
      return
    }
    if (data?.turn !== state.turn) return
    if (type === 'turn/end') state.reason = data.reason
    if (!state.committed || state.reason) return
    // DSH announces accepted deliverables and the change summary separately.
    // Keep event coordinates, not model-supplied tool arguments or file bytes.
    if(channel==='public'&&Number.isSafeInteger(seq)&&seq>=0){
      if(type==='workspace/changes')state.changeSeq=seq
      if(type==='deliverables/presented'&&Array.isArray(data.files)){
        data.files.forEach((file,index)=>{
          if(typeof file?.path!=='string'||!file.path.trim()||file.path.length>4096)return
          state.presented.set(file.path,{seq,index,path:file.path,description:typeof file.description==='string'?file.description.slice(0,500):''})
        })
      }
    }
    if (type === 'assistant/attempt' || type === 'assistant/message') addUsage(state, data.usage)
    if (type === 'assistant/message') {
      state.final = data.message
      state.calls = new Set(data.message.content.filter(b => b.type === 'tool-call' && b.name === 'relay').map(b => b.id))
    }
    if(type==='tool/call'&&data.name!=='relay'){
      const files=[]
      try{
        if(['edit','write','apply_patch'].includes(data.name)){
          const args=JSON.parse(data.arguments)
          if(data.name==='apply_patch'){
            for(const line of String(args.input||'').split(/\r?\n/)){
              const header=line.match(/^\*\*\* (?:Add File|Update File|Move to): (.+)$/)
              if(header&&files.length<16)files.push(header[1])
            }
          }else files.push(args.file_path)
        }
      }catch{} // Unrecognised payload: do not infer any paths.
      state.nativeCalls.set(data.callId,{name:data.name,files})
      options.onActivity?.([...state.nativeCalls.values()].map(x=>x.name))
    }
    if (type === 'tool/result') {
      const id=data.message.toolCallId,{name,files}=state.nativeCalls.get(id)||{}
      state.calls.delete(id)
      if(name){
        state.nativeCalls.delete(id)
        options.onActivity?.([...state.nativeCalls.values()].map(x=>x.name))
        if(!data.error&&!data.message.isError)for(const file of files)if(file)options.onFile?.(file)
        // Never forward arguments, stdout or private tool payloads to the room.
        const key=`${name} · ${data.error||data.message.isError?'工具报错':'已返回'}`
        state.evidence.set(key,(state.evidence.get(key)||0)+1)
      }
    }
  })
  on('agent/assistant-stream', ({ frame }) => {
    if (!state.committed || state.invalid || signal.aborted || state.reason) return
    if (frame.type === 'start' && frame.turn === state.turn) {
      state.attempt = frame.attemptId
      state.partial = ''
    } else if (frame.type === 'chunk' && frame.attemptId === state.attempt && frame.chunk.type === 'text-delta') {
      state.partial += frame.chunk.text
      onDelta?.(state.partial)
    }
  })
  return checkTools
}

function capacityHint(session,route){
  const stamp=JSON.stringify([route.provider,route.model,session.surface?.replaceGeneration??null])
  try{
    const c=session.requestContext?.()
    if(!c?.contextWindow||c.provider!==route.provider||c.model!==route.model)return {stamp}
    const nodes=session.surface.nodes
    let extra=0
    for(let i=nodes.length-1;i>=0&&i>=nodes.length-128;i--){
      const e=session.eventAt(nodes[i])
      if(!e)return {stamp}
      if(e.type==='assistant/message'&&e.data.usage?.inputTokens>0){
        const u=e.data.usage
        return {stamp,window:c.contextWindow,used:Math.max(u.totalTokens||0,u.inputTokens+(u.outputTokens||0))+extra}
      }
      extra+=JSON.stringify(e.data.message?.content||e.data.content||[]).length
    }
  }catch{} // Missing usage is unknown, not zero. Never copy native message bodies.
  return {stamp}
}
export function createNative(ctx) {
  const active = new Map()
  let closed = false
  let privateRelayHandler
  function flatten(catalog) {
    return catalog.groups.flatMap(group => group.models.map(model => ({
      provider: group.id, model: model.id, efforts: model.reasoning?.efforts.map(e => e.id) ?? [],
      default: group.id === catalog.default.provider && model.id === catalog.default.model,
    })))
  }
  async function models() {
    return flatten(await ctx.modelController.catalog())
  }

  // Both avatar navigation and group delivery resolve through this same binding.
  const opening = new Map()
  const privateTools = new Map()
  function privateOwner(agent){
    const match=/^relay-dm-([a-f0-9-]{36})-([a-f0-9-]{36})-(\d+)-(?:main|side2?)$/.exec(agent.id)
    const header=agent.session?.header
    if(!match||!memberHeader(agent.id,header,`relay-room-nav-${match[1]}`))return null
    return match
  }
  function attachPrivateTool(agent){
    const owner=privateOwner(agent)
    if(!owner||privateTools.has(agent.id))return
    let record
    const tool=Object.freeze({
      name:'relay_room_private',host:'independent',
      description:'成员私聊：可只读查询获授权资料。公开操作须本轮用户明确要求。publish_files {} 从用户指令提取文件名，仅公开工作区文件路径引用，跟随原件变化，不保存副本，不召集成员。未点名或不明确时列出候选，请用户回复“把 文件名1、文件名2 发到群里”。其他参数放 args：'+privateActions.map(k=>k+' '+actions[k]).join('；'),
      parameters:{type:'object',additionalProperties:false,required:['action','args'],properties:{
        action:{type:'string',enum:avatarActions},
        args:{type:'object',additionalProperties:true},
      }},
      output:{schema:{type:'string'},render:(_,text)=>[{type:'text',text}]},
      async execute(input,exec){
        const authorized=record?.active&&exec.agent===agent&&exec.name==='relay_room_private'&&exec.definition===tool&&!exec.parent
        if(!authorized)throw Error('Relay Room 私聊工具授权已失效')
        if(!isObject(input)||!avatarActions.includes(input.action)||!isObject(input.args))throw Error('请提供有效的 action 与 args 对象')
        exec.signal.throwIfAborted()
        if(typeof privateRelayHandler!=='function')throw Error('Relay Room 群聊服务暂不可用')
        const result=await privateRelayHandler({sessionId:agent.id,callId:exec.callId,humanText:record.humanRequest,humanTurn:record.humanTurn,action:input.action,args:input.args})
        exec.signal.throwIfAborted()
        return JSON.stringify(result??null)
      },
    })
    record={agent,tool,active:true,dispose:null,install:null,humanRequest:'',humanTurn:null}
    record.install=()=>{
      if(!record.active||record.dispose||ctx.agents.get(agent.id)!==agent)return
      record.dispose=agent.ctx.effect(()=>{
        const unregister=agent.ctx.tools.register(tool)
        const unguard=agent.ctx.tools.guard(exec=>exec.name==='relay_room_private'&&
          !(exec.agent===agent&&exec.definition===tool&&!exec.parent)?'仅允许当前成员私聊中的 Relay Room 转达工具':undefined)
        const claimed=agent.ctx.on('agent/inbox/claimed',({agent:owner,message,turn})=>{
          if(owner===agent&&message.source?.kind==='user'){record.humanRequest=textOf(message);record.humanTurn=turn}
        })
        const stopping=agent.ctx.on('agent/turn-stopping',({agent:owner,turn})=>{if(owner===agent&&turn===record.humanTurn){record.humanRequest='';record.humanTurn=null}})
        let lastTurn,lastRoster
        const preStep=agent.ctx.on('agent/pre-step',async({agent:owner,turn},next)=>{
          const decision=await next()
          if(owner!==agent||decision.kind!=='enter'||closed||!record.active||active.has(agent.id)||opening.has(agent.id)||!privateRelayHandler)return decision
          let roster
          try{roster=privateRelayHandler({sessionId:agent.id,action:'rosterContext'})}
          catch{roster=null}
          if(lastTurn===turn&&lastRoster===roster)return decision
          lastTurn=turn;lastRoster=roster
          if(roster===null)return withRoster(decision,'当前群成员目录不可用。不要根据旧名单操作群聊或使用 relay_room_private 转达。')
          return withRoster(decision,roster+' 当前是私聊。relay_room_private：查名单用 members，定向传话用 tell_member，发文件到本群用 publish_files，不需要指定接收成员。仅按本轮用户明确要求公开。')
        })
        return ()=>{preStep();stopping();claimed();unguard();unregister()}
      },'relay-room: member private relay tool')
    }
    record.suspend=()=>{
      const dispose=record.dispose;record.dispose=null;dispose?.()
      return ()=>record.install()
    }
    record.install();privateTools.set(agent.id,record)
  }
  function detachPrivateTool(agent){
    const record=privateTools.get(agent.id)
    if(!record||record.agent!==agent)return
    record.active=false;const dispose=record.dispose;record.dispose=null;dispose?.();privateTools.delete(agent.id)
  }
  ctx.effect(()=>{
    const created=ctx.on('agent/created',({agent})=>attachPrivateTool(agent))
    const disposed=ctx.on('agent/disposed',({agent})=>detachPrivateTool(agent))
    for(const agent of ctx.agents.list())attachPrivateTool(agent)
    return ()=>{created();disposed();for(const record of [...privateTools.values()])detachPrivateTool(record.agent)}
  },'relay-room: expose member relay tool in native Session')
  async function privateSession({sessionId, parentSession, workspaceId, cwd, member, title}) {
    if (opening.has(sessionId)) return opening.get(sessionId)
    const task = (async () => {
      const ws = ctx.workspaceRegistry.get(workspaceId)
      if (closed || !ws || ws.path !== cwd || !sessionId.startsWith('relay-dm-') || !ws.sessionIds.includes(parentSession)) throw Error('私聊工作区已变化')
      if (ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) throw Error('私聊已归档，请先在 DSH 中恢复该会话')
      if(member.fresh&&sessionId.endsWith('-side')&&ws.sessionIds.includes(sessionId+'2'))
        return privateSession({sessionId:sessionId+'2',parentSession,workspaceId,cwd,member,title})
      const header = ctx.agents.get(sessionId)?.session.header ?? (await ctx.sessionPersistence.stat(sessionId))?.header
      if(!header&&!member.fresh)throw Error('成员会话已丢失，请明确重建，不能自动替换')
      if (header) {
        if (header.cwd !== cwd || !memberHeader(sessionId,header,parentSession)) throw Error('私聊与当前群的绑定不一致，已阻止打开')
        if(ws.sessionIds.includes(sessionId))return sessionId
        if(ctx.agents.get(sessionId))throw Error('请先关闭旧版私聊再重试')
      }
      const preset = ctx.agentPresets.defaultId
      if (!preset || preset === PRESET) throw Error('请在 DSH 选择普通会话默认预设')
      const catalog = await models()
      const route = catalog.find(x => member.model ? x.provider === member.provider && x.model === member.model : x.default)
      if (!route) throw Error('成员模型不可用，请先修改群成员设置')
      const selection = {provider:route.provider, model:route.model}
      if (member.effort && route.efforts.includes(member.effort)) selection.reasoningEffort = member.effort
      // DSH reuses blank workspace sessions. Commit a navigation-only turn
      // before binding, so New Session never borrows a private thread.
      const setup=async (scope,agent)=>{
        if(hasPending(agent))throw Error('私聊存在待发送消息')
        await ctx.agentPresets.mount(scope,header?.agentPreset||preset)
        scope.on('agent/pre-step',async()=>({kind:'enter',messages:[]}))
        scope.on('session/event',(session,event)=>{if(session===agent.session&&event.type==='step/start')agent.cancel({kind:'user'})})
      }
      const agentOptions={provider:'relay-room-navigation',model:'navigation-only'}
      const handle=header?await ctx.agents.resume({resumeSessionId:sessionId,setup,agentOptions}):
        await ctx.agents.create({sessionId,meta:{cwd,agentPreset:preset,...(sessionId.endsWith('-main')?{}:{origin:'side',parentSession})},agentOptions,setup})
      try {
        const {agent}=handle
        if(!memberHeader(sessionId,agent.session.header,parentSession))throw Error('成员会话类型与预期不符')
        if(ctx.sessionQuery.getListMetadata(agent.session).blank){
          agent.followup({id:crypto.randomUUID(),role:'user',content:[{type:'text',text:'Relay Room navigation'}],source:{kind:'relay-room-navigation'}})
          await agent.whenIdle()
          if(ctx.sessionQuery.getListMetadata(agent.session).blank||agent.session.requestHeader())throw Error('无法初始化私聊')
        }
        if(!header)agent.model.select(selection)
        ctx.sessionTitle.rename(agent.session, title)
        await ws.attachSession(sessionId)
      } finally { await handle.dispose() }
      return sessionId
    })()
    opening.set(sessionId, task)
    try { return await task } finally { opening.delete(sessionId) }
  }

  async function deliver(options) {
    const { sessionId, workspaceId, cwd, requestId, parentSession, ownerId, signal,
      prompt, images = [], onReady } = options
    signal.throwIfAborted()
    if (!sessionId || !requestId || !ownerId || !cwd || !workspaceId || !prompt || !!options.provider !== !!options.model) throw new Error('原生会话请求参数不完整')
    const workspace = ctx.workspaceRegistry.get(workspaceId)
    if (!workspace || workspace.path !== cwd || !parentSession || !workspace.sessionIds.includes(parentSession)) throw new Error('请先将群聊关联至当前工作区')
    const available = () => !signal.aborted && ctx.workspaceRegistry.get(workspaceId)?.path === cwd &&
      !ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)
    if (!available() || !workspace.sessionIds.includes(sessionId)) throw new Error('会话已归档或工作区已关闭')
    const stored = await ctx.sessionPersistence.stat(sessionId, { signal })
    const [roomId,memberId]=ownerId.split(':')
    const preset=stored?.header.agentPreset
    if (!preset || preset===PRESET || parentSession!=='relay-room-nav-'+roomId || !sessionId.startsWith(`relay-dm-${roomId}-${memberId}-`) ||
        stored.header.cwd!==cwd || !memberHeader(sessionId,stored.header,parentSession)) {
      throw new Error('不允许接管其他会话，或群成员的原生会话已失效')
    }
    const catalog = await ctx.modelController.catalog()
    const state = { id: crypto.randomUUID(), ownerId, sent: new Set(), calls: new Set(), nativeCalls:new Map(),evidence:new Map(),presented:new Map(),steps: 0, usage: null, cleanup:[] }
    function input(id, content) {
      state.sent.add(id)
      return { id, role: 'user', content, source: { kind: PRESET, requestId, ownerId, form: 'relay', ...(id===state.id&&options.display?{display:options.display}:{}) } }
    }
    const bound = agent => available() && agent.session.header.cwd === cwd &&
      ctx.workingDirectory.get(agent.session) === cwd && !ctx.workingDirectory.host(agent.session) &&
      agent.session.id===sessionId && memberHeader(sessionId,agent.session.header,parentSession) &&
      ctx.agentPresets.presetForSession(agent.session) === preset && ctx.agents.get(sessionId)===agent
    async function setup(scope, agent) {
      if (hasPending(agent)) throw new Error('原生会话有待处理输入，已暂停')
      await ctx.agentPresets.mount(scope, preset)
    }
    signal.throwIfAborted()
    const live=ctx.agents.get(sessionId)
    const handle=live?null:await ctx.agents.resume({setup,agentOptions:catalog.default,signal,resumeSessionId:sessionId})
    const agent=live||handle.agent
    let restorePrivateTool
    const stop = () => {if(!state.reason&&state.started)agent.cancel({ kind: 'user' }, { keepInbox: true })}
    try {
      await checkHistory(agent.session,ownerId,requestId)
      signal.throwIfAborted()
      if (!bound(agent) || agent.status !== 'idle' || hasPending(agent) || state.invalid) throw new Error('原生会话已被占用')
      restorePrivateTool=privateTools.get(agent.id)?.suspend?.()
      const route=agent.model.current()
      const {provider,model,reasoningEffort:effort}=route||{}
      const selection=flatten(catalog).find(m=>m.provider===provider&&m.model===model)
      if(!selection || (effort&&!selection.efforts.includes(effort)))throw Error('请在成员原生会话选择可用模型及推理强度')
      const content=await ctx.attachments.admitPromptContent([
        {type:'text',text:options.prepareContext?.(capacityHint(agent.session,route))??prompt},
        ...images.map(({name,mediaType,base64})=>({type:'image',mediaType,data:base64,...(name?{name}:{})})),
      ])
      if(!bound(agent)||agent.status!=='idle'||hasPending(agent))throw Error('准备上下文时原生会话已被占用')
      const checkTools=scopeDelivery(ctx,agent,options,state,route,()=>bound(agent))
      checkTools()
      signal.addEventListener('abort', stop, { once: true })
      signal.throwIfAborted()
      state.started = true
      agent.followup(input(state.id, content))
      onReady?.({ steer(text) {
        if (!state.started || state.reason || state.invalid || agent.status !== 'running' || !bound(agent) || !text?.trim()) return false
        agent.steer(input(crypto.randomUUID(), [{ type: 'text', text }]))
        return true
      } })
      await agent.whenIdle()
      signal.throwIfAborted()
      // The owned handle closes and flushes only this Session in finally.
      if(state.stepLimit)throw Error('本次成员发言已达到 32 个原生步骤，请核对实际修改后再继续，不会自动重试')
      if (state.invalid || !bound(agent) || hasPending(agent)) throw new Error('群聊会话出现外部输入或状态不一致，已停止发布')
      if (state.reason?.kind !== 'completed') throw new Error(state.reason?.error?.message || `原生会话未完成：${state.reason?.kind ?? '未知'}`)
      const message = state.final
      if (!state.committed || !message || message.source.provider !== provider || message.source.model !== model ||
          message.content.some(b => b.type === 'tool-call') || !textOf(message).trim()) throw new Error('没有可发布的原生最终回答')
      const evidence=Array.from(state.evidence,([key,count])=>`${key} × ${count}`)
      const output=Number.isSafeInteger(state.inputSeq)&&(state.presented.size||state.changeSeq!=null)?{
        inputSeq:state.inputSeq,inputId:state.id,changeSeq:state.changeSeq,files:[...state.presented.values()]
      }:undefined
      return { text: textOf(message), turn: state.turn, usage: state.usage, provider, model, effort,evidence,output }
    } finally {
      state.started = false
      state.invalid = true
      signal.removeEventListener('abort', stop)
       try{for(const release of state.cleanup.reverse())release()}finally{
         try{await handle?.dispose()}finally{if(!handle)restorePrivateTool?.()}
       }
    }
  }

  async function run(options) {
    if (closed || active.has(options.sessionId)) throw new Error('原生群聊已关闭或会话正忙')
    const abort = new AbortController()
    const signal = options.signal ? AbortSignal.any([abort.signal, options.signal]) : abort.signal
    const done = Promise.resolve().then(() => deliver({ ...options, signal }))
    active.set(options.sessionId, { abort, done })
    try { return await done } finally { active.delete(options.sessionId) }
  }
  async function dispose() {
    closed = true
    const current = [...active.values()]
    for (const item of current) item.abort.abort()
    await Promise.allSettled(current.map(item => item.done))
  }
  async function ownedSessions(r,cwd){
    const anchor='relay-room-nav-'+r.id
    const legacy=new Set(r.members.flatMap(m=>[m.sessionId,...(m.legacyIds||[])]))
    const dm=new RegExp(`^relay-dm-${r.id}-([a-f0-9-]{36})-(\\d+)(-side2?|-main)?$`)
    const ids=[]
    for(const {header:h} of await ctx.sessionPersistence.list()){
      const id=h.id,match=dm.exec(id)
      const child=h.parentSession===anchor&&h.origin==='side'
      if(id!==anchor&&!match&&!child&&!legacy.has(id))continue
      const direct=match&&r.members.some(m=>m.id===match[1]&&Number(match[2])<=m.generation)
      const group=h.agentPreset===PRESET&&(id===anchor?!h.parentSession:child||legacy.has(id)&&!h.parentSession)
      const owned=direct&&(match[3]==='-main'?memberHeader(id,h,anchor):child||(!h.parentSession&&!match[3]))
      if(h.cwd!==cwd||h.isSeeded||!(owned||group))throw Error('存在无法确认归属的关联会话，已停止解散')
      const a=ctx.agents.get(id)
      if(opening.has(id)||active.has(id)||a&&(a.status!=='idle'||hasPending(a)))throw Error('有成员会话正在运行或排队，请先停止')
      ids.push(id)
    }
    return ids.sort((a,b)=>Number(a===anchor)-Number(b===anchor)||a.localeCompare(b))
  }
  // Discover pre-upgrade generations too. Listing must never resume or create an Agent.
  async function pastSessions({workspaceId,cwd,roomId,memberId,generation}){
    const ws=ctx.workspaceRegistry.get(workspaceId),anchor='relay-room-nav-'+roomId
    if(!ws||ws.path!==cwd||!ws.sessionIds.includes(anchor))throw Error('群聊工作区已变化')
    const prefix=`relay-dm-${roomId}-${memberId}-`,rows=[]
    const archived=new Set(ctx.workspaceRegistry.archivedSessionIds)
    for(const {header:h} of await ctx.sessionPersistence.list()){
      if(!h.id.startsWith(prefix)||h.cwd!==cwd||!memberHeader(h.id,h,anchor))continue
      const match=/^([1-9]\d*)-(main|side2?)$/.exec(h.id.slice(prefix.length))
      if(!match||Number(match[1])>=generation)continue
      const status=archived.has(h.id)?'archived':ws.sessionIds.includes(h.id)?'available':'detached'
      rows.push({id:h.id,generation:Number(match[1]),status})
    }
    return rows.sort((a,b)=>b.generation-a.generation)
  }
  async function verifyOutput(output,turn,index){
    const reader=await ctx.sessionPersistence.open(output.sessionId,'read')
    try{
      const get=async seq=>(await reader.read(seq,1)).events[0]
      const input=await get(output.inputSeq)
      if(input?.seq!==output.inputSeq||input.type!=='user/message'||input.data.id!==output.inputId||input.data.source?.kind!==PRESET)return false
      const file=index==null?null:output.files[index]
      if(index!=null&&!file)return false
      const seq=file?file.seq:output.changeSeq
      if(!Number.isSafeInteger(seq)||seq<=output.inputSeq)return false
      const e=await get(seq)
      if(e?.seq!==seq||e.data.turn!==turn)return false
      return file?e.type==='deliverables/presented'&&e.data.files?.[file.index]?.path===file.path:e.type==='workspace/changes'
    }finally{await reader.close()}
  }
  async function memberReply(sessionId,seq){
    const reader=await ctx.sessionPersistence.open(sessionId,'read')
    try{
      const {events}=await reader.read(seq,1)
      const event=events[0]
      if(event?.seq!==seq||event.type!=='assistant/message')throw Error('找不到对应的成员回复')
      return textOf(event.data.message)
    }finally{await reader.close()}
  }
  function busy(id){
    const agent=ctx.agents.get(id)
    return active.has(id)||opening.has(id)||!!agent&&(agent.status!=='idle'||hasPending(agent))
  }
  function idleSignal(id){
    const agent=ctx.agents.get(id)
    return agent?.status==='running'&&!hasPending(agent)?agent.whenIdle():null
  }
  return { models, run, busy, idleSignal, privateSession, pastSessions, memberReply, verifyOutput, ownedSessions, setPrivateRelayHandler(fn){privateRelayHandler=fn}, dispose }
}
