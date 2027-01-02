import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createStore } from '../store.js'
import { createEngine } from '../engine.js'
import { createNative } from '../native.js'
import { createJobWatchRecord, evaluateJobWatch } from '../job-watch.js'

function makeTempEnv(prefix = 'rr-jw-') {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
  const dir = path.join(base, 'ws')
  const priv = path.join(base, 'private')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(priv, { recursive: true })
  return { base, dir, priv }
}

async function setupEngine(t, handler, extra = {}) {
  const { base, dir, priv } = makeTempEnv('rr-jw-eng-')
  const store = createStore({
    workspaceRegistry: {
      list: () => [{ id: 'ws', title: '工作区', path: dir }],
      get: id => (id === 'ws' ? { id, title: '工作区', path: dir } : undefined),
    },
  }, priv)
  const runs = []
  let active = 0
  const native = {
    models: async () => [{ provider: 'openai', model: 'm1', efforts: ['low', 'high'], default: true }],
    busy: () => false,
    async run(o) {
      runs.push(o)
      active++
      try {
        const res = await handler(o, runs.length)
        if (typeof res === 'string') return { text: res, turn: runs.length, usage: { inputTokens: 10, outputTokens: 5 }, provider: o.provider, model: o.model, effort: '' }
        return { turn: runs.length, usage: { inputTokens: 10, outputTokens: 5 }, provider: o.provider, model: o.model, effort: '', ...res }
      } finally { active-- }
    },
    dispose() {},
  }
  const api = createEngine(store, native, async r => 'relay-room-nav-' + r.id, { autoWatch: false, ...extra })
  t.after(async () => { await api.dispose(); store.dispose(); fs.rmSync(base, { recursive: true, force: true }) })
  await api.rpc({ action: 'enable', workspaceId: 'ws', enabled: true })
  let r = await api.rpc({
    action: 'create', workspaceId: 'ws', name: '流水线测试群',
    members: [
      { name: '总导演', provider: 'openai', model: 'm1', hint: '派单协调' },
      { name: '制作执行', provider: 'openai', model: 'm1', hint: '执行后台任务' },
      { name: '质检审核', provider: 'openai', model: 'm1', hint: '核验成果' },
    ],
  })
  let n = 0
  const req = async (action, body = {}) => {
    r = await api.rpc({ action, workspaceId: 'ws', roomId: r.id, rev: r.rev, opId: `op-${++n}`, ...body })
    return r
  }
  const drain = async (max = 80) => {
    for (let i = 0; i < max; i++) {
      await new Promise(ok => setTimeout(ok, 15))
      const cur = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: r.id })
      r = cur
      if (!cur.live?.length && active === 0 && cur.run?.status !== 'running') return cur.run?.status
    }
    return r.run?.status
  }
  return { dir, store, native, api, req, drain, runs, get room() { return r } }
}

