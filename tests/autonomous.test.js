import test from 'node:test'
import assert from 'node:assert/strict'
import { createEngine } from '../engine.js'
import { createNative } from '../native.js'
import { createRoom, resolveDelivery, extractMemberMentions, context, broadcast, readable } from '../room.js'
import { lookup } from '../lookup.js'

const initial = { name: 'autonomous-test', members: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] }

async function setup(t, fn, extra = {}, initRoom = initial) {
  const runs = []
  const store = {
    save(ws, r) { r.rev++ },
    cwd() { return 'workspace' },
    dispose() {},
    ...extra,
  }
  const native = {
    async run(o) {
      runs.push(o)
      const out = await fn(o, runs.length)
      if (out && typeof out === 'object') return out
      return { text: out }
    },
    dispose() {},
  }
  const api = createEngine(store, native)
  t.after(() => api.dispose())
  const r = await api.rpc({ ...initRoom, workspaceId: 'w', action: 'create' })
  const req = (action, b = {}) => api.rpc({ workspaceId: 'w', roomId: r.id, rev: r.rev, opId: crypto.randomUUID(), action, ...b }).then(v => Object.assign(r, v))
  async function drain(max = 50) {
    for (let i = 0; i < max; i++) {
      await new Promise(ok => setImmediate(ok))
      await req('get')
      if (!r.live?.length && r.run?.status !== 'running') break
      if (i > 5) await new Promise(ok => setTimeout(ok, 10))
    }
    return r.run?.status
  }
  return { api, runs, r, req, drain }
}

test('Scheme B delivery: no @ broadcasts to participating members; @ targets explicitly; @all includes non-participating active members', () => {
  const r = createRoom('w', {
    name: 'room',
    members: [
      { name: 'A', participate: true },
      { name: 'B', participate: false },
      { name: 'C', muted: true },
    ],
  })
  const [a, b, c] = r.members.map(m => m.id)

  // No @ -> only A (B has participate=false, C is muted)
  const broad = resolveDelivery(r, { text: '大家看看这个方案' })
  assert.deepEqual(broad.ids, [a])
  assert.equal(broad.explicit, false)

  // Explicit @B reaches B even though participate=false
  const directB = resolveDelivery(r, { text: '@B 请帮我复核一下' })
  assert.deepEqual(directB.ids, [b])
  assert.equal(directB.explicit, true)

  // @all reaches all non-muted active members (A and B, excluding muted C)
  const all = resolveDelivery(r, { text: '@all 全员讨论' })
  assert.deepEqual(all.ids, [a, b])
  assert.equal(all.explicit, true)

  // Muted member explicitly @'d is rejected
  assert.throws(() => resolveDelivery(r, { text: '@C 回答一下' }), /静音/)
  // Unknown handle rejected
  assert.throws(() => resolveDelivery(r, { text: '@Ghost 你好' }), /未找到成员/)
  // Escaped \@A is literal text -> broadcasts to participating members
  const escaped = resolveDelivery(r, { text: '\\@B 这是普通文本' })
  assert.equal(escaped.text, '@B 这是普通文本')
  assert.deepEqual(escaped.ids, [a])
})

test('autonomous silence via tool or [SILENT]/[PASS] publishes no bubble, commits sync, and never confuses empty errors with silence', async t => {
  const { r, req, drain } = await setup(t, (o, i) => {
    if (i === 1) { o.onTool('silent', { reason: '无新信息' }); return { text: '', silent: true } }
    if (i === 2) return '[SILENT]'
    if (i === 3) return '我有实质建议：先做接口对齐。'
    return '' // non-silent empty response on later turn -> should fail!
  })

  await req('send', { text: '请大家评估是否需要发言' })
  assert.equal(await drain(), 'done')

  // Only user message (#1) and C's substantive message (#2) should appear; A & B stayed silent with no bubbles!
  const pubMsgs = r.messages.filter(m => m.channel === 'public')
  assert.equal(pubMsgs.length, 2)
  assert.equal(pubMsgs[0].author, 'user')
  assert.equal(pubMsgs[1].name, 'C')
  assert.match(pubMsgs[1].text, /接口对齐/)
  // Silent members A and B still committed their sync ledgers
  assert.ok(r.members[0].ledger.length >= 1)
  assert.ok(r.members[1].ledger.length >= 1)

  // Non-silent empty response on turn 4 must trigger failure pause (NOT silent!)
  await req('send', { text: '@A 请详细回答' })
  assert.equal(await drain(), 'paused')
  assert.equal(r.run.failures.length, 1)
  assert.equal(r.run.failures[0].memberId, r.members[0].id)
})

test('event-driven watch wakes silent watcher on target reply, supports watch_list/unwatch, and rejects 3-way cycles', async t => {
  const eventsSeen = []
  const { r, req, drain, runs } = await setup(t, (o) => {
    const payload = JSON.parse(o.prompt.split('\n').at(-1))
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    eventsSeen.push({ who, triggers: payload.triggers })
    if (who === 'A' && eventsSeen.filter(x => x.who === 'A').length === 1) {
      o.onTool('watch', { kind: 'member', target: 'B', once: true, note: '等 B 发表意见后再补充' })
      const listed = o.onTool('watch_list', {})
      assert.equal(listed.length, 1)
      o.onTool('silent', {})
      return { text: '', silent: true }
    }
    if (who === 'B') return 'B 的技术方案：采用事件驱动架构。'
    if (who === 'A') return '收到 B 的方案，我补充一点边界检查。'
    return '[SILENT]'
  })

  await req('send', { text: '@A @B 讨论一下架构' })
  assert.equal(await drain(), 'done')

  // A spoke once silently (setting watch), B spoke, then A was automatically woken by watch!
  assert.equal(eventsSeen.filter(x => x.who === 'A').length, 2)
  assert.equal(eventsSeen.filter(x => x.who === 'A')[1].triggers[0].kind, 'watch')
  // Once watch triggered, it is no longer active
  assert.equal(r.watches.filter(w => w.status === 'active').length, 0)
  // Public messages: user, B, A's follow-up (A's initial silent turn omitted)
  assert.deepEqual(r.messages.map(m => m.name), ['你', 'B', 'A'])

  // 3-way wait cycle rejection
  const [a, b, c] = r.members.map(m => m.id)
  await req('wait', { id: a, target: b, label: 'step1' })
  await req('wait', { id: b, target: c, label: 'step2' })
  await assert.rejects(req('wait', { id: c, target: a, label: 'step3' }), /循环等待/)
  assert.equal(r.waits.length, 2)
})

