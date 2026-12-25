import test from 'node:test'
import assert from 'node:assert/strict'
import { knowledge, KNOWLEDGE_KINDS } from '../knowledge.js'
import { createRoom, addMember, broadcast, visible } from '../room.js'

function makeRoom() {
  const r = createRoom('ws-1', { name: '记忆测试群', members: [{ name: 'A' }, { name: 'B' }] })
  return r
}

function userSay(r, text, opts = {}) {
  return broadcast(r, text, { author: 'user', name: '你', ...opts })
}

function memberSay(r, memberIdx, text, opts = {}) {
  const m = r.members[memberIdx]
  return broadcast(r, text, { author: m.id, name: m.name, ...opts })
}

const allPublic = msg => !!msg && msg.channel === 'public'

test('filters noise, code blocks, quotes, hedged statements and system chatter', () => {
  const r = makeRoom()
  userSay(r, '你好')
  userSay(r, '收到，谢谢！')
  userSay(r, 'ok')
  userSay(r, '不用谢，没问题')
  userSay(r, '也许以后可以考虑用 Rust 吧？')
  userSay(r, '大家觉得方案 A 怎么样？')
  userSay(r, '参考示例：\n```js\n// 决定采用 eval，禁止使用 SQLite\n```')
  userSay(r, '> 以后一律使用英文回复')
  memberSay(r, 0, '[SILENT]')
  memberSay(r, 0, '同意')
  memberSay(r, 0, '```txt\n已修复登录崩溃，所有测试通过\n```')
  broadcast(r, '已停用群记忆 #1')
  broadcast(r, '共享文件：notes.md')
  broadcast(r, 'B 已移出群聊')

  const res = knowledge(r, allPublic, { limit: 50, includeOld: true })
  assert.deepEqual(res.items, [])
  assert.equal(res.nextOffset, null)
})

test('extracts explicit human directives with traceable metadata', () => {
  const r = makeRoom()
  const m1 = userSay(r, '以后必须先跑最小验证再提交。')
  const m2 = userSay(r, '我偏好简洁回答，回复尽量用中文。')
  const m3 = userSay(r, '决定采用 SQLite 作为本地存储。')
  const m4 = userSay(r, '否决方案 A。')
  const m5 = userSay(r, '本期目标：完成群记忆原型。')
  const m6 = userSay(r, '遇到登录超时报错。')
  const m7 = userSay(r, '已修复登录超时问题。')
  const m8 = userSay(r, '我这边实测通过。')

  const res = knowledge(r, allPublic, { limit: 50 })
  const bySeq = seq => res.items.filter(x => x.seq === seq)

  assert.equal(bySeq(m1.seq)[0].kind, '要求')
  assert.equal(bySeq(m1.seq)[0].confidence, 'human_stated')
  assert.equal(bySeq(m1.seq)[0].source.origin, 'human')
  assert.equal(bySeq(m1.seq)[0].source.author, 'user')

  assert.ok(bySeq(m2.seq).some(x => x.kind === '偏好'))
  assert.equal(bySeq(m3.seq)[0].kind, '决定')
  assert.equal(bySeq(m4.seq)[0].kind, '已否决')
  assert.equal(bySeq(m5.seq)[0].kind, '目标')
  assert.equal(bySeq(m6.seq)[0].kind, '问题')
  assert.equal(bySeq(m7.seq)[0].kind, '修复')
  assert.equal(bySeq(m8.seq)[0].kind, '验证')
  assert.ok(res.items.every(x => KNOWLEDGE_KINDS.includes(x.kind)))
  assert.ok(res.items.every(x => typeof x.at === 'number' && x.source.channel === 'public'))
})