test('job-watch evaluates file_exists, file_count, log_match, wake_after, and blocks sensitive/escape paths', t => {
  const { base, dir } = makeTempEnv('rr-jw-unit-')
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const room = {
    id: 'r1', workspaceId: 'ws', messages: [],
    members: [{ id: 'm1', name: '执行', handle: '执行', epoch: 1, generation: 1, removed: false, muted: false }],
  }
  const m = room.members[0]
  const run = { id: 'run1', access: 'project', nativeTools: true, seq: 1 }

  // 1. Path security checks
  assert.throws(() => createJobWatchRecord({ room, member: m, run, cwd: dir, kind: 'watch_job', args: { label: '越界', condition: { type: 'file_exists', path: '../outside.txt' } } }), /当前工作区内/)
  assert.throws(() => createJobWatchRecord({ room, member: m, run, cwd: dir, kind: 'watch_job', args: { label: '敏感目录', condition: { type: 'file_exists', path: '.relay-room/secret.room' } } }), /敏感目录/)
  assert.throws(() => createJobWatchRecord({ room, member: m, run, cwd: dir, kind: 'watch_job', args: { label: '坏正则', condition: { type: 'log_match', path: 'run.log', success: '(a+)+$', regex: true } } }), /回溯风险/)

  // 2. file_exists + failureCondition precedence + stableSeconds
  const wFile = createJobWatchRecord({
    room, member: m, run, cwd: dir, kind: 'watch_job',
    args: {
      label: '导出成片',
      condition: { type: 'file_exists', path: 'out/final.mp4', minBytes: 5, stableSeconds: 2 },
      failureCondition: { type: 'file_exists', path: 'out/final.err' },
    },
  })
  assert.equal(evaluateJobWatch(wFile, dir, 1000).matched, false)
  fs.mkdirSync(path.join(dir, 'out'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'out/final.mp4'), '12345678')
  // First sight starts stability window
  assert.equal(evaluateJobWatch(wFile, dir, 2000).matched, false)
  // After stableSeconds elapses, matches success
  const okFile = evaluateJobWatch(wFile, dir, 4500)
  assert.equal(okFile.matched, true)
  assert.equal(okFile.outcome, 'success')
  // If failure file also appears, failureCondition takes precedence!
  fs.writeFileSync(path.join(dir, 'out/final.err'), 'oom')
  const failFile = evaluateJobWatch(wFile, dir, 5000)
  assert.equal(failFile.matched, true)
  assert.equal(failFile.outcome, 'failure')

  // 3. file_count ignores temp and zero-byte files and honors stability window
  const framesDir = path.join(dir, 'frames')
  fs.mkdirSync(framesDir, { recursive: true })
  fs.writeFileSync(path.join(framesDir, '001.png'), 'aaa')
  fs.writeFileSync(path.join(framesDir, '002.png.tmp'), 'bbb')
  fs.writeFileSync(path.join(framesDir, '003.png'), '')
  const wCount = createJobWatchRecord({
    room, member: m, run, cwd: dir, kind: 'watch_job',
    args: {
      label: '渲染序列帧',
      condition: { type: 'file_count', directory: 'frames', pattern: '*.png', atLeast: 2, minBytes: 1, stableSeconds: 2 },
    },
  })
  assert.equal(evaluateJobWatch(wCount, dir, 1000).matched, false)
  fs.writeFileSync(path.join(framesDir, '004.png'), 'ccc')
  assert.equal(evaluateJobWatch(wCount, dir, 2000).matched, false) // waiting stability
  const okCount = evaluateJobWatch(wCount, dir, 4500)
  assert.equal(okCount.matched, true)
  assert.match(okCount.detail, /2 个稳定文件/)

  // 4. log_match baseline ignores pre-existing content, reads incrementally, resets on truncation, prioritizes failure
  const logFile = path.join(dir, 'train.log')
  fs.writeFileSync(logFile, 'OLD DONE\n')
  const wLog = createJobWatchRecord({
    room, member: m, run, cwd: dir, kind: 'watch_job',
    args: {
      label: '训练日志',
      condition: { type: 'log_match', path: 'train.log', success: ['DONE'], failure: ['CUDA OOM'] },
    },
  })
  // Stale "OLD DONE" before registration must NOT trigger
  assert.equal(evaluateJobWatch(wLog, dir, 1000).matched, false)
  // Append both DONE and CUDA OOM -> failure must win
  fs.appendFileSync(logFile, 'epoch 1 DONE\nCUDA OOM\n')
  const failLog = evaluateJobWatch(wLog, dir, 2000)
  assert.equal(failLog.matched, true)
  assert.equal(failLog.outcome, 'failure')
  // Truncate/rotate log and write fresh DONE -> offset resets and matches success
  fs.writeFileSync(logFile, 'fresh DONE\n')
  const okLog = evaluateJobWatch(wLog, dir, 3000)
  assert.equal(okLog.matched, true)
  assert.equal(okLog.outcome, 'success')

  // 5. wake_after timer check
  const wTimer = createJobWatchRecord({ room, member: m, run, cwd: dir, kind: 'wake_after', args: { label: '定时巡检', minutes: 1 } })
  assert.equal(evaluateJobWatch(wTimer, dir, wTimer.createdAt + 30000).matched, false)
  const okTimer = evaluateJobWatch(wTimer, dir, wTimer.createdAt + 61000)
  assert.equal(okTimer.matched, true)
  assert.equal(okTimer.outcome, 'timer')
})