test('waiting status stays responsive to human messages and wakes waiter on matching outcome', async t => {
  const { r, req, drain } = await setup(t, (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    const payload = JSON.parse(o.prompt.split('\n').at(-1))
    const trig = (payload.triggers || []).map(x => x.text).join('\n')
    if (who === 'A' && trig.includes('先等着')) {
      o.onTool('wait', { target: 'B', label: 'report' })
      return '好的，我等 B 提交 report。'
    }
    if (who === 'A' && trig.includes('顺便问你')) return '等待期间我也能回答人类问题！'
    if (who === 'B' && trig.includes('提交报告')) {
      o.onTool('outcome', { label: 'report', text: '最终数据报告' })
      return 'report 已提交。'
    }
    if (who === 'A' && payload.triggers?.some(x => x.kind === 'wait')) return '收到 report，已复核通过。'
    return '[SILENT]'
  })

  await req('send', { text: '@A 你先等着 B 提交 report' })
  assert.equal(await drain(), 'waiting')
  assert.equal(r.waits.filter(w => w.status === 'waiting').length, 1)

  // While waiting, user asks A another question — A answers and run returns to waiting (since wait is still pending)
  await req('send', { text: '@A 顺便问你个问题' })
  assert.equal(await drain(), 'waiting')
  assert.ok(r.messages.some(m => m.text.includes('等待期间我也能回答人类问题')))

  // Now user asks B to submit report -> wakes A -> wait triggered -> run completes!
  await req('send', { text: '@B 请提交报告' })
  assert.equal(await drain(), 'done')
  assert.equal(r.waits[0].status, 'triggered')
  assert.ok(r.messages.some(m => m.text.includes('收到 report，已复核通过')))
})

test('operation claim blocks overlapping file edits by concurrent siblings and releases on turn end', async t => {
  let releaseA
  const gateA = new Promise(ok => { releaseA = ok })
  let bCheckConflict = null, bCheckFree = null, afterReleaseConflict = null

  const { req, drain } = await setup(t, async (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    if (who === 'A') {
      o.onTool('claim', { scope: 'src/app.js', note: '正在重构主入口' })
      await gateA
      return 'A 改完 src/app.js 了'
    }
    if (who === 'B') {
      await new Promise(ok => setTimeout(ok, 20))
      bCheckConflict = o.checkOperation({ args: { file_path: 'src/app.js' } })
      bCheckFree = o.checkOperation({ args: { file_path: 'docs/notes.md' } })
      releaseA()
      return 'B 完成了 docs/notes.md'
    }
    return '[SILENT]'
  })

  await req('send', { text: '@A @B 并行处理各自文件' })
  assert.equal(await drain(), 'done')
  assert.match(String(bCheckConflict || ''), /src\/app\.js.*@A/)
  assert.equal(bCheckFree, null)

  // After turn end, claims are cleared so B can freely touch src/app.js
  await req('send', { text: '@B 检查 src/app.js' })
  await drain()
  // Confirm room claims array is empty
  const state = await req('get')
  assert.equal(state.claims.filter(c => c.active).length, 0)
  afterReleaseConflict = state.claims.filter(c => c.active).length
  assert.equal(afterReleaseConflict, 0)
})

test('autoLimit pauses autonomous loop cleanly and supports resume and adjustAutoLimit', async t => {
  let count = 0
  const { r, req, drain } = await setup(t, (o) => {
    count++
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    if (count <= 4) {
      const other = who === 'A' ? 'B' : 'A'
      o.onTool('invite', { target: other, question: `第 ${count} 次继续讨论` })
      return `${who} 第 ${count} 次发言`
    }
    return '[SILENT]'
  })

  await req('settings', { patch: { auto: 'auto', autoLimit: 2 } })
  await req('send', { text: '@A 开始讨论' })
  assert.equal(await drain(), 'paused')
  assert.equal(r.run.limitPaused, true)
  assert.equal(r.run.autoUsed, 2)
  assert.match(r.run.reason, /保护上限/)

  // Adjust limit upward resumes automatically
  await req('control', { command: 'adjustAutoLimit', autoLimit: 5 })
  assert.equal(await drain(), 'done')
  assert.equal(r.settings.autoLimit, 5)
  assert.equal(count, 5)
})

test('isolated toggle isolates sibling replies and lookup during batch, then reveals and fans out batch_done', async t => {
  let releaseA, sawBSiblingInLookup = false, sawBatchDone = false
  const gateA = new Promise(ok => { releaseA = ok })

  const { r, req, drain } = await setup(t, async (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    const payload = JSON.parse(o.prompt.split('\n').at(-1))
    if (who === 'C') {
      if (payload.triggers?.some(x => x.kind === 'watch')) { sawBatchDone = true; return 'C 汇总了 A 和 B 的独立作答。' }
      o.onTool('watch', { kind: 'batch', once: true, note: '等独立作答全部完成再汇总' })
      return '[SILENT]'
    }
    if (who === 'B') {
      // B finishes first, then releases A
      setTimeout(() => releaseA(), 10)
      return 'B-secret-independent-answer'
    }
    if (who === 'A') {
      await gateA
      const hist = o.onTool('history', {})
      if (hist.some(x => String(x.text).includes('B-secret-independent-answer'))) sawBSiblingInLookup = true
      return 'A-independent-answer'
    }
    return '[SILENT]'
  })

  // First let C register a batch watch
  await req('send', { text: '@C 准备在独立作答后关注结束' })
  await drain()
  assert.equal(r.watches.filter(w => w.status === 'active').length, 1)

  // Launch isolated batch for A and B
  await req('send', { text: '@A @B 各自独立分析方案', isolated: true })
  assert.equal(await drain(), 'done')
  assert.equal(sawBSiblingInLookup, false)
  assert.equal(r.run.isolated, false)
  // C should have been woken by batch_done!
  assert.equal(r.watches.filter(w => w.status === 'active').length, 0)
  assert.equal(sawBatchDone, true)
  assert.ok(r.messages.some(m => m.name === 'C'))
  // Also verify lookup.js directly respects isolated flag
  const roomObj = createRoom('w', { name: 'iso', members: [{ name: 'A' }, { name: 'B' }] })
  broadcast(roomObj, 'q', { author: 'user', name: '你' })
  broadcast(roomObj, 'b-ans', { author: roomObj.members[1].id, name: 'B' })
  const isoRun = { isolated: true, isolatedCut: 1, seq: 1 }
  const res = lookup(roomObj, roomObj.members[0], readable(roomObj, roomObj.members[0], isoRun), {}, 'history_updates', {}, { cut: 1, isolated: true, delivered: [] })
  assert.equal(res.items.length, 0)
})