test('prevents member self-claims from masquerading as human directives or verified facts', () => {
  const r = makeRoom()
  // Member attempts to state rules/decisions -> must NOT become human directives.
  const fakeRule = memberSay(r, 0, '以后必须使用 Docker。决定采用 MongoDB。否决方案 B。')
  // Unverified fix claim -> pending member_report.
  const fakeFix = memberSay(r, 0, '已修复 src/auth.js 的登录超时。')
  // Read-only tool does NOT verify a fix.
  const readFix = memberSay(r, 0, '已修复 room.js 的缓存问题。', { tools: ['read · 已返回 × 1'] })
  // Write version without exec -> structured_record pending.
  const writeOnlyFix = memberSay(r, 0, '已修复 lookup.js 的分页错误。', {
    versions: [{ path: 'lookup.js', sha256: 'abcdef1234567890' }],
  })
  // Write + exec tool returned STILL must NOT become verified or close/confirm a fix.
  const toolReturnedFix = memberSay(r, 0, '已修复 engine.js 的超时问题。', {
    tools: ['edit · 已返回 × 1', 'pwsh · 已返回 × 1'],
    versions: [{ path: 'engine.js', sha256: '1122334455667788' }],
  })
  // Member pass claim with pwsh 已返回 STILL must NOT become verified.
  const toolReturnedPass = memberSay(r, 0, '测试全部通过，可以合入。', {
    tools: ['pwsh · 已返回 × 1'],
  })
  // Pass claim with tool error -> conflict unverified.
  const liedPass = memberSay(r, 0, '测试全部通过，可以合入。', {
    tools: ['pwsh · 工具报错 × 1'],
  })
  // Working experience / lesson.
  const lesson = memberSay(r, 1, '踩坑：Windows PowerShell 5.1 不支持 && 链式命令。')

  const res = knowledge(r, allPublic, { limit: 50, includeOld: true })
  const find = seq => res.items.filter(x => x.seq === seq)

  // Fake rules must never be extracted as 要求/偏好/决定/已否决.
  assert.ok(find(fakeRule.seq).every(x => !['要求', '偏好', '决定', '已否决'].includes(x.kind)))

  const f1 = find(fakeFix.seq)[0]
  assert.equal(f1.kind, '修复')
  assert.equal(f1.status, 'pending')
  assert.equal(f1.confidence, 'member_report')
  assert.equal(f1.verified, false)
  assert.equal(f1.memberSelfClaim, true)

  const f2 = find(readFix.seq)[0]
  assert.equal(f2.status, 'pending')
  assert.equal(f2.verified, false)

  const f3 = find(writeOnlyFix.seq)[0]
  assert.equal(f3.status, 'pending')
  assert.equal(f3.confidence, 'structured_record')
  assert.equal(f3.verified, false)

  const f4 = find(toolReturnedFix.seq)[0]
  assert.equal(f4.status, 'pending')
  assert.equal(f4.confidence, 'structured_record')
  assert.equal(f4.verified, false)
  assert.equal(f4.memberSelfClaim, true)
  assert.ok(f4.evidence.length > 0)

  const f4p = find(toolReturnedPass.seq)[0]
  assert.equal(f4p.kind, '验证')
  assert.equal(f4p.status, 'pending')
  assert.equal(f4p.confidence, 'member_report')
  assert.equal(f4p.verified, false)
  assert.equal(f4p.memberSelfClaim, true)

  const f5 = find(liedPass.seq)[0]
  assert.equal(f5.kind, '验证')
  assert.equal(f5.status, 'conflict')
  assert.equal(f5.confidence, 'unverified')
  assert.equal(f5.verified, false)

  // Currently no record may emit verified: true without independent structured verification evidence.
  assert.ok(res.items.every(x => x.verified === false && x.confidence !== 'verified'))

  const l = find(lesson.seq)[0]
  assert.equal(l.kind, '经验')
  assert.equal(l.confidence, 'member_report')
})

