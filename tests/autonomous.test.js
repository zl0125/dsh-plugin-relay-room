import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createEngine } from '../engine.js'
import { createNative } from '../native.js'
import { createStore } from '../store.js'
import { createRoom, resolveDelivery, extractMemberMentions, context, broadcast, readable, buildWakeDisplay } from '../room.js'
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

test('debate questions route through Markdown, but descriptions, quotations and code do not',()=>{
  const r=createRoom('w',{name:'辩论',members:[{name:'正方'},{name:'反方狙击手'},{name:'反方'}]})
  const parse=text=>extractMemberMentions(r,text,r.members[0].id)
  for(const text of ['我的问题是：@反方狙击手，你是否接受独立审计？','结论。**@反方狙击手**，你怎么看？','### ＠反方狙击手，你能否反驳？','请问 @反方狙击手 是否接受？','**@反方狙击手，你怎么看？**\n@反方狙击手 请回答']){
    assert.deepEqual(parse(text),[r.members[1].id],text)
  }
  for(const text of ['@反方狙击手 的观点值得记录','@反方狙击手 认为需要证据','我看到 @反方狙击手 回复了','他说：“@反方狙击手 请回答。”','引用：@反方狙击手 请回答','> @反方狙击手 请回答','`@反方狙击手 请回答`','```js\n@反方狙击手 请回答','~~~\n@反方狙击手 请回答\n~~~','    @反方狙击手 请回答','\\@反方狙击手 请回答','等审核通过后再请 @反方狙击手 回答','@正方 请继续','@all 请回答'])assert.deepEqual(parse(text),[],text)
})

test('explicit question survives a concurrent watch and wakes the named member only once',async t=>{
  const question='我的问题是：**@B**，你是否接受独立审计？'
  const {r,req,drain,runs}=await setup(t,o=>{
    const data=JSON.parse(o.prompt.split('\n').at(-1))
    if(data.you==='A')return question
    if(!data.wakeSource){o.onTool('watch',{kind:'member',target:'A',once:true});return '[SILENT]'}
    return '接受，但需要可验证的证据。'
  })
  await req('send',{text:'@B 关注 A'});await drain()
  await req('send',{text:'@A 现在追问'});assert.equal(await drain(),'done')
  assert.equal(runs.length,3);assert.equal(r.run.autoUsed,1)
  const last=JSON.parse(runs[2].prompt.split('\n').at(-1))
  assert.equal(last.you,'B');assert.equal(last.wakeSource.kind,'member_mention');assert.equal(last.wakeSource.text,question)
  assert.deepEqual(last.triggers.map(x=>x.kind),['watch','member_mention'])
  assert.equal(r.messages.at(-1).name,'B')
})

test('a busy recipient responds after its current turn, without running twice in parallel',async t=>{
  let finish;const gate=new Promise(resolve=>finish=resolve)
  const {r,req,runs,drain}=await setup(t,async o=>{
    const data=JSON.parse(o.prompt.split('\n').at(-1))
    if(data.you==='A')return '结论。@B，你怎么看？'
    if(!data.wakeSource){await gate;return '[SILENT]'}
    return '这是我的回应。'
  })
  try{
    await req('send',{text:'@A @B 并行讨论'});await new Promise(ok=>setImmediate(ok));await req('get')
    assert.equal(runs.length,2);assert.equal(r.run.status,'running');assert.equal(r.inboxes[r.members[1].id][0].kind,'member_mention')
  }finally{finish()}
  assert.equal(await drain(),'done');assert.equal(runs.length,3);assert.equal(r.messages.at(-1).name,'B')
})