test('watch_job persists immediately, suppresses premature returnWork, holds waiting state, and wakes with bounded scope', async t => {
  let execTurns = 0
  let directorTurns = 0
  const observedAccess = []
  const env = await setupEngine(t, (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    observedAccess.push({ who, mode: o.mode, native: o.nativeTools() })
    if (who === '总导演') {
      directorTurns++
      if (directorTurns === 1) {
        o.onTool('delegate', { target: '制作执行', task: '运行后台渲染脚本并生成 out/render.ok' })
        return '已将后台渲染任务委派给 @制作执行。'
      }
      return '总导演已收到最终渲染验收汇报。'
    }
    if (who === '制作执行') {
      execTurns++
      if (execTurns === 1) {
        // Register watch_job and return EMPTY prose -> must NOT throw EMPTY_RESPONSE and must NOT falsely trigger returnWork!
        const reg = o.onTool('watch_job', {
          label: 'Blender 渲染',
          condition: { type: 'file_exists', path: 'out/render.ok', stableSeconds: 0 },
        })
        assert.ok(reg.id.startsWith('JW-'))
        return { text: '', emptyProse: true }
      }
      // Second turn is triggered automatically by host job_watch wake!
      assert.match(o.prompt, /后台任务自动唤醒/)
      assert.match(o.prompt, /不是新的用户授权/)
      o.onTool('outcome', { label: '渲染成品', text: 'out/render.ok 已核验完成' })
      return '已完成核验并提交渲染成品。'
    }
    return '[SILENT]'
  })

  // Start with restricted 'inspect' toolPolicy to verify wake NEVER expands authorization!
  await env.req('send', { text: '@总导演 启动渲染流水线', toolPolicy: 'inspect' })
  const statusAfterStart = await env.drain()
  assert.equal(statusAfterStart, 'waiting')
  assert.equal(directorTurns, 1) // Must NOT have been prematurely woken by returnWork!
  assert.equal(execTurns, 1)
  assert.equal(env.room.jobWatches.filter(w => w.status === 'active').length, 1)

  // Produce target file and trigger immediate check via RPC
  await env.req('control',{command:'pause',runId:env.room.run.id})
  fs.mkdirSync(path.join(env.dir, 'out'), { recursive: true })
  fs.writeFileSync(path.join(env.dir, 'out/render.ok'), 'rendered')
  await env.req('jobWatchCheck')
  assert.equal(await env.drain(),'paused')
  assert.equal(execTurns,1)
  assert.equal(env.room.jobWatches[0].status,'active')
  await env.req('control',{command:'resume',runId:env.room.run.id})
  await env.drain()
  await env.req('jobWatchCheck')
  const finalStatus = await env.drain()
  assert.equal(finalStatus, 'done')
  assert.equal(execTurns, 2)
  assert.equal(directorTurns, 2) // Now director receives outcome!
  assert.equal(env.room.jobWatches.filter(w => w.status === 'triggered').length, 1)
  // Verify wake never escalated 'inspect' into 'project'
  const wakeCall = observedAccess.filter(x => x.who === '制作执行')[1]
  assert.equal(wakeCall.mode, 'inspect')
  assert.equal(wakeCall.native, false)
})