test('handles superseding, conflicts, and includeOld accurately', () => {
  const r = makeRoom()
  const d1 = userSay(r, '决定用方案 A。')
  const d2 = userSay(r, '决定改用方案 B。')
  const p1 = userSay(r, '回复尽量用英文。')
  const p2 = userSay(r, '以后回复一律用中文。')
  const s1 = userSay(r, '决定采用 SQLite。')
  const s2 = userSay(r, '否决 SQLite。')
  const c1 = userSay(r, '必须使用 Redis。')
  const c2 = userSay(r, '禁止使用 Redis。')
  const dup1 = userSay(r, '以后必须保留审计日志。')
  const dup2 = userSay(r, '以后必须保留审计日志。')
  const issue = memberSay(r, 0, '发现 api.js 超时异常。')
  const unverifiedFix = memberSay(r, 1, '已修复 api.js 超时异常。')

  const openOnly = knowledge(r, allPublic, { limit: 50, includeOld: false })
  const all = knowledge(r, allPublic, { limit: 50, includeOld: true })
  const get = (list, seq) => list.items.find(x => x.seq === seq)

  // Superseded entries hidden when includeOld=false, visible with supersededBy when includeOld=true.
  assert.equal(get(openOnly, d1.seq), undefined)
  assert.equal(get(all, d1.seq).status, 'superseded')
  assert.equal(get(all, d1.seq).supersededBy, d2.seq)
  assert.equal(get(openOnly, d2.seq).status, 'active')

  assert.equal(get(all, p1.seq).status, 'superseded')
  assert.equal(get(all, p1.seq).supersededBy, p2.seq)
  assert.equal(get(openOnly, p2.seq).status, 'active')

  assert.equal(get(all, s1.seq).status, 'superseded')
  assert.equal(get(all, s1.seq).supersededBy, s2.seq)
  assert.equal(get(openOnly, s2.seq).status, 'active')

  // Contradictory requirements without override cue stay conflict and visible.
  assert.equal(get(openOnly, c1.seq).status, 'conflict')
  assert.equal(get(openOnly, c2.seq).status, 'conflict')
  assert.deepEqual(get(openOnly, c1.seq).conflictsWith, [c2.seq])
  assert.deepEqual(get(openOnly, c2.seq).conflictsWith, [c1.seq])

  // Duplicate collapse.
  assert.equal(get(all, dup1.seq).status, 'superseded')
  assert.equal(get(all, dup1.seq).supersededBy, dup2.seq)

  // Unverified fix must NOT close an open issue.
  assert.equal(get(openOnly, issue.seq).status, 'active')
  assert.equal(get(openOnly, unverifiedFix.seq).status, 'pending')

  // Tool-returned fix (edit + node 已返回 + versions) must STILL NOT close an open issue or become verified.
  const toolReturnedFix = memberSay(r, 1, '已修复 api.js 超时异常。', {
    tools: ['edit · 已返回 × 1', 'node · 已返回 × 1'],
    versions: [{ path: 'api.js', sha256: 'deadbeef12345678' }],
  })
  const afterToolFix = knowledge(r, allPublic, { limit: 50, includeOld: true })
  assert.equal(get(afterToolFix, issue.seq).status, 'active')
  assert.equal(get(afterToolFix, toolReturnedFix.seq).status, 'pending')
  assert.equal(get(afterToolFix, toolReturnedFix.seq).confidence, 'structured_record')
  assert.equal(get(afterToolFix, toolReturnedFix.seq).verified, false)

  // Explicit human confirmation upgrades fix to human_confirmed and supersedes the open issue.
  r.knowledgeReview = { [toolReturnedFix.seq]: { status: 'confirmed' } }
  const afterHumanConfirm = knowledge(r, allPublic, { limit: 50, includeOld: true })
  assert.equal(get(afterHumanConfirm, issue.seq).status, 'superseded')
  assert.equal(get(afterHumanConfirm, issue.seq).supersededBy, toolReturnedFix.seq)
  assert.equal(get(afterHumanConfirm, toolReturnedFix.seq).status, 'active')
  assert.equal(get(afterHumanConfirm, toolReturnedFix.seq).confidence, 'human_confirmed')
  assert.equal(get(afterHumanConfirm, toolReturnedFix.seq).verified, false)
})