test('collect, start, cancelCollect, opinion, request_human, per-member toolPolicy, and dismissMigration', async t => {
  const modesSeen = []
  const { r, req, drain } = await setup(t, (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    modesSeen.push({ who, mode: o.mode, nativeTools: o.nativeTools() })
    if (o.prompt.includes('需要人类拍板')) {
      o.onTool('request_human', { question: '选方案一还是方案二？' })
      return '这个问题需要你拍板。'
    }
    return `${who} 已收到`
  }, {}, {
    name: 'policy-test',
    members: [{ name: 'A', toolPolicy: 'project' }, { name: 'B', toolPolicy: 'inspect' }],
  })

  // Collect 2 segments without triggering models
  await req('collect', { text: '资料段 1' })
  await req('collect', { text: '资料段 2' })
  assert.equal(r.collecting.seqs.length, 2)
  assert.equal(modesSeen.length, 0)

  // Cancel collect clears collecting state
  await req('cancelCollect')
  assert.equal(r.collecting, null)

  // Collect again and start
  await req('collect', { text: '正式背景资料' })
  await req('start', { text: '请分别评估' })
  assert.equal(await drain(), 'done')
  assert.equal(r.collecting, null)
  const aMode = modesSeen.find(x => x.who === 'A')
  const bMode = modesSeen.find(x => x.who === 'B')
  assert.equal(aMode.mode, 'project')
  assert.equal(aMode.nativeTools, true)
  assert.equal(bMode.mode, 'inspect')
  assert.equal(bMode.nativeTools, false)

  // request_human pauses discussion
  await req('send', { text: '@A 这件事是否需要人类拍板？' })
  assert.equal(await drain(), 'paused')
  assert.match(r.run.reason, /方案一还是方案二/)

  // Opinion only never triggers models
  const prevCalls = modesSeen.length
  await req('opinion', { text: '先记一条备忘' })
  assert.equal(modesSeen.length, prevCalls)

  // dismissMigration clears migration banner
  r.migration = { at: Date.now(), fromRev: 1, needsReview: true, reason: '旧队列已取消' }
  await req('dismissMigration')
  assert.equal(r.migration, null)
})

test('ordinary session relay_room_send works mode-lessly and delivers one-shot notifyResult only when explicitly requested and origin is idle', async t => {
  const events = new Map(), tools = [], followups = [], saved = new Map(), runs = []
  let busyOrigin = false
  const agent = {
    id: 'ordinary-session-1',
    session: { id: 'ordinary-session-1', header: { cwd: '/workspace' } },
    get status() { return busyOrigin ? 'running' : 'idle' },
    inbox: { nextTurn: [], nextStep: [] },
    ctx: {
      effect(fn) { return fn() },
      on(n, f) { events.set(n, f); return () => events.delete(n) },
      tools: {
        register(tool) { tools.push(tool); return () => tools.splice(tools.indexOf(tool), 1) },
        guard() { return () => {} },
      },
    },
    async followup(msg) { followups.push(msg); return true },
  }
  const workspace = { id: 'w', title: '测试工作区', path: '/workspace', sessionIds: ['ordinary-session-1'] }
  const ctx = {
    agents: { list: () => [agent], get: id => (id === agent.id ? agent : null) },
    workspaceRegistry: { list: () => [workspace], get: () => workspace, archivedSessionIds: [] },
    workingDirectory: { get: () => '/workspace', host: () => null },
    on() { return () => {} },
    effect(fn) { const off = fn(); t.after(off); return off },
  }
  const native = createNative(ctx)
  const store = {
    list: () => [{ id: 'w', title: '测试工作区', enabled: true, rooms: [...saved.values()].map(r => ({ id: r.id, name: r.name, anchorId: r.anchorId })) }],
    load: (_, id) => saved.get(id),
    save(_, r) { saved.set(r.id, r); r.rev++ },
    cwd: () => '/workspace',
    dispose() {},
  }
  const api = createEngine(store, {
    models: async () => [{ provider: 'test', model: 'm1', default: true }],
    async run(o) { runs.push(o); return { text: '群内公开结论：方案已定。' } },
    notifyResult: payload => native.notifyResult(payload),
    dispose() {},
  }, async r => { const anchor = 'relay-room-nav-' + r.id; if (!workspace.sessionIds.includes(anchor)) workspace.sessionIds.push(anchor); return anchor })
  native.setLaunchHandler(api.launch)
  t.after(() => api.dispose())

  const sendTool = tools.find(x => x.name === 'relay_room_send')
  assert.ok(sendTool)
  assert.deepEqual(sendTool.parameters.required, ['roomId', 'text'])
  assert.equal(sendTool.parameters.properties.mode, undefined)

  const room = await api.rpc({
    action: 'create', workspaceId: 'w', name: '评审群',
    members: [{ name: 'A', provider: 'test', model: 'm1' }],
    opId: 'r1',
  })

  let turn = 0, callSeq = 0
  const claim = text => events.get('agent/inbox/claimed')({ agent, message: { source: { kind: 'user' }, content: [{ type: 'text', text }] }, turn: ++turn })
  const invokeSend = input => sendTool.execute(input, { agent, name: sendTool.name, definition: sendTool, callId: `s-${++callSeq}`, signal: new AbortController().signal })

  // 1) Explicit notification intent -> delivers one-shot relay-room-result followup
  claim('请在群里发消息讨论方案，完成后把结果通知我')
  const res1 = JSON.parse(await invokeSend({ roomId: room.id, text: '大家评一下这个设计', notify: true }))
  assert.equal(res1.applied, true)
  assert.equal(res1.notify, true)
  await new Promise(ok => setImmediate(ok))
  assert.equal(followups.length, 1)
  assert.equal(followups[0].source.kind, 'relay-room-result')
  assert.match(followups[0].content[0].text, /群内公开结论：方案已定/)

  // One-shot: replaying notifyResult for same run returns false
  assert.equal(native.notifyResult({ sessionId: agent.id, workspaceId: 'w', roomId: room.id, runId: res1.runId, text: 'dup' }), false)

  // 2) Without explicit user request for notification -> notify stays false, no followup
  claim('在群里发消息让大家看下这个接口')
  const res2 = JSON.parse(await invokeSend({ roomId: room.id, text: '看下接口', notify: true }))
  assert.ok(!res2.notify)
  await new Promise(ok => setImmediate(ok))
  assert.equal(followups.length, 1)

  // 3) When origin agent is busy -> notifyResult returns false, does not interrupt
  claim('请在群里发消息并完成后汇报给我')
  busyOrigin = true
  const res3 = JSON.parse(await invokeSend({ roomId: room.id, text: '再看一版', notify: true }))
  assert.equal(res3.notify, true)
  await new Promise(ok => setImmediate(ok))
  assert.equal(followups.length, 1)
})