test('member and group revocations cancel timers and cannot be undone by re-enabling',async t=>{
  for(const group of [true,false]){
    const env=await setupEngine(t,o=>{o.onTool('wake_after',{minutes:1});return '已登记'})
    await env.req('send',{text:'@总导演 检查'});assert.equal(await env.drain(),'waiting')
    for(const enabled of [false,true])await (group?env.req('settings',{patch:{allowWatch:enabled}}):env.req('member',{id:env.room.members[0].id,patch:{canWatch:enabled}}))
    await env.req('jobWatchCheck');assert.equal(await env.drain(),'done');assert.equal(env.runs.length,1);assert.equal(env.room.jobWatches[0].status,'cancelled')
  }
})
test('muting the sole pending job owner cancels its watch and releases the waiting room',async t=>{
  const env=await setupEngine(t,o=>{
    o.onTool('wake_after',{label:'检查后台进度',minutes:1})
    return '已登记'
  })
  await env.req('send',{text:'@总导演 开始'});assert.equal(await env.drain(),'waiting')
  await env.req('member',{id:env.room.members[0].id,patch:{muted:true}})
  assert.equal(env.room.run.status,'done');assert.equal(env.room.jobWatches[0].status,'cancelled')
})
test('pending cross-member watch cannot wake after invitation permission is revoked',async t=>{
  const env=await setupEngine(t,o=>{
    o.onTool('watch_job',{label:'授权复核',wakeTarget:'制作执行',condition:{type:'file_exists',path:'done.flag',stableSeconds:0}})
    return '已登记'
  })
  await env.req('send',{text:'@总导演 开始'});assert.equal(await env.drain(),'waiting')
  await env.req('member',{id:env.room.members[0].id,patch:{canInvite:false}})
  fs.writeFileSync(path.join(env.dir,'done.flag'),'ok')
  await env.req('jobWatchCheck');assert.equal(await env.drain(),'done')
  assert.equal(env.room.jobWatches[0].status,'cancelled');assert.equal(env.runs.length,1)
})
test('persisted active jobWatch automatically recovers after host restart via sweepJobWatches without opening UI', async t => {
  const { base, dir, priv } = makeTempEnv('rr-jw-restart-')
  const makeStore = () => createStore({
    workspaceRegistry: {
      list: () => [{ id: 'ws', title: '工作区', path: dir }],
      get: id => (id === 'ws' ? { id, title: '工作区', path: dir } : undefined),
    },
  }, priv)

  // Phase 1: create room and register a watch_job, then dispose engine (simulating host restart)
  const store1 = makeStore()
  const native1 = {
    models: async () => [{ provider: 'openai', model: 'm1', efforts: [], default: true }],
    busy: () => false,
    async run(o) {
      o.onTool('watch_job', { label: '重启后恢复监听', condition: { type: 'file_exists', path: 'done.flag', stableSeconds: 0 } })
      return { text: '已启动后台任务', turn: 1, usage: { inputTokens: 5, outputTokens: 5 }, provider: o.provider, model: o.model, effort: '' }
    },
    dispose() {},
  }
  const api1 = createEngine(store1, native1, async r => 'relay-room-nav-' + r.id, { autoWatch: false })
  await api1.rpc({ action: 'enable', workspaceId: 'ws', enabled: true })
  const created = await api1.rpc({ action: 'create', workspaceId: 'ws', name: '重启测试', members: [{ name: '执行', provider: 'openai', model: 'm1' }] })
  await api1.rpc({ action: 'send', workspaceId: 'ws', roomId: created.id, rev: created.rev, opId: 's1', text: '@执行 开始任务' })
  for (let i = 0; i < 40; i++) {
    await new Promise(ok => setTimeout(ok, 15))
    const cur = await api1.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id })
    if (cur.run?.status === 'waiting') break
  }
  assert.deepEqual((await api1.rpc({ action: 'roomIndex' })).active, [created.anchorId])
  await api1.dispose()
  store1.dispose()

  // Write the completion artifact while host is "offline"
  fs.writeFileSync(path.join(dir, 'done.flag'), 'ok')

  // Phase 2: fresh store + fresh engine (room has NEVER been opened via UI!)
  const store2 = makeStore()
  let wokenAfterRestart = false
  const native2 = {
    models: async () => [{ provider: 'openai', model: 'm1', efforts: [], default: true }],
    busy: () => false,
    async run(o) {
      wokenAfterRestart = /后台任务自动唤醒/.test(o.prompt)
      return { text: '重启后已自动唤醒并完成核验', turn: 2, usage: { inputTokens: 5, outputTokens: 5 }, provider: o.provider, model: o.model, effort: '' }
    },
    dispose() {},
  }
  const api2 = createEngine(store2, native2, async r => 'relay-room-nav-' + r.id, { autoWatch: false })
  t.after(async () => { await api2.dispose(); store2.dispose(); fs.rmSync(base, { recursive: true, force: true }) })

  assert.deepEqual((await api2.rpc({ action: 'roomIndex' })).active, [created.anchorId])
  await api2.sweepJobWatches()
  for (let i = 0; i < 40; i++) {
    await new Promise(ok => setTimeout(ok, 15))
    if (wokenAfterRestart) break
  }
  assert.equal(wokenAfterRestart, true)
})