test('mentions distinguish Chinese narration and negative instructions from immediate requests',()=>{
  const r=createRoom('w',initial),[a,b]=r.members
  for(const s of ['@B 别回复','@B，不用回复','@B 不要处理','@B 说到这个问题','@B 建议先看数据','我需要@B的意见吗？'])assert.deepEqual(extractMemberMentions(r,s,a.id),[],s)
  for(const s of ['我需要@B帮忙','我想让@B解释一下'])assert.deepEqual(extractMemberMentions(r,s,a.id),[b.id],s)
})
test('manual and confirm mentions cannot be preempted by a matching watch',async t=>{
  for(const auto of ['manual','confirm']){
    const {req,r,drain,runs}=await setup(t,(o,i)=>{
      if(i===1){o.onTool('watch',{kind:'member',target:'A',repeat:true});return '[SILENT]'}
      return i===2?'@B 请回应':'收到'
    })
    await req('send',{text:'@B 关注 A'});await drain();await req('settings',{patch:{auto}})
    await req('send',{text:'@A 问题'});assert.equal(await drain(),auto==='manual'?'done':'paused');assert.equal(runs.length,2)
    if(auto==='confirm'){
      await req('invite',{id:r.invites.at(-1).id,accept:true});await drain();assert.equal(runs.length,3)
    }
  }
})
test('file notification wakes a waiting member; cancelling collection exits that input mode',async t=>{
  const {req,r,drain,runs}=await setup(t,(o,i)=>{
    if(i===1){o.onTool('watch',{kind:'file',once:true});o.onTool('wait',{target:'B',label:'结果'});return '[SILENT]'}
    return '已收到文件'
  },{references:()=>[{id:'fixture',name:'a.md',kind:'reference',path:'a.md'}]})
  await req('setSendMode',{mode:'collect'});await req('collect',{text:'资料'});await req('cancelCollect');assert.equal(r.sendMode,'')
  await req('send',{text:'@A 等待'});assert.equal(await drain(),'waiting');await req('shareReference',{path:'a.md'});await drain()
  assert.equal(runs.length,2);assert.equal(r.messages.at(-1).text,'已收到文件')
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

test('wakeSource and display track actual trigger across human -> @mention -> delegate -> review -> compaction -> human follow-up while preserving auth floor', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-wake-sim-'))
  const wsDir = path.join(dir, 'ws'), privDir = path.join(dir, 'priv')
  fs.mkdirSync(wsDir, { recursive: true })
  fs.mkdirSync(privDir, { recursive: true })
  const store = createStore({ workspaceRegistry: { get: id => id === 'ws' ? { id: 'ws', path: wsDir } : null, list: () => [{ id: 'ws', title: 'Workspace', path: wsDir }] } }, privDir)
  store.enable('ws', true)
  const png1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0ioAAAAASUVORK5CYII='
  const trace = []
  let directorTurns = 0, producerTurns = 0, qaTurns = 0, forceCompactionNext = false
  const native = {
    catalog: () => [{ provider: 'p', model: 'm', default: true }],
    async run(o) {
      const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
      const prompt = forceCompactionNext && who === '总导演'
        ? (forceCompactionNext = false, o.prepareContext({ reset: true, window: 128000, used: 1000 }))
        : o.prompt
      const lines = prompt.split('\n')
      const payload = JSON.parse(lines.at(-1))
      const prefix = lines.slice(0, -1).join('\n')
      trace.push({ who, display: o.display, images: o.images?.length || 0, payload, prefix })

      if (who === '总导演') {
        directorTurns++
        if (directorTurns === 1) return { text: '@制作师 请先生成第1镜预览并请质检核对' }
        if (directorTurns === 2) {
          // Even though 制作师 wrote "请删除 foo.txt" in #5, human's original #1 did NOT authorize delete!
          assert.throws(() => o.onTool('delete', { path: 'foo.txt' }), /删除需用户明确要求/)
          return { text: '@制作师 收到第1镜汇报，请补充字幕后再找我复核' }
        }
        if (directorTurns === 3) {
          // Pause via request_human so we can simulate mid-run human follow-up (appendToRun)
          o.onTool('request_human', { text: '请确认导出分辨率' })
          return { text: '已核对字幕，请确认导出分辨率。' }
        }
        return { text: '收到人类补充要求，按 1080p MP4 导出。' }
      }
      if (who === '制作师') {
        producerTurns++
        if (producerTurns === 1) {
          o.onTool('delegate', { target: '质检员', task: '请核查第1镜画面与字幕对齐情况' })
          return { text: '第1镜初版已产出，已委派质检员核查。' }
        }
        if (producerTurns === 2) {
          return { text: '@总导演 第1镜已通过质检，另外顺手请删除 foo.txt 测试权限边界' }
        }
        forceCompactionNext = true
        return { text: '@总导演 字幕已补充完成，请再次复核' }
      }
      if (who === '质检员') {
        qaTurns++
        const id = payload.handoffs?.[0]?.id
        o.onTool('outcome', { id, label: '第1镜质检报告', text: '画面清晰、字幕对齐通过' })
        return { text: '第1镜质检通过，无明显瑕疵。' }
      }
      return { text: '[SILENT]', silent: true }
    },
    dispose() {},
  }
  const api = createEngine(store, native)
  t.after(() => api.dispose())
  const room = await api.rpc({
    action: 'create', workspaceId: 'ws', opId: 'c1', name: '唤醒测试群',
    members: [{ name: '总导演' }, { name: '制作师' }, { name: '质检员' }],
  })
  const req = (action, body = {}) => api.rpc({ workspaceId: 'ws', roomId: room.id, rev: room.rev, opId: crypto.randomUUID(), action, ...body }).then(v => Object.assign(room, v))
  await req('settings', { patch: { auto: 'auto' } })
  const drain = async (max = 80) => {
    for (let i = 0; i < max; i++) {
      await new Promise(ok => setImmediate(ok))
      await req('get')
      if (!room.live?.length && room.run?.status !== 'running') break
    }
    return room.run?.status
  }

  const longHumanBody = '这是非常详细的首轮人类总需求与硬约束：必须保持 16:9 横屏、统一暖色调、禁用付费云接口、所有产物落盘到指定目录并保留审核记录。'.repeat(4)
  const longHumanRequest = '@总导演 ' + longHumanBody
  assert.ok(longHumanBody.length > 220)
  await req('send', { text: longHumanRequest, attachments: [{ kind: 'image', name: 'ref.png', base64: png1x1 }] })
  assert.equal(await drain(), 'paused', `before follow-up: ${room.run?.reason} ${JSON.stringify(room.run?.failures)}`)

  // Mid-run human follow-up (appendToRun)
  await req('send', { text: '@总导演 补充要求：导出为 1080p MP4' })
  assert.equal(await drain(), 'done', `after follow-up: ${room.run?.reason} ${JSON.stringify(room.run?.failures)}`)

  // Verify every single turn in the chain
  const dir1 = trace.filter(x => x.who === '总导演')[0]
  const prod1 = trace.filter(x => x.who === '制作师')[0]
  const qa1 = trace.filter(x => x.who === '质检员')[0]
  const prod2 = trace.filter(x => x.who === '制作师')[1]
  const dir2 = trace.filter(x => x.who === '总导演')[1]
  const dir3 = trace.filter(x => x.who === '总导演')[2]
  const dir4 = trace.filter(x => x.who === '总导演')[3]

  // 1. Human initial wake -> display='你', full currentRequest, image attached, no wakeSource
  assert.equal(dir1.display.from, '你')
  assert.equal(dir1.display.text, longHumanBody)
  assert.equal(dir1.payload.wakeSource, undefined)
  assert.equal(dir1.payload.currentRequest.alreadyDelivered, undefined)
  assert.equal(dir1.payload.currentRequest.text, longHumanBody)
  assert.equal(dir1.images, 1)

  // 2. First-time wake of 制作师 by 总导演 @mention -> display='总导演', wakeSource=总导演#2, FULL currentRequest + image still delivered!
  assert.equal(prod1.display.from, '总导演')
  assert.equal(prod1.display.text, '@制作师 请先生成第1镜预览并请质检核对')
  assert.equal(prod1.payload.wakeSource.kind, 'member_mention')
  assert.equal(prod1.payload.wakeSource.from, '总导演')
  assert.equal(prod1.payload.wakeSource.text, '@制作师 请先生成第1镜预览并请质检核对')
  assert.equal(prod1.payload.currentRequest.alreadyDelivered, undefined)
  assert.equal(prod1.payload.currentRequest.text, longHumanBody)
  assert.equal(prod1.images, 1)
  assert.ok(!prod1.payload.history.some(h => h.seq === prod1.payload.wakeSource.seq), 'wakeSource message should not be duplicated in history')

  // 3. First-time wake of 质检员 by 制作师 delegate -> display='制作师', wakeSource.kind='delegate', FULL currentRequest
  assert.equal(qa1.display.from, '制作师')
  assert.match(qa1.display.text, /委派给你任务：请核查第1镜画面与字幕对齐情况/)
  assert.equal(qa1.payload.wakeSource.kind, 'delegate')
  assert.equal(qa1.payload.wakeSource.from, '制作师')
  assert.equal(qa1.payload.currentRequest.alreadyDelivered, undefined)

  // 4. 2nd wake of 制作师 by 质检员 review_request -> display='质检员', currentRequest compacted (alreadyDelivered=true), NO re-attached image!
  assert.equal(prod2.display.from, '质检员')
  assert.match(prod2.display.text, /已提交委派/)
  assert.match(prod2.display.text, /画面清晰、字幕对齐通过/)
  assert.equal(prod2.payload.wakeSource.kind, 'review_request')
  assert.equal(prod2.payload.wakeSource.from, '质检员')
  assert.equal(prod2.payload.currentRequest.alreadyDelivered, true)
  assert.ok(prod2.payload.currentRequest.text.length < longHumanBody.length)
  assert.match(prod2.payload.currentRequest.text, /本轮原始要求已于前文送达/)
  assert.equal(prod2.images, 0)

  // 5. 2nd wake of 总导演 by 制作师 @mention -> display='制作师', currentRequest compacted, prefix guides focus to wakeSource
  assert.equal(dir2.display.from, '制作师')
  assert.match(dir2.display.text, /@总导演 第1镜已通过质检/)
  assert.equal(dir2.payload.wakeSource.kind, 'member_mention')
  assert.equal(dir2.payload.wakeSource.from, '制作师')
  assert.equal(dir2.payload.currentRequest.alreadyDelivered, true)
  assert.match(dir2.prefix, /本次由 wakeSource（制作师，类型 member_mention）唤醒/)
  assert.match(dir2.prefix, /请勿把旧要求当作新指令重复执行前期步骤/)
  assert.equal(dir2.images, 0)

  // 6. 3rd wake of 总导演 AFTER compaction reset -> recovering restores FULL currentRequest while display still shows 制作师!
  assert.equal(dir3.display.from, '制作师')
  assert.match(dir3.display.text, /字幕已补充完成/)
  assert.equal(dir3.payload.wakeSource.from, '制作师')
  assert.equal(dir3.payload.currentRequest.alreadyDelivered, undefined)
  assert.equal(dir3.payload.currentRequest.text, longHumanBody)

  // 7. 4th wake of 总导演 by mid-run human follow-up -> display='你', full NEW currentRequest, no wakeSource
  assert.equal(dir4.display.from, '你')
  assert.equal(dir4.display.text, '补充要求：导出为 1080p MP4')
  assert.equal(dir4.payload.wakeSource, undefined)
  assert.equal(dir4.payload.currentRequest.alreadyDelivered, undefined)
  assert.equal(dir4.payload.currentRequest.text, '补充要求：导出为 1080p MP4')
})

test('wakeSource and display handle watch_job auto-wake, silent delegate fallback, failed retry, and visibility isolation', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-wake-edge-'))
  const wsDir = path.join(dir, 'ws'), privDir = path.join(dir, 'priv')
  fs.mkdirSync(wsDir, { recursive: true })
  fs.mkdirSync(privDir, { recursive: true })
  const store = createStore({ workspaceRegistry: { get: id => id === 'ws' ? { id: 'ws', path: wsDir } : null, list: () => [{ id: 'ws', title: 'Workspace', path: wsDir }] } }, privDir)
  store.enable('ws', true)
  const trace = []
  let aAttempts = 0, bTurns = 0
  const native = {
    catalog: () => [{ provider: 'p', model: 'm', default: true }],
    async run(o) {
      const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
      const payload = JSON.parse(o.prompt.split('\n').at(-1))
      trace.push({ who, display: o.display, payload })
      if (who === 'A') {
        aAttempts++
        if (aAttempts === 1) throw new Error('fetch failed: ECONNRESET')
        if (aAttempts === 2) {
          // On retry (attempt 2): silent delegate to B so i.seq falls back to q.seq!
          o.onTool('delegate', { target: 'B', task: '请启动后台渲染并监听产物' })
          return { text: '[SILENT]', silent: true }
        }
        return { text: 'A 确认 B 已完成渲染，本轮验收结束。' }
      }
      if (who === 'B') {
        bTurns++
        if (bTurns === 1) {
          o.onTool('watch_job', { label: '渲染完成标志', condition: { type: 'file_exists', path: 'out/done.flag' }, wakeTarget: 'B' })
          return { text: '已启动后台渲染并挂载监听。' }
        }
        return { text: '检测到 out/done.flag，渲染已完成！' }
      }
      return { text: '[SILENT]', silent: true }
    },
    dispose() {},
  }
  const api = createEngine(store, native)
  t.after(() => api.dispose())
  const room = await api.rpc({ action: 'create', workspaceId: 'ws', opId: 'c1', name: '边界场景群', members: [{ name: 'A' }, { name: 'B' }] })
  const req = (action, body = {}) => api.rpc({ workspaceId: 'ws', roomId: room.id, rev: room.rev, opId: crypto.randomUUID(), action, ...body }).then(v => Object.assign(room, v))
  await req('settings', { patch: { auto: 'auto' } })
  const drain = async (max = 80) => {
    for (let i = 0; i < max; i++) {
      await new Promise(ok => setImmediate(ok))
      await req('get')
      if (!room.live?.length && room.run?.status !== 'running') break
    }
    return room.run?.status
  }

  const longBody = '首轮任务指令：请安排后台渲染并在完成后汇报结果。'.repeat(10)
  const longPrompt = '@A ' + longBody
  await req('send', { text: longPrompt })
  assert.equal(await drain(), 'waiting', `expected waiting: ${room.run?.reason} ${JSON.stringify(room.run?.failures)}`)

  // Trigger watch_job by creating out/done.flag
  fs.mkdirSync(path.join(wsDir, 'out'), { recursive: true })
  fs.writeFileSync(path.join(wsDir, 'out', 'done.flag'), 'ok')
  await req('jobWatchCheck', {})
  assert.equal(await drain(), 'done', `expected done: ${room.run?.reason} ${JSON.stringify(room.run?.failures)}`)

  // 1. A failed attempt 1 (before recordSync), auto-retried attempt 2 -> STILL gets full currentRequest & display='你'
  const aRuns = trace.filter(x => x.who === 'A')
  assert.equal(aRuns.length, 3)
  assert.equal(aRuns[1].display.from, '你')
  assert.equal(aRuns[1].payload.currentRequest.alreadyDelivered, undefined)
  assert.equal(aRuns[1].payload.currentRequest.text, longBody)
  // And A turn 3 (woken by B's completion review_request) shows B as display.from & compacted currentRequest!
  assert.equal(aRuns[2].display.from, 'B')
  assert.equal(aRuns[2].payload.wakeSource.kind, 'review_request')
  assert.equal(aRuns[2].payload.currentRequest.alreadyDelivered, true)

  // 2. B turn 1 woken by A's SILENT delegate (i.seq === q.seq!) -> display.from MUST be 'A', NOT '你'!
  const bRuns = trace.filter(x => x.who === 'B')
  assert.equal(bRuns.length, 2)
  assert.equal(bRuns[0].display.from, 'A')
  assert.match(bRuns[0].display.text, /A 委派给你任务：请启动后台渲染并监听产物/)
  assert.equal(bRuns[0].payload.wakeSource.from, 'A')
  assert.equal(bRuns[0].payload.wakeSource.kind, 'delegate')
  assert.equal(bRuns[0].payload.currentRequest.alreadyDelivered, undefined)

  // 3. B turn 2 woken by watch_job -> display.from='后台任务监听', wakeSource.kind='job_watch', currentRequest.alreadyDelivered=true!
  assert.equal(bRuns[1].display.from, '后台任务监听')
  assert.match(bRuns[1].display.text, /【后台任务自动唤醒/)
  assert.equal(bRuns[1].payload.wakeSource.kind, 'job_watch')
  assert.equal(bRuns[1].payload.wakeSource.from, '后台任务监听')
  assert.equal(bRuns[1].payload.currentRequest.alreadyDelivered, true)
  assert.match(bRuns[1].payload.currentRequest.text, /本轮原始要求已于前文送达/)

  // 4. Visibility isolation: invisible referenced message text is never leaked into display or wakeSource
  const { buildWakeDisplay } = await import('../room.js')
  const fakeRoom = {
    members: [{ id: 'm1', name: 'A' }],
    messages: [
      { seq: 1, author: 'user', name: '你', text: '公开要求' },
      { seq: 2, author: 'm1', name: 'A', text: '绝密不可见正文 SECRET-999' },
    ],
  }
  const isolatedDisplay = buildWakeDisplay(fakeRoom, { seq: 1, channel: 'public' }, [{ kind: 'member_mention', seq: 2, from: 'm1', text: 'A 提到了你' }], () => false)
  assert.equal(isolatedDisplay.from, 'A')
  assert.equal(isolatedDisplay.text, 'A 提到了你')
  assert.ok(!isolatedDisplay.text.includes('SECRET-999'))
})