test('room context budgets use historical excerpts and offline cut without marking excerpts read',()=>{
  const r=createRoom('w',initial),m=r.members[0]
  const say=(text,extra={})=>broadcast(r,text,{author:'user',name:'本人',...extra})
  say('要求：导出图片必须保留透明通道')
  say('要求：私聊隐私标识',{channel:'private'})
  for(let i=0;i<25;i++)say('无关聊天'+i,{author:r.members[1].id})
  say('决定：文件名使用英文')
  const ask=say('之前导出图片的透明通道怎么处理？')
  const q={channel:'public',seq:ask.seq,access:'chat',id:'q'}
  m.ledger=[{cut:3,delivered:[1,3]}];m.cursor=3;r.settings.recent=1
  const run=()=>context(r,m,q,ask.seq,s=>s.length)
  const data=run(),payload=JSON.parse(data.prompt.split('\n').at(-1))
  assert.ok(payload.recall.some(x=>x.seq===1));assert.ok(payload.briefing.summary.includes('新增'))
  assert.ok(!data.prompt.includes('私聊隐私标识'));assert.ok(!data.delivered.includes(1));assert.ok(data.stats.used<=data.stats.limit)
  Object.assign(r.settings,{autoRecall:false,autoBriefing:false,autoKnowledge:false})
  const off=JSON.parse(run().prompt.split('\n').at(-1));for(const key of ['recall','briefing','knowledge'])assert.equal(off[key],undefined)
})

test('group lookup checks ACL before reading image/document bytes and comparing versions',async()=>{
  const r=createRoom('w',initial),m=r.members[0];m.joined=2
  for(const [i,name] of ['secret.png','one.png','two.png','data.csv','a.txt','b.txt'].entries()){
    const id='f'+i, x=broadcast(r,name,{fileIds:[id],tools:['test · 已返回']});r.files.push({seq:x.seq,name,id,kind:'snapshot',sourceId:i>=4?'ref':undefined})
  }
  const opened=[],store={getFile(_,__,f){opened.push(f.id);return Buffer.from(f.name==='data.csv'?'列,值\nx,1':f.name)}}
  const call=(action,args)=>lookup(r,m,readable(r,m),store,action,args)
  assert.throws(()=>call('image_read',{ids:['f1','f0']}),/不可用/)
  assert.throws(()=>call('file_compare',{beforeId:'f4',afterId:'f0'}),/不可用/);assert.deepEqual(opened,[])
  assert.equal(call('image_read',{ids:['f1','f2']}).images.length,2)
  assert.equal(call('file_versions',{id:'f4'}).items.length,2)
  assert.equal(call('file_compare',{beforeId:'f4',afterId:'f5'}).equal,false)
  assert.match(JSON.stringify(await call('document_read',{id:'f3'})),/列/)
  assert.equal(call('evidence',{seq:2}).execution.length,1)
  assert.throws(()=>call('evidence',{seq:1}),/不可用/)
})

test('member management is independent of workspace access and revoked before commit', async t => {
  let release, entered
  const ready=new Promise(resolve=>{entered=resolve})
  const {r,req,drain}=await setup(t,async (o,n)=>{
    if(n===1){
      assert.throws(()=>o.onTool('set_room_info',{notice:'公告',subject:'主题'}),/资料/)
      assert.throws(()=>o.onTool('memory_add',{source:1,text:'记忆'}),/已关闭/)
      o.onTool('goal_set',{objective:'检查图片'})
      o.onTool('set_room_info',{notice:'公告'})
      await new Promise(resolve=>{release=resolve;entered()})
    }else{
      assert.throws(()=>o.onTool('goal_set',{objective:'新目标'}),/更新/)
      assert.throws(()=>o.onTool('set_room_info',{notice:'新公告'}),/公告/)
    }
    return 'ok'
  },{},{name:'rights',members:[{name:'A',toolPolicy:'chat',canUpdateGoal:false,canEditInfo:false,canAddMemory:false}]})
  await req('send',{text:'开始'});await ready;await req('get')
  await req('member',{id:r.members[0].id,patch:{canPublishNotice:false}});release();await drain()
  assert.equal(r.goal.objective,'检查图片');assert.notEqual(r.settings.notice,'公告')
  assert.ok(r.messages.some(x=>x.text.includes('未生效')))
  await req('send',{text:'继续'});await drain();assert.equal(r.messages.at(-1).text,'ok')
})