test('broken-chain fallback: auto-retries safe transient network error once, escalates side-effect failure to delegator, nudges empty tool-only delegation', async t => {
  let execCalls = 0
  let directorCalls = 0
  let scenario = 'transient'

  const env = await setupEngine(t, (o) => {
    const who = o.roster.match(/当前身份：@(\S+?)。/)[1]
    if (who === '总导演') {
      directorCalls++
      if (scenario === 'transient' && directorCalls === 1) {
        o.onTool('delegate', { target: '制作执行', task: '无副作用网络闪断测试' })
        return '派单测试 1'
      }
      if (scenario === 'sideeffect' && directorCalls === 2) {
        o.onTool('delegate', { target: '制作执行', task: '带副作用失败升级测试' })
        return '派单测试 2'
      }
      if (scenario === 'sideeffect' && directorCalls === 3) {
        assert.match(o.prompt, /未能完成|本轮已产生部分工具调用/)
        return '总导演已收到失败通知并接管处理。'
      }
      if (scenario === 'nudge' && directorCalls === 4) {
        o.onTool('delegate', { target: '制作执行', task: '空正文交接提醒测试' })
        return '派单测试 3'
      }
      return '总导演收到。'
    }
    if (who === '制作执行') {
      execCalls++
      if (scenario === 'transient') {
        if (execCalls === 1) throw Object.assign(new Error('stream closed'), { code: 'STREAM_CLOSED' })
        return '自动重试一次后成功完成！'
      }
      if (scenario === 'sideeffect') {
        const err = new Error('model timeout after write')
        err.code = 'TIMEOUT'
        err.detail = { kind: 'network', title: '模型响应中断', summary: '写入后中断', hasSideEffects: true }
        throw err
      }
      if (scenario === 'nudge') {
        if (execCalls === 4) return { text: '', emptyProse: true, nativeToolCalls: 2, hasSideEffects: true }
        assert.match(o.prompt, /执行了工具但未输出公开进度说明/)
        return '补发进度说明：工具已完成。'
      }
    }
    return '[SILENT]'
  })

  // 1. Safe transient network error -> auto-retries once and finishes 'done' without pausing!
  await env.req('send', { text: '@总导演 测试一' })
  assert.equal(await env.drain(), 'done')
  assert.equal(execCalls, 2)
  assert.ok(env.room.messages.some(m => /自动重试一次后成功完成/.test(m.text)))

  // 2. Side-effecting failure -> MUST NOT auto-retry, pauses with failure card, and skipping wakes delegator!
  scenario = 'sideeffect'
  await env.req('send', { text: '@总导演 测试二' })
  assert.equal(await env.drain(), 'paused')
  assert.equal(execCalls, 3) // Only 1 attempt, no blind auto-retry!
  assert.equal(env.room.run.failures.length, 1)
  await env.req('recoverMember', { runId: env.room.run.id, memberId: env.room.run.failures[0].memberId, mode: 'skip' })
  assert.equal(await env.drain(), 'done')
  assert.equal(directorCalls, 3) // Delegator automatically woken to handle broken chain!

  // 3. Empty-prose tool-only turn during delegation -> nudged once to produce handoff prose!
  scenario = 'nudge'
  await env.req('send', { text: '@总导演 测试三' })
  assert.equal(await env.drain(), 'done')
  assert.equal(execCalls, 5)
  assert.ok(env.room.messages.some(m => /补发进度说明/.test(m.text)))
})