test('extracts structured records: memory, goal, revisions, outcomes, and peer reviews', () => {
  const r = makeRoom()
  const srcHuman = userSay(r, 'v0.2.4 不引入外部意图识别模型。')
  const memBroadcast = broadcast(r, '群记忆（决定，来源 #1）：v0.2.4 不引入外部意图识别模型', { memoryKind: '决定', sourceSeq: srcHuman.seq })
  r.memory = [{ id: 'mem-1', seq: memBroadcast.seq, source: srcHuman.seq, kind: '决定', text: 'v0.2.4 不引入外部意图识别模型', at: Date.now() }]

  const srcMember = memberSay(r, 0, '建议缓存解析结果。')
  const memByMember = broadcast(r, '群记忆（决定，来源 #3，由 A 记入）：缓存解析结果', { memoryKind: '决定', sourceSeq: srcMember.seq })
  r.memory.push({ id: 'mem-2', seq: memByMember.seq, source: srcMember.seq, kind: '决定', text: '缓存解析结果', at: Date.now() })

  const g1Msg = broadcast(r, '群目标已更新 · 第 1 版', { goalRevision: 1 })
  const g2Msg = broadcast(r, '群目标已更新 · 第 2 版', { goalRevision: 2 })
  r.goalHistory = [{ revision: 1, seq: g1Msg.seq, objective: '完成旧目标', status: 'active', refs: [srcHuman.seq] }]
  r.goal = { revision: 2, seq: g2Msg.seq, objective: '完成新目标', status: 'active', refs: [srcHuman.seq] }

  const rev1Msg = memberSay(r, 0, '候选版本：方案X\n第一版设计')
  const rev2Msg = memberSay(r, 1, '候选版本：方案X\n第二版设计')
  r.revisions = [
    { id: 'rev-1', seq: rev1Msg.seq, title: '方案X', text: '第一版设计', author: r.members[0].id },
    { id: 'rev-2', seq: rev2Msg.seq, title: '方案X', text: '第二版设计', author: r.members[1].id, base: 'rev-1' },
  ]
  r.adopted = 'rev-2'

  const outMsg = memberSay(r, 0, '提交「测试报告」：运行通过', { tools: ['node · 已返回 × 1'] })
  r.outcomes = [{ id: 'out-1', seq: outMsg.seq, label: '测试报告', text: '运行通过', author: r.members[0].id }]

  const revwPass = memberSay(r, 1, `复查 #${outMsg.seq} · 成员认可：看起来没问题`)
  const revwRework = memberSay(r, 1, `复查 #${rev1Msg.seq} · 要求返工：边界未处理`)
  r.invites = [
    { id: 'inv-1', seq: srcHuman.seq, from: r.members[1].id, to: r.members[0].id, work: 'pass', resultSeq: outMsg.seq, reviewSeq: revwPass.seq, stale: false },
    { id: 'inv-2', seq: srcHuman.seq, from: r.members[1].id, to: r.members[0].id, work: 'rework', resultSeq: rev1Msg.seq, reviewSeq: revwRework.seq, stale: true },
  ]

  const res = knowledge(r, allPublic, { limit: 50, includeOld: true })
  const find = seq => res.items.find(x => x.seq === seq)

  assert.equal(find(memBroadcast.seq).confidence, 'human_confirmed')
  assert.equal(find(memByMember.seq).confidence, 'member_report')
  assert.equal(find(memByMember.seq).status, 'pending')

  assert.equal(find(g1Msg.seq).status, 'superseded')
  assert.equal(find(g1Msg.seq).supersededBy, g2Msg.seq)
  assert.equal(find(g2Msg.seq).status, 'active')

  assert.equal(find(rev1Msg.seq).status, 'superseded')
  assert.equal(find(rev1Msg.seq).supersededBy, rev2Msg.seq)
  assert.equal(find(rev2Msg.seq).adopted, true)
  assert.equal(find(rev2Msg.seq).confidence, 'human_confirmed')

  assert.equal(find(outMsg.seq).kind, '验证')
  assert.equal(find(outMsg.seq).confidence, 'structured_record')
  assert.equal(find(outMsg.seq).status, 'pending')
  assert.equal(find(outMsg.seq).verified, false)

  // Peer pass referencing tool-returned outcome stays structured_record and never verified; rework stale flags conflict.
  assert.equal(find(revwPass.seq).kind, '验证')
  assert.equal(find(revwPass.seq).confidence, 'structured_record')
  assert.equal(find(revwPass.seq).verified, false)
  assert.equal(find(revwRework.seq).status, 'conflict')
  assert.equal(find(revwRework.seq).stale, true)
  assert.ok(res.items.every(x => x.verified === false && x.confidence !== 'verified'))
})