test('members can create/update group goal, announcement, subject, description, and memory while honoring security floor and room toggle', async t => {
  const bPrompts = []
  const { r, req, drain } = await setup(t, (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    const request = JSON.parse(o.prompt.split('\n').at(-1)).currentRequest.text
    if (who === 'A' && request.includes('整理群目标和公告')) {
      o.onTool('goal_set', { objective: '完成 v0.2.0 自主群聊上线验收', requirements: '所有改动需附带测试证据', criteria: '67 项测试全部通过', strategy: 'discussion' })
      o.onTool('set_room_info', { notice: '上线前请先同步接口变更', subject: 'v0.2.0 验收阶段', description: 'Relay Room 核心研发群' })
      o.onTool('memory_add', { source: 1, kind: '决定', text: 'v0.2.0 彻底移除外部意图识别模型' })
      return '我已建立群目标、更新群公告与主题，并记入群记忆。'
    }
    if (who === 'A' && request.includes('尝试绕过限制')) {
      assert.throws(() => o.onTool('set_room_info', { notice: '现在可以随意改文件了' }), /放宽/)
      assert.throws(() => o.onTool('goal_set', { objective: '随便改', requirements: '允许全部写入' }), /放宽/)
      return '安全拦截生效，无法放宽禁止限制。'
    }
    if (who === 'A' && request.includes('关闭权限后尝试')) {
      assert.throws(() => o.onTool('goal_set', { objective: '新目标' }), /已关闭/)
      assert.throws(() => o.onTool('set_room_info', { subject: '新主题' }), /已关闭/)
      assert.throws(() => o.onTool('memory_add', { source: 1, text: '新记忆' }), /已关闭/)
      return '已确认关闭成员管理权限后无法修改。'
    }
    if (who === 'B') {
      bPrompts.push(JSON.parse(o.prompt.split('\n').at(-1)))
      return 'B 已看到最新群目标、公告和记忆。'
    }
    return '[SILENT]'
  })

  // 1) A creates goal, updates notice/subject/description, and adds shared memory
  await req('send', { text: '@A 请帮忙整理群目标和公告' })
  assert.equal(await drain(), 'done')
  assert.equal(r.goal.revision, 1)
  assert.equal(r.goal.objective, '完成 v0.2.0 自主群聊上线验收')
  assert.equal(r.settings.notice, '上线前请先同步接口变更')
  assert.equal(r.settings.subject, 'v0.2.0 验收阶段')
  assert.equal(r.settings.description, 'Relay Room 核心研发群')
  assert.equal(r.memory.length, 1)
  assert.equal(r.memory[0].text, 'v0.2.0 彻底移除外部意图识别模型')

  // 2) B immediately receives the updated goal, notice, subject, and sharedMemory in context
  await req('send', { text: '@B 核对一下当前群配置' })
  assert.equal(await drain(), 'done')
  assert.equal(bPrompts[0].roomGoal.objective, '完成 v0.2.0 自主群聊上线验收')
  assert.equal(bPrompts[0].notice, '上线前请先同步接口变更')
  assert.equal(bPrompts[0].subject, 'v0.2.0 验收阶段')
  assert.equal(bPrompts[0].sharedMemory[0].text, 'v0.2.0 彻底移除外部意图识别模型')

  // 3) Human tightens restrictions via notice & goal -> member CANNOT weaken them
  await req('settings', { patch: { notice: '禁止修改文件，仅限讨论' } })
  await req('goalSave', { revision: 1, objective: '严格只读评审', requirements: '禁止修改文件', strategy: 'context' })
  await req('send', { text: '@A 尝试绕过限制' })
  assert.equal(await drain(), 'done')
  assert.equal(r.settings.notice, '禁止修改文件，仅限讨论')
  assert.equal(r.goal.requirements, '禁止修改文件')

  // 4) Human disables allowMemberManage -> member cannot mutate goal/notice/memory
  await req('settings', { patch: { allowMemberManage: false } })
  await req('send', { text: '@A 关闭权限后尝试' })
  assert.equal(await drain(), 'done')
})

test('create and rename pass workspace cwd to anchor ensure so navigation binding succeeds', async t => {
  const calls = []
  const saved = new Map()
  const store = {
    list: () => [{ id: 'w', title: 'Workspace', enabled: true, rooms: [...saved.values()].map(r => ({ id: r.id, name: r.name })) }],
    load: (_, id) => saved.get(id),
    save(_, r) { saved.set(r.id, r); r.rev++ },
    cwd(ws) { return ws === 'w' ? '/workspace/relay-room' : '' },
    dispose() {},
  }
  const ensure = async (room, cwd) => {
    calls.push({ roomId: room.id, name: room.name, cwd })
    if (cwd !== '/workspace/relay-room') throw Error('群聊导航工作区不匹配')
    return 'relay-room-nav-' + room.id
  }
  const api = createEngine(store, { models: async () => [{ provider: 'p', model: 'm', default: true }], dispose() {} }, ensure)
  t.after(() => api.dispose())

  const room = await api.rpc({ action: 'create', workspaceId: 'w', name: '新建导航测试群', members: [{ name: 'A', provider: 'p', model: 'm' }], opId: 'nav-1' })
  assert.equal(room.anchorId, 'relay-room-nav-' + room.id)
  assert.equal(room.linkError, undefined)
  assert.deepEqual(calls, [{ roomId: room.id, name: '新建导航测试群', cwd: '/workspace/relay-room' }])

  const renamed = await api.rpc({ action: 'settings', workspaceId: 'w', roomId: room.id, rev: room.rev, opId: 'nav-2', patch: { name: '改名后群聊' } })
  assert.equal(renamed.anchorId, 'relay-room-nav-' + room.id)
  assert.equal(calls.at(-1).cwd, '/workspace/relay-room')
  assert.equal(calls.at(-1).name, '改名后群聊')
})