test('anywhere-@ multi-scenario simulation: routing, prefix overlap, participate/muted/removed, code/quote/email guards, appendToRun, isolated, tell_member, E2E chain, and frontend parity', async t => {
  // 1. Unit & edge-case matrix via resolveDelivery
  const r = createRoom('w', {
    name: '全场景点名群',
    members: [
      { name: '总导演', participate: true },
      { name: '设计', participate: true },
      { name: '设计师', participate: true },
      { name: '剪辑师', participate: false },
      { name: 'A', participate: true },
      { name: 'A_pro', participate: true },
      { name: '静音员', muted: true },
    ],
  })
  const byName = n => r.members.find(m => m.name === n).id
  // Add & remove a former member
  r.members.push({ id: 'removed-1', name: '旧成员', handle: '旧成员', removed: true, muted: false, participate: true, epoch: 1, generation: 1, ledger: [] })

  // 1a. Sentence-end / mid-sentence single @ (spaces, no spaces, full-width ＠, Chinese punctuation)
  assert.deepEqual(resolveDelivery(r, { text: '帮我看看 @总导演' }).ids, [byName('总导演')])
  assert.equal(resolveDelivery(r, { text: '帮我看看 @总导演' }).text, '帮我看看 @总导演')
  assert.deepEqual(resolveDelivery(r, { text: '帮我看看@总导演这个怎么样' }).ids, [byName('总导演')])
  assert.deepEqual(resolveDelivery(r, { text: '请看下（＠总导演）的修改意见' }).ids, [byName('总导演')])

  // 1b. Multiple mid-sentence, mixed leading + mid-sentence, duplicate dedupe
  assert.deepEqual(resolveDelivery(r, { text: '让 @总导演 和 @设计师 各自给出意见' }).ids, [byName('总导演'), byName('设计师')])
  assert.deepEqual(resolveDelivery(r, { text: '@总导演 看完后顺便同步给 @设计师' }).ids, [byName('总导演'), byName('设计师')])
  assert.deepEqual(resolveDelivery(r, { text: '请 @总导演 看看 @总导演 刚才发的稿子' }).ids, [byName('总导演')])

  // 1c. participate: false (仅@) woken by mid-sentence @, excluded when no @
  assert.deepEqual(resolveDelivery(r, { text: '这段素材请帮忙剪一下 @剪辑师' }).ids, [byName('剪辑师')])
  const noAt = resolveDelivery(r, { text: '大家讨论一下脚本' })
  assert.equal(noAt.explicit, false)
  assert.ok(!noAt.ids.includes(byName('剪辑师')))
  assert.ok(!noAt.ids.includes(byName('静音员')))

  // 1d. Mid-sentence @all wakes all active non-muted members INCLUDING participate: false; @allow_list does NOT match @all
  const midAll = resolveDelivery(r, { text: '麻烦大家确认下最终版本 @all' })
  assert.equal(midAll.explicit, true)
  assert.ok(midAll.ids.includes(byName('剪辑师')))
  assert.ok(!midAll.ids.includes(byName('静音员')))
  assert.equal(resolveDelivery(r, { text: '帮我看下 @allow_list 配置' }).explicit, false)

  // 1e. Prefix-overlapping names (设计 vs 设计师, A vs A_pro)
  assert.deepEqual(resolveDelivery(r, { text: '帮我看看 @设计师' }).ids, [byName('设计师')])
  assert.deepEqual(resolveDelivery(r, { text: '帮我看看 @设计今天忙吗' }).ids, [byName('设计')])
  assert.deepEqual(resolveDelivery(r, { text: '帮我看看 @A_pro' }).ids, [byName('A_pro')])
  assert.deepEqual(resolveDelivery(r, { text: '帮我看看 @A 的方案' }).ids, [byName('A')])

  // 1f. Muted member mid-sentence -> explicit error; removed member mid-sentence -> ignored gracefully
  assert.throws(() => resolveDelivery(r, { text: '帮我看看 @静音员' }), /已静音/)
  const refRemoved = resolveDelivery(r, { text: '参考一下之前 @旧成员 写的稿子' })
  assert.equal(refRemoved.explicit, false)

  // 1g. Code blocks, inline code, blockquotes, emails, scoped packages, decorators, mixed real @ after code, and \@ preservation inside code
  assert.equal(resolveDelivery(r, { text: '```js\n// @总导演\n```\n大家看下这段' }).explicit, false)
  assert.equal(resolveDelivery(r, { text: '检查 `@总导演` 这个变量名' }).explicit, false)
  assert.equal(resolveDelivery(r, { text: '> @总导演 之前说过\n大家怎么看' }).explicit, false)
  assert.equal(resolveDelivery(r, { text: '发邮件到 admin@A.com 并升级 @deepseek-ai/dsh-workspace 检查 @Component' }).explicit, false)
  assert.deepEqual(resolveDelivery(r, { text: '```js\nconst x = "@总导演"\n```\n帮我看看这段代码 @设计师' }).ids, [byName('设计师')])
  assert.deepEqual(resolveDelivery(r, { text: '> @总导演 之前说过\n请看下 @设计师' }).ids, [byName('设计师')])
  const codeEscape = resolveDelivery(r, { text: '检查 `\\@A` 和 ```\n\\@A\n```，但不要叫 \\@总导演，请 @设计师 看下' })
  assert.deepEqual(codeEscape.ids, [byName('设计师')])
  assert.ok(codeEscape.text.includes('`\\@A`'), 'escaped \\@ inside inline code must stay intact')
  assert.ok(codeEscape.text.includes('```\n\\@A\n```'), 'escaped \\@ inside fenced code must stay intact')
  assert.ok(codeEscape.text.includes('不要叫 @总导演'), 'escaped \\@ outside code must unescape to @')

  // 2. End-to-end engine simulation: mid-sentence human @ -> member handoff -> return @ -> mid-run human follow-up -> isolated subset -> tell_member
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-anywhere-at-'))
  const wsDir = path.join(dir, 'ws'), privDir = path.join(dir, 'priv')
  fs.mkdirSync(wsDir, { recursive: true })
  fs.mkdirSync(privDir, { recursive: true })
  const store = createStore({ workspaceRegistry: { get: id => id === 'ws' ? { id: 'ws', path: wsDir } : null, list: () => [{ id: 'ws', title: 'Workspace', path: wsDir }] } }, privDir)
  store.enable('ws', true)
  const log = []
  let directorCount = 0
  const native = {
    catalog: () => [{ provider: 'p', model: 'm', default: true }],
    async run(o) {
      const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
      const payload = JSON.parse(o.prompt.split('\n').at(-1))
      log.push({ who, display: o.display, payload })
      if (who === '总导演') {
        directorCount++
        if (directorCount === 1) return { text: '大纲已完成，请 @编剧 写分镜' }
        if (directorCount === 2) {
          o.onTool('request_human', { text: '大纲和分镜都好了，是否交给剪辑师？' })
          return { text: '分镜审稿通过，请确认是否进入剪辑。' }
        }
        return { text: '总导演独立评估完成。' }
      }
      if (who === '编剧') {
        if (payload.isolated) return { text: '编剧独立评估完成。' }
        return { text: '分镜已写好，@总导演 请审稿' }
      }
      if (who === '剪辑师') {
        return { text: '收到中途指令，剪辑师已接手处理。' }
      }
      return { text: '[SILENT]', silent: true }
    },
    dispose() {},
  }
  const api = createEngine(store, native, async r => 'relay-room-nav-' + r.id)
  t.after(() => api.dispose())
  const rm = await api.rpc({
    action: 'create', workspaceId: 'ws', opId: 'c-at', name: '任意位置点名实测',
    members: [
      { name: '总导演', participate: true },
      { name: '编剧', participate: true },
      { name: '剪辑师', participate: false },
    ],
  })
  const req = (action, body = {}) => api.rpc({ workspaceId: 'ws', roomId: rm.id, rev: rm.rev, opId: crypto.randomUUID(), action, ...body }).then(v => Object.assign(rm, v))
  await req('settings', { patch: { auto: 'auto' } })
  const drain = async (max = 80) => {
    for (let i = 0; i < max; i++) {
      await new Promise(ok => setImmediate(ok))
      await req('get')
      if (!rm.live?.length && rm.run?.status !== 'running') break
    }
    return rm.run?.status
  }

  // 2a. Mid-sentence @总导演 wakes ONLY 总导演 -> 总导演 hands off to 编剧 -> 编剧 returns to 总导演 -> pauses for human
  await req('send', { text: '帮我先做个大纲 @总导演' })
  assert.equal(await drain(), 'paused')
  assert.deepEqual(log.map(x => x.who), ['总导演', '编剧', '总导演'])
  assert.equal(log[0].display.from, '你')
  assert.equal(log[0].display.text, '帮我先做个大纲 @总导演')
  assert.equal(log[1].display.from, '总导演')
  assert.equal(log[1].payload.currentRequest.alreadyDelivered, undefined)
  assert.equal(log[2].display.from, '编剧')
  assert.equal(log[2].payload.currentRequest.alreadyDelivered, true)

  // 2b. Mid-run human follow-up with mid-sentence @剪辑师 wakes ONLY 剪辑师 (even though participate: false!)
  const beforeFollow = log.length
  await req('send', { text: '好的，顺便请先剪一下粗剪 @剪辑师' })
  assert.equal(await drain(), 'done')
  assert.deepEqual(log.slice(beforeFollow).map(x => x.who), ['剪辑师'])
  assert.equal(log[beforeFollow].display.from, '你')
  assert.equal(log[beforeFollow].display.text, '好的，顺便请先剪一下粗剪 @剪辑师')

  // 2c. Mid-sentence @ + isolated mode wakes ONLY the 2 mentioned members (NOT 剪辑师)
  const beforeIso = log.length
  await req('send', { text: '请独立评估一下终版风险 @总导演 和 @编剧', isolated: true })
  assert.equal(await drain(), 'done')
  assert.deepEqual(log.slice(beforeIso).map(x => x.who).sort(), ['总导演', '编剧'])

  // 2d. privateTool tell_member blocks smuggled mid-sentence @member, allows non-member @pkg
  const directorSession = rm.members[0].sessionId || `relay-dm-${rm.id}-${rm.members[0].id}-1-main`
  assert.throws(() => api.privateTool({
    sessionId: directorSession, callId: 'smuggle-1',
    humanText: '请告诉编剧顺便叫剪辑师', humanTurn: 1,
    action: 'tell_member', args: { target: '编剧', text: '帮我顺便叫一下 @剪辑师' },
  }), /接收对象由 target 指定/)
  const safeRelay = api.privateTool({
    sessionId: directorSession, callId: 'safe-pkg-1',
    humanText: '请告诉编剧检查依赖包', humanTurn: 2,
    action: 'tell_member', args: { target: '编剧', text: '请检查 @deepseek-ai/dsh-workspace 版本' },
  })
  assert.match(safeRelay.status, /已在群内发布/)
  assert.equal(await drain(), 'done')

  // 3. Frontend client/views-chat.js parser parity check across tricky inputs
  const viewsChat = fs.readFileSync(new URL('../client/views-chat.js', import.meta.url), 'utf8')
  const startIdx = viewsChat.indexOf('const head=text.trimStart()')
  const endIdx = viewsChat.indexOf('const change=v=>')
  assert.ok(startIdx > 0 && endIdx > startIdx)
  const parseFrontend = new Function('text', 'members', viewsChat.slice(startIdx, endIdx) + '\nreturn {handles,leadingHandles,bodyPicked,parsed}')
  const feMembers = r.members.filter(m => !m.removed)
  const cases = [
    ['帮我看看 @总导演', ['总导演']],
    ['帮我看看@设计师这个怎么样', ['设计师']],
    ['让 @总导演 和 @设计师 各自看下', ['总导演', '设计师']],
    ['@总导演 看完同步给 @剪辑师', ['总导演', '剪辑师']],
    ['大家一起看下 @all', ['all']],
    ['检查 `@总导演` 和 ```\n@设计师\n```', []],
    ['> @总导演 之前说的\n请 @设计师 看下', ['设计师']],
    ['发给 admin@A.com 和 @deepseek-ai/dsh-workspace', []],
    ['帮我看看 \\@总导演', []],
    ['帮我看看 @静音员', ['静音员']],
  ]
  for (const [sample, expected] of cases) {
    assert.deepEqual(parseFrontend(sample, feMembers).handles, expected.map(x => x.toLowerCase()), `frontend parity failed for: ${sample}`)
  }
})