test('never leaks private messages, unapplied messages, or invisible references', () => {
  const r = makeRoom()
  // Private and unapplied messages must never show up even when can() returns true.
  broadcast(r, '决定采用私密方案', { channel: 'private', author: 'user', name: '你' })
  broadcast(r, '以后禁止访问秘密目录', { channel: 'public', author: 'user', name: '你', delivery: { state: 'queued' } })

  // Early hidden message #3, later visible message #4 citing #3, and hidden superseder #6.
  const earlyHidden = userSay(r, '决定采用 SQLite。')
  const memHiddenSrc = broadcast(r, '群记忆（决定，来源 #3）：采用 SQLite', { memoryKind: '决定', sourceSeq: earlyHidden.seq })
  r.memory = [{ id: 'm1', seq: memHiddenSrc.seq, source: earlyHidden.seq, kind: '决定', text: '采用 SQLite', at: Date.now() }]

  const visibleDecision = userSay(r, '决定采用 PostgreSQL。')
  const hiddenSuperseder = userSay(r, '否决 PostgreSQL。')

  const hiddenRev = memberSay(r, 0, '候选版本：隐身方案\n秘密')
  const visRev = memberSay(r, 1, '候选版本：公开方案\n可见')
  r.revisions = [
    { id: 'h-rev', seq: hiddenRev.seq, title: '隐身方案', text: '秘密', author: r.members[0].id },
    { id: 'v-rev', seq: visRev.seq, title: '公开方案', text: '可见', author: r.members[1].id, base: 'h-rev' },
  ]

  const hiddenResult = memberSay(r, 0, '提交「秘密成果」：完成')
  const visReview = memberSay(r, 1, `复查 #${hiddenResult.seq} · 成员认可：通过`)
  r.invites = [{ id: 'inv-h', seq: hiddenResult.seq, from: r.members[1].id, to: r.members[0].id, work: 'pass', resultSeq: hiddenResult.seq, reviewSeq: visReview.seq }]

  // Member C can only see visibleDecision (5), visRev (8), visReview (10).
  const late = addMember(r, { member: { name: 'C' }, history: 'selected', ranges: `${memHiddenSrc.seq},${visibleDecision.seq},${visRev.seq},${visReview.seq}` })
  const canC = msg => visible(late, msg)

  const resC = knowledge(r, canC, { limit: 50, includeOld: true })
  const seqs = resC.items.map(x => x.seq)

  assert.ok(!seqs.includes(1), 'private message leaked')
  assert.ok(!seqs.includes(2), 'unapplied message leaked')
  assert.ok(!seqs.includes(earlyHidden.seq), 'hidden message leaked')
  assert.ok(!seqs.includes(memHiddenSrc.seq), 'memory with hidden source leaked')
  assert.ok(!seqs.includes(hiddenSuperseder.seq), 'hidden superseder leaked')
  assert.ok(!seqs.includes(visReview.seq), 'review of hidden result leaked')

  // Crucial: visibleDecision must stay active (NOT superseded by hidden #6!).
  const vd = resC.items.find(x => x.seq === visibleDecision.seq)
  assert.equal(vd.status, 'active')
  assert.equal(vd.supersededBy, undefined)
  assert.equal(vd.conflictsWith, undefined)

  // Invisible base revision must be omitted.
  const vr = resC.items.find(x => x.seq === visRev.seq)
  assert.equal(vr.base, undefined)

  // Meanwhile an omniscient viewer (allPublic) sees #5 superseded by #6, and still never #1/#2.
  const resAll = knowledge(r, allPublic, { limit: 50, includeOld: true })
  assert.ok(!resAll.items.some(x => x.seq === 1 || x.seq === 2))
  assert.equal(resAll.items.find(x => x.seq === visibleDecision.seq).status, 'superseded')
  assert.equal(resAll.items.find(x => x.seq === visibleDecision.seq).supersededBy, hiddenSuperseder.seq)
})