test('native relay auth allows trusted run_code SDK children, rejects untrusted parent with diagnostic code, and supports multi-step rosterIds', async t => {
  const { base, dir } = makeTempEnv('rr-native-auth-')
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const roomId = '11111111-1111-4111-8111-111111111111'
  const memberId = '22222222-2222-4222-8222-222222222222'
  const anchorId = `relay-room-nav-${roomId}`
  const sid = `relay-dm-${roomId}-${memberId}-1-main`
  const header = { id: sid, cwd: dir, agentPreset: 'standard', isSeeded: false, delegationDepth: 0 }
  const handlers = new Map()
  let registeredTool = null
  let guardFn = null
  const emit = (name, ...args) => {
    for (const fn of handlers.get(name) || []) fn(...args)
  }
  const runChain = async (name, exec, finalFn) => {
    const fns = [...(handlers.get(name) || [])]
    const next = i => (i < fns.length ? fns[i](exec, () => next(i + 1)) : finalFn())
    return next(0)
  }
  const session = {
    id: sid, header,
    async readEvents() { return [] },
  }
  let releaseIdle
  const idleWait = new Promise(ok => { releaseIdle = ok })
  const agent = {
    id: sid, session, status: 'idle',
    inbox: { nextTurn: [], nextStep: [] },
    model: { current: () => ({ provider: 'openai', model: 'm1', reasoningEffort: 'high' }) },
    ctx: {
      on(name, fn) {
        if (!handlers.has(name)) handlers.set(name, new Set())
        handlers.get(name).add(fn)
        return () => handlers.get(name)?.delete(fn)
      },
      tools: {
        register(tool) { registeredTool = tool; return () => { registeredTool = null } },
        guard(fn) { guardFn = fn; return () => { guardFn = null } },
        restrict() { return () => {} },
        getAll() { return registeredTool ? [registeredTool, { name: 'run_code' }] : [{ name: 'run_code' }] },
      },
    },
    followup(msg) {
      agent.status = 'running'
      queueMicrotask(async () => {
        // Step 1: pre-step + commit
        const preStep1 = await runChain('agent/pre-step', {
          messages: [msg], turn: 1, modelSelection: { provider: 'openai', model: 'm1', reasoningEffort: 'high' },
        }, () => ({ kind: 'enter', messages: [msg] }))
        assert.equal(preStep1.kind, 'enter')
        emit('session/event', session, { type: 'user/message', seq: 1, data: msg })

        // Step 2 & 3: emit TWO roster/supplement updates across steps -> must NOT set state.invalid!
        const preStep2 = await runChain('agent/pre-step', {
          messages: [msg], turn: 1, modelSelection: { provider: 'openai', model: 'm1', reasoningEffort: 'high' },
        }, () => ({ kind: 'enter', messages: [msg] }))
        const rosterMsg1 = preStep2.messages.at(-1)
        const preStep3 = await runChain('agent/pre-step', {
          messages: [msg], turn: 1, modelSelection: { provider: 'openai', model: 'm1', reasoningEffort: 'high' },
        }, () => ({ kind: 'enter', messages: [msg] }))
        const rosterMsg2 = preStep3.messages.at(-1)
        emit('session/event', session, { type: 'user/message', seq: 2, data: rosterMsg1 })
        emit('session/event', session, { type: 'user/message', seq: 3, data: rosterMsg2 })

        // Test 1: Untrusted parent is rejected with diagnostic code
        const badParentReason = guardFn({ agent, name: 'relay', definition: registeredTool, parent: 'sub' })
        assert.match(badParentReason, /群工具授权已失效/)
        assert.match(badParentReason, /\[RELAY_PARENT_NOT_ALLOWED\]/)

        // Test 2: Unobserved direct call with toolStep is STILL rejected with [RELAY_CALL_NOT_OBSERVED]
        const stepObj = { agent, declares: d => d === runCodeDef || d === registeredTool }
        const runCodeDef = { name: 'run_code' }
        const unobserved = guardFn({ agent, name: 'relay', definition: registeredTool, callId: 'unseen-1', toolStep: stepObj, signal: new AbortController().signal })
        assert.match(unobserved, /\[RELAY_CALL_NOT_OBSERVED\]/)

        // Test 3: AGY / external MCP bridge calling ctx.tools.execute (tools/pre-execute -> guard -> tools/execute -> execute) WITHOUT session tool/call log succeeds!
        const bridgeToken = Symbol('agy-bridge-exec')
        const bridgeExec = {
          agent, name: 'relay', definition: registeredTool,
          token: bridgeToken, callId: 'agy-mcp-1', rootCallId: 'agy-mcp-1', toolStep: stepObj,
          signal: new AbortController().signal,
        }
        await runChain('tools/pre-execute', bridgeExec, async () => ({ kind: 'allow' }))
        assert.equal(guardFn(bridgeExec), undefined)
        let bridgeRes = null
        await runChain('tools/execute', bridgeExec, async () => {
          bridgeRes = await registeredTool.execute({ action: 'watch_job', args: {} }, bridgeExec)
        })
        assert.equal(bridgeRes, JSON.stringify({ ok: true }))
        // Token is cleaned up after tools/execute completes, so replay with same token is rejected!
        assert.match(guardFn(bridgeExec), /\[RELAY_CALL_NOT_OBSERVED\]/)

        // Test 4: Session event logged as agy_tool (with different outer callId) allows live relay call and clears on tool/result!
        emit('session/event', session, { type: 'tool/call', seq: 31, data: { turn: 1, callId: 'agy-outer-1', name: 'agy_tool', arguments: '{"tool":"relay"}' } })
        assert.equal(guardFn({ agent, name: 'relay', definition: registeredTool, callId: 'agy-inner-2', toolStep: stepObj, signal: new AbortController().signal }), undefined)
        emit('session/event', session, { type: 'tool/result', seq: 32, data: { turn: 1, message: { toolCallId: 'agy-outer-1', isError: false } } })
        assert.match(guardFn({ agent, name: 'relay', definition: registeredTool, callId: 'agy-inner-2', toolStep: stepObj, signal: new AbortController().signal }), /\[RELAY_CALL_NOT_OBSERVED\]/)

        // Test 5: Trusted run_code SDK child is ALLOWED!
        const token = Symbol('run-code-exec')
        const parentExec = { agent, name: 'run_code', definition: runCodeDef, token, rootCallId: 'rc-1', toolStep: stepObj, signal: new AbortController().signal }
        let sdkResult = null
        await runChain('tools/execute', parentExec, async () => {
          const childExec = {
            agent, name: 'relay', definition: registeredTool,
            parent: parentExec, rootCallId: 'rc-1', toolStep: stepObj, callId: 'sdk-child-1',
            signal: new AbortController().signal,
          }
          assert.equal(guardFn(childExec), undefined)
          sdkResult = await registeredTool.execute({ action: 'members', args: {} }, childExec)
        })
        assert.equal(sdkResult, JSON.stringify({ ok: true }))

        emit('session/event', session, {
          type: 'assistant/message', seq: 4,
          data: { turn: 1, message: { source: { provider: 'openai', model: 'm1' }, content: [{ type: 'text', text: '全部通过' }] }, usage: { inputTokens: 1, outputTokens: 1 } },
        })
        emit('session/event', session, { type: 'turn/end', seq: 5, data: { turn: 1, reason: { kind: 'completed' } } })
        agent.status = 'idle'
        releaseIdle()
      })
    },
    whenIdle: () => idleWait,
  }
  const ctx = {
    workspaceRegistry: { get: id => (id === 'ws' ? { id, path: dir, sessionIds: [anchorId, sid] } : undefined), archivedSessionIds: [] },
    sessionPersistence: { stat: async () => ({ header }) },
    workingDirectory: { get: () => dir, host: () => null },
    modelController: { catalog: async () => ({ default: { provider: 'openai', model: 'm1' }, groups: [{ id: 'openai', models: [{ id: 'm1', reasoning: { efforts: [{ id: 'high' }] } }] }] }) },
    agentPresets: { presetForSession: () => 'standard', composedPreset: () => undefined, mount: async () => {} },
    agents: { get: id => (id === sid ? agent : undefined), list: () => [agent] },
    attachments: { admitPromptContent: async c => c },
    on() { return () => {} },
    effect() { return () => {} },
  }
  const native = createNative(ctx)
  let rosterTick = 0
  const result = await native.run({
    sessionId: sid, workspaceId: 'ws', cwd: dir, requestId: 'req-1', parentSession: anchorId,
    ownerId: `${roomId}:${memberId}`, prompt: 'hi', mode: 'project', channel: 'public',
    roster: 'r0', currentRoster: () => `r${++rosterTick}`,
    nativeTools: () => true,
    onTool: async () => ({ ok: true }),
  })
  assert.equal(result.text, '全部通过')
})