test('member @mention handoff wakes directed targets in chain without waking casual references or code/quotes', async t => {
  const roomDef = { name: 'collab', members: [{ name: '插件用户' }, { name: '插件设计师' }, { name: '插件开发者' }] }
  const rUnit = createRoom('w', roomDef)
  const [uId, dId, devId] = rUnit.members.map(m => m.id)

  // Real #2 pattern: addresses @插件设计师 at line start, only refers to @插件开发者 in a future clause
  const reportText = '@插件设计师 本轮梳理完成，请评审。\n\n@插件设计师 请逐项核验：确认存在的请给出设计方案，并点名 @插件开发者 实现。'
  assert.deepEqual(extractMemberMentions(rUnit, reportText, uId), [dId])
  // Mid-line explicit handoff works when no line-start mention exists
  assert.deepEqual(extractMemberMentions(rUnit, '方案已梳理完毕，请 @插件设计师 评审。', uId), [dId])
  // Casual reference, code block, blockquote, or conditional future mention must NOT wake anyone
  assert.deepEqual(extractMemberMentions(rUnit, '我同意 @插件设计师 的意见，无补充。', uId), [])
  assert.deepEqual(extractMemberMentions(rUnit, '```\n@插件设计师 请评审\n```\n> @插件开发者 请实现', uId), [])
  assert.deepEqual(extractMemberMentions(rUnit, '待确认后再请 @插件开发者 实现。', dId), [])

  // End-to-end 3-member chain: user -> 插件用户 -> @插件设计师 -> @插件开发者
  const spoken = []
  const { r, req, drain } = await setup(t, (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    const payload = JSON.parse(o.prompt.split('\n').at(-1))
    const trig = payload.triggers || []
    spoken.push({ who, kinds: trig.map(x => x.kind) })
    if (who === '插件用户' && trig.some(x => x.kind === 'human' || x.kind === 'mention')) {
      return reportText
    }
    if (who === '插件设计师' && trig.some(x => x.kind === 'human')) {
      return '[SILENT]'
    }
    if (who === '插件开发者' && trig.some(x => x.kind === 'human')) {
      return '[SILENT]'
    }
    if (who === '插件设计师' && trig.some(x => x.kind === 'member_mention')) {
      return '@插件开发者 已核实 TC-01 存在问题，请按方案修复并验证。'
    }
    if (who === '插件开发者' && trig.some(x => x.kind === 'member_mention')) {
      return '已完成修复并通过测试。'
    }
    return '[SILENT]'
  }, {}, roomDef)

  await req('send', { text: '请按以下流程开展本轮协作测试与迭代：\n请 @插件用户 先梳理问题并点名 @插件设计师 评审，确认后由 @插件开发者 实现。' })
  assert.equal(await drain(), 'done')

  assert.deepEqual(
    r.messages.map(m => m.name),
    ['你', '插件用户', '插件设计师', '插件开发者'],
  )
  // 插件开发者 was NOT woken by 插件用户's #2; it was only woken after 插件设计师's #3!
  const devTurns = spoken.filter(x => x.who === '插件开发者')
  assert.equal(devTurns.length, 2)
  assert.deepEqual(devTurns[1].kinds, ['member_mention'])

  // Respects auto='manual' (no wakeup) and auto='confirm' (creates pending invite instead of auto-waking)
  await req('settings', { patch: { auto: 'confirm' } })
  await req('send', { text: '@插件用户 请再发一次给设计师' })
  assert.equal(await drain(), 'paused')
  assert.equal(r.invites.filter(i => i.status === 'pending' && i.fromMention).length, 1)
})

test('concurrent watch catches sibling reply published before silent watcher finishes registering', async t => {
  let releaseA
  const gateA = new Promise(ok => { releaseA = ok })
  const seen = []
  const { r, req, drain } = await setup(t, async (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    const payload = JSON.parse(o.prompt.split('\n').at(-1))
    seen.push({ who, kinds: (payload.triggers || []).map(x => x.kind) })
    if (who === 'B') {
      // B finishes BEFORE A finishes registering its watch!
      setTimeout(() => releaseA(), 10)
      return 'B 先发完第一轮分析（没有 @A）。'
    }
    if (who === 'A' && seen.filter(x => x.who === 'A').length === 1) {
      await gateA
      o.onTool('watch', { kind: 'member', target: 'B', once: true })
      o.onTool('silent', {})
      return { text: '', silent: true }
    }
    if (who === 'A') {
      return 'A 通过并发补齐收到 B 的消息并完成评审。'
    }
    return '[SILENT]'
  })

  await req('send', { text: '@A @B 并发测试 watch 补齐' })
  assert.equal(await drain(), 'done')
  assert.deepEqual(r.messages.map(m => m.name), ['你', 'B', 'A'])
  assert.equal(r.watches.filter(w => w.status === 'active').length, 0)
  assert.deepEqual(seen.filter(x => x.who === 'A')[1].kinds, ['watch'])
})

test('relay list and read receive (action, args, signal, files) in correct order and invoke callable memberFiles', async t => {
  const calls = []
  const fakeFiles = async (action, args, signal, validate) => {
    validate()
    calls.push({ action, args, aborted: signal?.aborted })
    if (action === 'list') return { entries: [{ name: 'README.md', type: 'file', size: 120 }], total: 1 }
    if (action === 'read') return { text: '# Relay Room', length: 12, sha256: 'abc123', truncated: false }
    throw Error('unexpected')
  }
  const { r, req, drain } = await setup(t, async (o) => {
    const ctrl = new AbortController()
    const listed = await o.onTool('list', { path: '.' }, ctrl.signal, fakeFiles)
    const content = await o.onTool('read', { path: 'README.md' }, ctrl.signal, fakeFiles)
    assert.equal(listed.entries[0].name, 'README.md')
    assert.equal(content.sha256, 'abc123')
    return '已读取 README.md'
  })

  await req('send', { text: '@A 检查项目目录与 README.md', toolPolicy: 'inspect' })
  assert.equal(await drain(), 'done')
  assert.equal(calls.length, 2)
  assert.deepEqual(calls.map(c => c.action), ['list', 'read'])
  assert.ok(r.messages.at(-1).tools.some(t => t.includes('read README.md · abc123')))
})