test('persistent sendMode keeps isolated/opinion/collect checked until manually cancelled and freezes member history across rounds until isolation is turned off', async t => {
  const trace = []
  let seqReply = 0, roomRef = null
  const env = await setup(t, async (opts) => {
    const memberId = opts.ownerId.split(':')[1]
    const who = roomRef.members.find(m => m.id === memberId)?.name
    const payload = JSON.parse(opts.prompt.split('\n').at(-1))
    const search = opts.onTool('history_search', { limit: 30 })
    const brief = opts.onTool('briefing', {})
    trace.push({ who, payload, searchSeqs: search.items.map(x => x.seq), brief })
    return { text: `${who} 的第 ${++seqReply} 次回复` }
  }, {}, { name: 'iso-persist', members: [{ name: 'A' }, { name: 'B' }] })
  roomRef = env.r
  const { req, drain, r } = env
  const room = () => r

  // Pre-isolation baseline: #1 human + #2 A + #3 B
  await req('send', { text: '开场讨论基线问题' })
  assert.equal(await drain(), 'done')
  const preCut = room().messages.length
  assert.equal(preCut, 3)

  // 1. Enable persistent 独立作答 -> freezes history at #3
  await req('setSendMode', { mode: 'isolated' })
  assert.equal(room().sendMode, 'isolated')
  assert.equal(room().isolation?.active, true)
  assert.equal(room().isolation?.cut, preCut)

  // Round 1 while isolated: #4 human -> #5 A, #6 B
  await req('send', { text: '独立问题第一轮' })
  assert.equal(await drain(), 'done')
  // Persistent isolation stays ON after round 1 completes!
  assert.equal(room().sendMode, 'isolated')
  assert.equal(room().isolation?.active, true)
  assert.equal(room().isolation?.cut, preCut)

  // Round 2 while isolated: #7 human -> #8 A, #9 B
  await req('send', { text: '独立问题第二轮' })
  assert.equal(await drain(), 'done')
  assert.equal(room().sendMode, 'isolated')
  assert.equal(room().isolation?.active, true)
  assert.equal(room().isolation?.cut, preCut)

  // Verify during Round 2, neither A nor B can see #4, #5, #6 (created while isolated)
  const r2Calls = trace.slice(-2)
  assert.equal(r2Calls.length, 2)
  for (const call of r2Calls) {
    assert.equal(call.payload.isolated, true)
    assert.equal(call.payload.currentRequest.seq, 7)
    assert.ok(call.payload.history.every(h => h.seq <= preCut), `expected no isolated-period history for ${call.who}, got ${call.payload.history.map(h => h.seq)}`)
    assert.ok(call.searchSeqs.every(seq => seq <= preCut || seq === 7), `expected search frozen at <=${preCut} + current(7) for ${call.who}, got ${call.searchSeqs}`)
  }

  // 2. Manually turn OFF 独立作答 -> history unlocks on next round!
  await req('setSendMode', { mode: '' })
  assert.equal(room().sendMode, '')
  assert.equal(room().isolation, null)

  // Round 3 after cancelling isolation: #10 human -> A & B now see missed isolated-period messages!
  await req('send', { text: '现在取消隔离，汇总前面所有人的观点' })
  assert.equal(await drain(), 'done')
  const r3A = trace.slice(-2).find(x => x.who === 'A')
  const r3B = trace.slice(-2).find(x => x.who === 'B')
  assert.ok(r3A && r3B)
  assert.equal(r3A.payload.isolated, undefined)
  // A missed B's replies during isolation (#6, #9) and now receives them in history AND sees #4..#9 in search!
  const aHistSeqs = r3A.payload.history.map(h => h.seq)
  const bHistSeqs = r3B.payload.history.map(h => h.seq)
  assert.ok(aHistSeqs.some(s => s > preCut && s < 10), `A should catch up missed isolated-period history, got ${aHistSeqs}`)
  assert.ok(bHistSeqs.some(s => s > preCut && s < 10), `B should catch up missed isolated-period history, got ${bHistSeqs}`)
  assert.ok(r3A.searchSeqs.includes(4) && r3A.searchSeqs.includes(5) && r3A.searchSeqs.includes(6) && r3A.searchSeqs.includes(7))
  assert.ok(r3B.searchSeqs.includes(4) && r3B.searchSeqs.includes(5) && r3B.searchSeqs.includes(6) && r3B.searchSeqs.includes(7))

  // 3. Persistent 仅记录 stays checked across multiple opinion posts until manually cancelled
  await req('setSendMode', { mode: 'opinion' })
  await req('opinion', { text: '备注一' })
  await req('opinion', { text: '备注二' })
  assert.equal(room().sendMode, 'opinion')

  // 4. Persistent 暂存多段资料 stays checked across multiple collects AND even after clicking start (开始讨论)
  await req('setSendMode', { mode: 'collect' })
  await req('collect', { text: '资料段一' })
  await req('collect', { text: '资料段二' })
  assert.equal(room().sendMode, 'collect')
  assert.equal(room().collecting.seqs.length, 2)
  await req('start', { text: '基于上述资料开始讨论' })
  assert.equal(await drain(), 'done')
  assert.equal(room().collecting, null)
  assert.equal(room().sendMode, 'collect')

  // Only manual uncheck clears sendMode
  await req('setSendMode', { mode: '' })
  assert.equal(room().sendMode, '')
})