test('pipeline default template enables full inter-member collaboration permissions', t => {
  const { base, dir, priv } = makeTempEnv('rr-tpl-pipe-')
  const store = createStore({
    workspaceRegistry: { list: () => [{ id: 'ws', title: '工作区', path: dir }], get: () => ({ id: 'ws', title: '工作区', path: dir }) },
  }, priv)
  t.after(() => { store.dispose(); fs.rmSync(base, { recursive: true, force: true }) })
  const pipeline = store.templates({ mode: 'list' }).find(x => x.id === 'pipeline')
  assert.ok(pipeline)
  assert.equal(pipeline.name, '流水线协作')
  assert.equal(pipeline.members.length, 3)
  for (const m of pipeline.members) {
    assert.equal(m.canInvite, true)
    assert.equal(m.allowInvites, true)
    assert.equal(m.canDirect, true)
    assert.equal(m.allowDelegation, true)
    assert.equal(m.canWatch, true)
    assert.equal(m.autoReply, true)
    assert.equal(m.toolPolicy, 'project')
  }
})

test('memberJobs aggregates per-member DSH background jobs with owner fence, non-consuming readAt output, and kill support', async t => {
  const { base, dir, priv } = makeTempEnv('rr-member-jobs-')
  const store = createStore({
    workspaceRegistry: {
      list: () => [{ id: 'ws', title: '工作区', path: dir }],
      get: id => (id === 'ws' ? { id, title: '工作区', path: dir } : undefined),
    },
  }, priv)

  const jobsById = new Map()
  let consumingReadCalled = 0
  const jobsSvc = {
    list(caller) {
      return [...jobsById.values()].filter(j => j.owner === caller || !j.owner)
    },
    get(id, caller) {
      const j = jobsById.get(id)
      if (!j || (j.owner && j.owner !== caller)) throw new Error('foreign job')
      return j
    },
    read() { consumingReadCalled++; throw new Error('must never call consuming read()') },
    readAt(id, from, caller) {
      const j = jobsSvc.get(id, caller)
      return { chunks: j._chunks.filter(c => c.at >= from || from === 0), next: j.output.total, lossy: false }
    },
    kill(id, caller, reason) {
      const j = jobsSvc.get(id, caller)
      j.status = 'killed'
      j.detail = reason
      j.finishedAt = Date.now()
      return 'requested'
    },
  }
  const nativeCtx = {
    get: name => (name === 'jobs' ? jobsSvc : undefined),
    workspaceRegistry: { list: () => [{ id: 'ws', title: '工作区', path: dir }], get: id => (id === 'ws' ? { id, title: '工作区', path: dir, sessionIds: [] } : undefined), archivedSessionIds: [] },
    modelController: { catalog: async () => ({ default: { provider: 'openai', model: 'm1' }, groups: [{ id: 'openai', models: [{ id: 'm1', reasoning: { efforts: [] } }] }] }) },
    agents: { list: () => [], get: () => undefined },
    agentPresets: { presetForSession: () => 'standard', composedPreset: () => undefined },
    on() { return () => {} },
    effect() { return () => {} },
  }
  const native = createNative(nativeCtx)
  const api = createEngine(store, native, async r => 'relay-room-nav-' + r.id, { autoWatch: false })
  t.after(async () => { await api.dispose(); store.dispose(); fs.rmSync(base, { recursive: true, force: true }) })

  await api.rpc({ action: 'enable', workspaceId: 'ws', enabled: true })
  const created = await api.rpc({
    action: 'create', workspaceId: 'ws', name: '音画制作群',
    members: [
      { name: '音画制作师', provider: 'openai', model: 'm1' },
      { name: '总导演', provider: 'openai', model: 'm1' },
    ],
  })
  const m1 = created.members[0]
  const m2 = created.members[1]

  // Seed: 1 running job for m1, 1 completed job for m2, 1 unowned job, 1 foreign session job
  jobsById.set('pwsh-live-1', {
    id: 'pwsh-live-1', kind: 'pwsh', label: 'python run_serial_pipeline.py', owner: m1.sessionId,
    status: 'running', progress: '阶段 1/2 配音中', detail: '', exitCode: null,
    startedAt: Date.now() - 120000, finishedAt: null, output: { total: 42, earliest: 0 },
    _chunks: [{ at: 0, text: 'VoxCPM2 generating 12/33...\n', channel: 'stdout' }],
  })
  jobsById.set('pwsh-done-2', {
    id: 'pwsh-done-2', kind: 'pwsh', label: 'echo check', owner: m2.sessionId,
    status: 'completed', progress: '', detail: '', exitCode: 0,
    startedAt: Date.now() - 300000, finishedAt: Date.now() - 290000, output: { total: 5, earliest: 0 },
    _chunks: [{ at: 0, text: 'ok\n', channel: 'stdout' }],
  })
  jobsById.set('pwsh-unowned', {
    id: 'pwsh-unowned', kind: 'pwsh', label: 'system task', owner: undefined,
    status: 'running', startedAt: Date.now(), output: { total: 0, earliest: 0 }, _chunks: [],
  })
  jobsById.set('pwsh-foreign', {
    id: 'pwsh-foreign', kind: 'pwsh', label: 'other room secret', owner: 'other-session-id',
    status: 'running', startedAt: Date.now(), output: { total: 0, earliest: 0 }, _chunks: [],
  })

  // 1. Room get view exposes ONLY room members' owned jobs, running first, with member attribution
  const v1 = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id })
  assert.equal(v1.memberJobs.length, 2)
  assert.equal(v1.memberJobs[0].id, 'pwsh-live-1')
  assert.equal(v1.memberJobs[0].memberName, '音画制作师')
  assert.equal(v1.memberJobs[1].id, 'pwsh-done-2')
  assert.equal(v1.memberJobs[1].memberName, '总导演')
  assert.deepEqual((await api.rpc({ action: 'roomIndex' })).active, [created.anchorId])
  jobsById.get('pwsh-live-1').status = 'stopping'
  assert.deepEqual(await api.rpc({ action: 'activeRooms' }), [created.anchorId])
  jobsById.get('pwsh-live-1').status = 'running'
  // Etag stays unchanged when jobs are unchanged
  assert.equal(await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id, since: v1.etag }), null)

  // 2. Non-consuming output read works and never calls read(); rejects foreign sessionId
  const out = await api.rpc({
    action: 'memberJobOutput', workspaceId: 'ws', roomId: created.id,
    memberId: m1.id, sessionId: m1.sessionId, jobId: 'pwsh-live-1',
  })
  assert.match(out.text, /VoxCPM2 generating/)
  assert.equal(consumingReadCalled, 0)
  await assert.rejects(api.rpc({
    action: 'memberJobOutput', workspaceId: 'ws', roomId: created.id,
    memberId: m1.id, sessionId: 'other-session-id', jobId: 'pwsh-foreign',
  }), /不属于指定群成员/)

  // 3. Kill updates job status and invalidates etag automatically
  const killed = await api.rpc({
    action: 'memberJobKill', workspaceId: 'ws', roomId: created.id,
    memberId: m1.id, sessionId: m1.sessionId, jobId: 'pwsh-live-1',
  })
  assert.equal(killed.outcome, 'requested')
  assert.equal(killed.room.memberJobs.find(x => x.id === 'pwsh-live-1').status, 'killed')
  const v2 = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id, since: v1.etag })
  assert.ok(v2)
  assert.equal(v2.memberJobs.find(x => x.id === 'pwsh-live-1').status, 'killed')
  assert.deepEqual((await api.rpc({ action: 'roomIndex' })).active, [])
})