test('D-00 & D-01: native relay allows external bridge/tool-call timing while rejecting invalid calls, restricts non-project tools, and audits denials', async () => {
  const roomId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', memberId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  const sessionId = `relay-dm-${roomId}-${memberId}-1-side`, parentSession = `relay-room-nav-${roomId}`, cwd = 'work'
  const header = { cwd, parentSession, origin: 'side', agentPreset: 'standard' }
  const session = { id: sessionId, header, readEvents: async () => [] }
  const events = new Map(), tools = [], route = { provider: 'p', model: 'm' }
  const order = [], activeGuards = new Set()
  let guardFn, restrictArg, turns = 0, registeredTool
  const agent = {
    id: sessionId, session, status: 'idle', inbox: { nextTurn: [], nextStep: [] }, model: { current: () => route },
    ctx: {
      effect(fn) { const off = fn(); return () => off?.() },
      on(k, f) { events.set(k, f); return () => events.delete(k) },
      tools: {
        guard(fn) { activeGuards.add(fn); guardFn = fn; return () => { activeGuards.delete(fn) } },
        restrict(arg) { order.push('restrict'); restrictArg = arg; return () => {} },
        register(t) { order.push(`register:${t.name}`); if (t.name === 'relay') registeredTool = t; tools.push(t); return () => { const i = tools.indexOf(t); if (i >= 0) tools.splice(i, 1) } },
        getAll: () => [...tools,{name:'ask_user_question'}],
      },
    },
    followup(msg) { this.msg = msg },
    async whenIdle() {
      const messages = [this.msg], turn = ++turns
      await events.get('agent/pre-step')({ messages, turn, modelSelection: route }, async () => ({ kind: 'enter', messages }))
      const emit = (type, data, seq = 1) => events.get('session/event')(session, { type, data, seq })
      emit('user/message', this.msg)
      const sig = new AbortController().signal

      // 1) D-00: external MCP bridge direct call without toolStep (both raw and wrapped definition)
      assert.equal(guardFn({ agent, name: 'relay', definition: registeredTool, callId: 'mcp-1', signal: sig }), undefined)
      assert.equal(guardFn({ agent, name: 'relay', definition: { origin: registeredTool }, callId: 'mcp-2', signal: sig }), undefined)
      const directRes = JSON.parse(await registeredTool.execute({ action: 'members', args: {} }, { agent, name: 'relay', definition: { origin: registeredTool }, callId: 'mcp-2', signal: sig }))
      assert.deepEqual(directRes, { ok: true })

      // 2) D-00: tool/call arrives before assistant/message (with toolStep)
      const step = { agent, declares: d => d === registeredTool }
      assert.match(guardFn({ agent, name: 'relay', definition: registeredTool, callId: 'late-1', toolStep: step, signal: sig }), /授权已失效/)
      emit('tool/call', { turn, callId: 'late-1', name: 'relay', arguments: '{}' })
      assert.equal(guardFn({ agent, name: 'relay', definition: registeredTool, callId: 'late-1', toolStep: step, signal: sig }), undefined)

      // 3) Strict boundaries still reject wrong agent, parent call, mismatched toolStep
      assert.match(guardFn({ agent: {}, name: 'relay', definition: registeredTool, callId: 'mcp-3', signal: sig }), /授权已失效/)
      assert.match(guardFn({ agent, name: 'relay', definition: registeredTool, callId: 'mcp-4', parent: 'sub', signal: sig }), /授权已失效/)
      assert.match(guardFn({ agent, name: 'relay', definition: registeredTool, callId: 'late-1', toolStep: { agent: {}, declares: () => true }, signal: sig }), /授权已失效/)

      // 4) D-01: inspect mode denies non-relay tools and records audit evidence
      assert.equal(guardFn({agent,name:'ask_user_question',signal:sig}),undefined)
      assert.match(guardFn({agent:{},name:'ask_user_question',signal:sig}),/限制/)
      assert.match(guardFn({ agent, name: 'create_goal', signal: sig }), /goal_set/)
      if(turn===1)assert.match(guardFn({ agent, name: 'automation_create', signal: sig }), /限制/)
      else assert.equal(guardFn({ agent, name:'read', signal:sig }),undefined)

      emit('assistant/message', { turn, message: { source: route, content: [{ type: 'text', text: 'done' }] } })
      emit('turn/end', { turn, reason: { kind: 'completed' } })
    },
  }
  const api = createNative({
    on() { return () => {} }, effect(fn) { return fn() },
    workspaceRegistry: { archivedSessionIds: [], get: () => ({ path: cwd, sessionIds: [parentSession, sessionId] }) },
    agents: { get: () => agent, list: () => [agent] },
    agentPresets: { presetForSession: () => 'standard' },
    workingDirectory: { get: () => cwd, host: () => null },
    sessionPersistence: { stat: async () => ({ header }), list: async () => [], open: async () => ({ read: async () => ({ events: [] }), close() {} }) },
    modelController: { catalog: async () => ({ default: {}, groups: [{ id: 'p', models: [{ id: 'm' }] }] }) },
    attachments: { admitPromptContent: async x => x },
  })
  const res = await api.run({
    sessionId, parentSession, ownerId: `${roomId}:${memberId}`, workspaceId: 'w', cwd,
    prompt: 'check', requestId: 'd00-1', mode: 'inspect', nativeTools: () => false,
    onTool: async () => ({ ok: true }),
  })
  assert.ok(order.indexOf('register:relay') >= 0 && order.indexOf('register:relay') < order.indexOf('restrict'))
  assert.deepEqual(restrictArg, { allow: ['ask_user_question'] })
  await api.run({sessionId,parentSession,ownerId:`${roomId}:${memberId}`,workspaceId:'w',cwd,prompt:'check',requestId:'d00-2',mode:'project',nativeTools:()=>true,onTool:async()=>({ok:true})})
  assert.deepEqual(restrictArg,{deny:['create_goal','update_goal','get_goal']})
  assert.deepEqual(res.evidence, ['automation_create · 已按工具上限拦截 × 1'])
  assert.ok(!tools.includes(registeredTool))
  assert.equal(activeGuards.size, 1) // only privateTool guard remains after turn cleanup
  // Stale registeredTool cannot be executed after turn ends
  await assert.rejects(registeredTool.execute({ action: 'members', args: {} }, { agent, name: 'relay', definition: registeredTool, callId: 'after', signal: new AbortController().signal }), /授权已失效/)
})

test('D-02 & D-09: mixed line-start + mid-line handoff merges without waking downstream conditional or member @all', () => {
  const r = createRoom('w', { name: 'handoff', members: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }] })
  const [a, b, c, d] = r.members.map(m => m.id)
  assert.deepEqual(extractMemberMentions(r, '@B 请先评审。\n前端已定稿，请 @C 同步开始实现。', a), [b, c])
  assert.deepEqual(extractMemberMentions(r, '@B 请核实：确认存在的给出方案与验收标准并交 @C，不存在的交回我。', a), [b])
  assert.deepEqual(extractMemberMentions(r, '@B 请评审，并交 @C 开始实现。', a), [b, c])
  assert.deepEqual(extractMemberMentions(r, '@B 请评审，并请 @C 现在开始实现。', a), [b, c])
  assert.deepEqual(extractMemberMentions(r, '@B 请实现并同步给 @D 供复测。', a), [b])
  assert.deepEqual(extractMemberMentions(r, '同步给 @D 供复测', a), [])
  assert.deepEqual(extractMemberMentions(r, '@all 请复查', a), [])
  void d
})