test('supports r.knowledgeReview confirmation, retirement, and pending overrides', () => {
  const r = makeRoom()
  const m1 = memberSay(r, 0, '已修复 cache.js 内存泄漏。')
  const m2 = userSay(r, '以后必须开启严格模式。')
  const m3 = userSay(r, '我偏好输出 JSON。')

  r.knowledgeReview = {
    [m1.seq]: { status: 'confirmed' },
    [m2.seq]: { status: 'retired' },
    [m3.seq]: { status: 'pending' },
    toString: { status: 'retired' },
    [m1.seq + 99]: { status: 'invalid' },
  }

  const active = knowledge(r, allPublic, { limit: 50, includeOld: false })
  const all = knowledge(r, allPublic, { limit: 50, includeOld: true })

  const r1 = active.items.find(x => x.seq === m1.seq)
  assert.equal(r1.status, 'active')
  assert.equal(r1.confidence, 'human_confirmed')
  assert.equal(r1.review, 'confirmed')

  assert.equal(active.items.find(x => x.seq === m2.seq), undefined)
  const r2 = all.items.find(x => x.seq === m2.seq)
  assert.equal(r2.status, 'retired')
  assert.equal(r2.review, 'retired')

  const r3 = active.items.find(x => x.seq === m3.seq)
  assert.equal(r3.status, 'pending')
  assert.equal(r3.review, 'pending')
})

test('supports query, kind aliases, pagination, and empty/default args without mutating room', () => {
  const r = makeRoom()
  for (let i = 1; i <= 15; i++) {
    userSay(r, `决定采用组件 Mod${i} 用于第 ${i} 模块。`)
  }
  const snapshotKeys = Object.keys(r).sort()

  const p1 = knowledge(r, allPublic)
  assert.equal(p1.items.length, 12)
  assert.equal(p1.nextOffset, 12)

  const p2 = knowledge(r, allPublic, { offset: p1.nextOffset })
  assert.equal(p2.items.length, 3)
  assert.equal(p2.nextOffset, null)

  const filtered = knowledge(r, allPublic, { kind: 'decision', query: 'Mod12' })
  assert.equal(filtered.items.length, 1)
  assert.match(filtered.items[0].text, /Mod12/)

  const unknown = knowledge(r, allPublic, { kind: 'nonexistent' })
  assert.deepEqual(unknown, { items: [], nextOffset: null })

  assert.deepEqual(knowledge({}, allPublic), { items: [], nextOffset: null })
  assert.deepEqual(Object.keys(r).sort(), snapshotKeys)
})

test('handles long history efficiently with incremental caching and cache invalidation', () => {
  const r = makeRoom()
  const total = 10000
  for (let i = 0; i < total; i++) {
    if (i % 500 === 10) {
      userSay(r, `决定采用服务 Svc${i} 处理批任务。`)
    } else if (i % 500 === 200) {
      memberSay(r, 0, `踩坑：任务 ${i} 在并发过高时容易触发限流。`)
    } else {
      memberSay(r, i % 2, i % 3 === 0 ? '收到' : '好的，继续关注后续进展。')
    }
  }

  const t0 = performance.now()
  const first = knowledge(r, allPublic, { limit: 10 })
  const firstMs = performance.now() - t0

  const t1 = performance.now()
  const second = knowledge(r, allPublic, { limit: 10, offset: 10 })
  const secondMs = performance.now() - t1

  assert.equal(first.items.length, 10)
  assert.equal(second.items.length, 10)
  assert.ok(first.nextOffset === 10)
  assert.ok(firstMs < 1000, `initial scan too slow: ${firstMs.toFixed(1)}ms`)
  assert.ok(secondMs < 100, `cached query too slow: ${secondMs.toFixed(1)}ms`)

  // Incremental append reflects immediately.
  const added = userSay(r, '以后必须开启增量索引检查。')
  const afterAppend = knowledge(r, allPublic, { limit: 5 })
  assert.equal(afterAppend.items[0].seq, added.seq)
  assert.equal(afterAppend.items[0].kind, '要求')

  // Replacing messages array invalidates cache cleanly.
  r.messages = [broadcast(r, '以后禁止使用旧缓存。', { author: 'user', name: '你' })]
  r.messages[0].seq = 1
  const afterReplace = knowledge(r, allPublic, { limit: 10 })
  assert.equal(afterReplace.items.length, 1)
  assert.equal(afterReplace.items[0].seq, 1)
})