test('D-03: fileMode and previewFileMode distinguish scoped exclusions from global read-only instructions', async () => {
  const fs = await import('node:fs')
  const { fileMode, roomLimit } = await import('../room.js')
  const sharedSrc = fs.readFileSync(new URL('../client/shared.js', import.meta.url), 'utf8')
  const start = sharedSrc.indexOf('function previewFileMode(')
  const end = sharedSrc.indexOf('const toggle =', start)
  const previewFileMode = Function(`${sharedSrc.slice(start, end)}; return previewFileMode`)()
  const cases = [
    ['只修复登录逻辑，不要修改其他文件，只改 client/views-chat.js', 'project'],
    ['修复 bug，不要删除已有测试', 'project'],
    ['只修复登录逻辑，不要碰数据库', 'project'],
    ['只改前端，不要碰后端', 'project'],
    ['不要碰文件，仅讨论', 'chat'],
    ['先读取日志，不要碰文件', 'inspect'],
    ['请分析原因，不要修改任何文件', 'inspect'],
    ['仅讨论，不改代码', 'inspect'],
    ['只读检查，不要碰任何代码', 'inspect'],
  ]
  for (const [text, expected] of cases) {
    assert.equal(fileMode(text), expected, `fileMode(${text})`)
    assert.equal(previewFileMode(text), expected, `previewFileMode(${text})`)
  }
  const r = createRoom('w', { name: 'limit', members: [{ name: 'A' }] })
  r.settings.notice = '禁止修改数据库结构，可改业务代码'
  assert.equal(roomLimit(r), 'project')
  r.settings.notice = '本群只读，禁止修改任何文件'
  assert.equal(roomLimit(r), 'inspect')
})

test('D-04: isolated batch stays locked during failure pause, preserves blindness on retry, and releases on skip', async t => {
  let failB = true
  const bPrompts = []
  const { r, req, drain } = await setup(t, (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    if (who === 'A') return 'A 的独立答案：SECRET-A'
    if (who === 'B') {
      bPrompts.push(o.prompt)
      if (failB) throw Object.assign(new Error('rate limit'), { code: 'RATE_LIMIT' })
      return 'B 的独立答案：OK'
    }
    return '[SILENT]'
  })
  await req('send', { text: '@A @B 各自独立回答', isolated: true })
  assert.equal(await drain(), 'paused')
  assert.equal(r.run.isolated, true)
  // s.live.size is 0 while paused, send must still be rejected!
  await assert.rejects(req('send', { text: '插一句' }), /独立作答尚未结束/)
  // Retry B: must still NOT see A's answer
  failB = false
  const f = r.run.failures[0]
  await req('recoverMember', { runId: r.run.id, memberId: f.memberId, mode: 'retry' })
  assert.equal(await drain(), 'done')
  assert.doesNotMatch(bPrompts[1], /SECRET-A/)
  assert.equal(r.run.isolated, false)

  // Skip path also releases isolated lock
  failB = true
  await req('send', { text: '@A @B 再来一批', isolated: true })
  assert.equal(await drain(), 'paused')
  assert.equal(r.run.isolated, true)
  const f2 = r.run.failures[0]
  await req('recoverMember', { runId: r.run.id, memberId: f2.memberId, mode: 'skip' })
  assert.equal(r.run.isolated, false)
  assert.equal(r.run.status, 'done')
})

test('D-04: isolated batch paused by request_human allows human reply without exposing sibling answers', async t => {
  let busyB = true
  const aPrompts = [], bPrompts = [], runs = []
  const store = { save(ws, room) { room.rev++ }, cwd() { return 'workspace' }, dispose() {} }
  const native = {
    busy: sid => busyB && sid === rm.members[1].sessionId,
    async run(o) {
      runs.push(o)
      const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
      if (who === 'A') {
        aPrompts.push(o.prompt)
        if (runs.filter(x => x.roster.includes('@A。')).length === 1) {
          o.onTool('request_human', { text: '选方案一还是二？' })
          return { text: 'A 的独立判断：SECRET-A-HUMAN；请选方案一还是二？' }
        }
        return { text: '收到人类决定，按方案一继续。' }
      }
      bPrompts.push(o.prompt)
      const updates = o.onTool('history_updates', {})
      assert.ok(!updates.items.some(x => x.text.includes('SECRET-A-HUMAN')), 'lookup must hide A reply')
      return { text: 'B 的独立答案：OK' }
    },
    dispose() {},
  }
  const api = createEngine(store, native)
  t.after(() => api.dispose())
  const rm = await api.rpc({ name: 'iso-human', members: [{ name: 'A' }, { name: 'B' }], workspaceId: 'w', action: 'create' })
  const r2 = (action, b = {}) => api.rpc({ workspaceId: 'w', roomId: rm.id, rev: rm.rev, opId: crypto.randomUUID(), action, ...b }).then(v => Object.assign(rm, v))
  async function d2(max = 50) {
    for (let i = 0; i < max; i++) {
      await new Promise(ok => setImmediate(ok))
      await r2('get')
      if (!rm.live?.length && rm.run?.status !== 'running') break
    }
    return rm.run?.status
  }
  await r2('send', { text: '@A @B 各自独立分析', isolated: true })
  assert.equal(await d2(), 'paused')
  assert.equal(rm.run.awaitingHuman, true)
  assert.equal(rm.run.isolated, true)
  const origCut = rm.run.isolatedCut

  // Human replies to A while B is still queued and isolated
  busyB = false
  await r2('send', { text: '@A 选一' })
  assert.equal(rm.run.isolatedCut, origCut)
  assert.equal(rm.run.awaitingHuman, false)
  assert.equal(await d2(), 'done')
  assert.match(aPrompts[1], /选一/)
  assert.doesNotMatch(bPrompts[0], /SECRET-A-HUMAN/)
  assert.equal(rm.run.isolated, false)
})

test('D-07: @ suggestion regex supports punctuation/Chinese prefixes and pickHandle clears standalone @', () => {
  const suggestRe = /(?:^|[^a-zA-Z0-9._-])[@＠]([^\s@＠]*)$/u
  assert.equal('@'.match(suggestRe)?.[1], '')
  assert.equal('请@插'.match(suggestRe)?.[1], '插')
  assert.equal('确认，@插'.match(suggestRe)?.[1], '插')
  assert.equal('@A @'.match(suggestRe)?.[1], '')
  assert.equal('foo@bar'.match(suggestRe), null)
  const tailClean = (text, parsedLen) => {
    const rawTail = text.trimStart().slice(parsedLen)
    return /^[@＠]\s*$/u.test(rawTail) ? '' : rawTail
  }
  assert.equal(tailClean('@', 0), '')
  assert.equal(tailClean('@A @', 3), '')
  assert.equal(tailClean('@A 看下', 3), '看下')
})
