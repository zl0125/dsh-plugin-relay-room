import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoom, broadcast, visible, addMember } from '../room.js'
import { recall, briefing } from '../recall.js'

function makeBaseRoom() {
  const r = createRoom('ws-1', {
    name: 'recall-room',
    members: [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Cara' }],
  })
  return r
}

const msg = (r, text, opts = {}) => broadcast(r, text, opts)

test('recall matches Chinese/English keywords, exact phrases, identifiers, and bilingual aliases with ranking', () => {
  const r = makeBaseRoom()
  const [alice, bob] = r.members
  msg(r, '今天天气不错，大家随便聊聊午饭吃什么。', { author: bob.id, name: bob.name })
  msg(r, '我们可以在 auth_token 校验逻辑里加上权限检查。', { author: alice.id, name: alice.name })
  msg(r, 'Exact phrase: "cache warmup strategy" reduces cold-start latency.', { author: bob.id, name: bob.name })
  msg(r, '关于权限隔离与访问控制的实现细节', { author: alice.id, name: alice.name })
  msg(r, '只是顺便提到 auth 这个词一次。', { author: bob.id, name: bob.name })
  msg(r, '缓存预热策略已写入设计文档。', { author: alice.id, name: alice.name })

  const can = x => visible(alice, x)

  // English query hits both exact keyword and Chinese alias (permission -> 权限 / 访问控制)
  const authHits = recall(r, alice, can, 'permission auth_token', { limit: 6 })
  assert.ok(authHits.length >= 2)
  assert.equal(authHits[0].seq, 2)
  assert.ok(authHits[0].reasons.includes('keyword'))
  assert.ok(authHits.some(h => h.seq === 4 && h.reasons.includes('alias')))
  assert.ok(!authHits.some(h => h.seq === 1))

  // Quoted exact phrase outranks alias-only match
  const cacheHits = recall(r, alice, can, '"cache warmup strategy"', { limit: 6 })
  assert.equal(cacheHits[0].seq, 3)
  assert.ok(cacheHits[0].reasons.includes('phrase'))
  assert.ok(cacheHits.some(h => h.seq === 6 && h.reasons.includes('alias')))

  // Chinese query hits English alias
  const zhHits = recall(r, alice, can, '缓存预热', { limit: 6 })
  assert.ok(zhHits.some(h => h.seq === 6))
  assert.ok(zhHits.some(h => h.seq === 3 && h.reasons.includes('alias')))

  // Short ASCII word-boundary check: "api" should not match "capital"
  msg(r, 'capital letters look nicer in headings', { author: bob.id, name: bob.name })
  const apiHits = recall(r, alice, can, 'api', { limit: 6 })
  assert.ok(!apiHits.some(h => h.seq === 7))
})

test('recall retains far-away human requirements, supports #seq refs, and respects exclude & empty queries', () => {
  const r = makeBaseRoom()
  const [alice] = r.members

  const reqMsg = msg(r, '务必遵守：所有数据库迁移必须先备份并禁止直接删除旧表字段。', { author: 'user', name: '你' })
  // Push 220 noisy messages after the early requirement
  for (let i = 0; i < 220; i++) {
    msg(r, `日常讨论第 ${i} 条：界面按钮颜色、间距与排版微调建议。`, { author: alice.id, name: alice.name })
  }
  const lateMention = msg(r, '顺便提一下数据库字段命名规范。', { author: alice.id, name: alice.name })

  const can = x => visible(alice, x)
  const hits = recall(r, alice, can, '数据库迁移 要求', { limit: 6 })
  assert.ok(hits.length >= 1)
  assert.equal(hits[0].seq, reqMsg.seq)
  assert.ok(hits[0].reasons.includes('human_requirement'))
  assert.equal(hits[0].evidence.humanRequirement, true)
  assert.equal(hits[0].source.type, 'human')
  assert.match(hits[0].reason, /远期人类要求/)
  assert.ok(hits.some(h => h.seq === lateMention.seq))

  // Explicit #seq and 第N条 references
  const bySeq = recall(r, alice, can, `参考 #${reqMsg.seq}`, { limit: 3 })
  assert.equal(bySeq[0].seq, reqMsg.seq)
  assert.ok(bySeq[0].reasons.includes('seq_ref'))

  const byZhSeq = recall(r, alice, can, `请核对第${lateMention.seq}条`, { limit: 3 })
  assert.equal(byZhSeq[0].seq, lateMention.seq)

  // Exclude skips already-delivered seqs
  const excluded = recall(r, alice, can, '数据库迁移 要求', { limit: 6, exclude: [reqMsg.seq] })
  assert.ok(!excluded.some(h => h.seq === reqMsg.seq))

  // Empty & stopword-only queries return []
  assert.deepEqual(recall(r, alice, can, ''), [])
  assert.deepEqual(recall(r, alice, can, '   the and of 的 了  '), [])
  assert.deepEqual(recall(r, alice, can, '数据库', { limit: 0 }), [])
  // Fail-closed when `can` is missing
  assert.deepEqual(recall(r, alice, null, '数据库'), [])
})

test('recall expands linked references, version/outcome chains, and deduplicates near-duplicates safely', () => {
  const r = makeBaseRoom()
  const [alice, bob] = r.members

  const baseReq = msg(r, '禁止修改公共协议字段兼容性。', { author: 'user', name: '你' })
  const v1 = msg(r, '候选版本：protocol-v1\n初版协议校验设计', { author: alice.id, name: alice.name })
  const v2 = msg(r, '候选版本：protocol-v2\n改进后的协议校验方案，保持兼容。', { author: bob.id, name: bob.name, replyTo: baseReq.seq })
  const v2Dup = msg(r, '候选版本：protocol-v2\n改进后的协议校验方案，保持兼容！', { author: bob.id, name: bob.name })
  const taskMsg = msg(r, '@Bob 请实现 protocol-v2 校验测试并提交成果', { author: alice.id, name: alice.name })
  const outMsg = msg(r, '提交「protocol-check」：已完成兼容校验脚本并通过验证。', { author: bob.id, name: bob.name, sourceSeq: v2.seq })

  r.revisions.push(
    { id: 'rev-1', seq: v1.seq, title: 'protocol-v1', text: '初版', author: alice.id, base: null },
    { id: 'rev-2', seq: v2.seq, title: 'protocol-v2', text: '改进', author: bob.id, base: 'rev-1' },
  )
  r.adopted = 'rev-2'
  r.invites.push({
    id: 'inv-1', action: 'delegate', from: alice.id, to: bob.id,
    seq: taskMsg.seq, question: '实现 protocol-v2 校验测试', work: 'submitted',
    resultSeq: outMsg.seq, stale: true,
  })
  r.outcomes.push({ id: 'out-1', seq: outMsg.seq, label: 'protocol-check', text: '脚本已验证', author: bob.id, workId: 'inv-1' })

  const can = x => visible(alice, x)
  const hits = recall(r, alice, can, 'protocol-v2 协议 校验 采纳', { limit: 6 })
  const hitV2 = hits.find(h => h.seq === v2.seq)
  assert.ok(hitV2)
  assert.equal(hitV2.evidence.revision.id, 'rev-2')
  assert.equal(hitV2.evidence.revision.adopted, true)
  assert.equal(hitV2.evidence.revision.baseSeq, v1.seq)
  assert.equal(hitV2.evidence.replyTo, baseReq.seq)
  assert.ok(hitV2.duplicateCount >= 1)
  assert.ok(!hits.some(h => h.seq === v2Dup.seq))

  // Linked base revision / requirement / outcome chain should be surfaced
  assert.ok(hits.some(h => h.seq === baseReq.seq))
  const hitOut = hits.find(h => h.seq === outMsg.seq)
  assert.ok(hitOut)
  assert.equal(hitOut.evidence.outcome.status, 'submitted')
  assert.equal(hitOut.evidence.outcome.stale, true)
  assert.ok(hitOut.reasons.includes('stale'))

  // Cyclic replyTo / base pointers must terminate cleanly
  v1.replyTo = v2.seq
  r.revisions[0].base = 'rev-2'
  const cyclicHits = recall(r, alice, can, 'protocol-v2', { limit: 6 })
  assert.ok(cyclicHits.length > 0)
})

test('recall strictly filters invisible messages, references, files, memory, revisions, outcomes, and goals', () => {
  const r = makeBaseRoom()
  const [alice, bob] = r.members

  const secret = msg(r, '绝密内容：secret-token-xyz 与旧版权限漏洞', { author: 'user', name: '你' })
  const secretFileMsg = msg(r, '私密附件消息', { author: bob.id, name: bob.name, channel: 'private' })
  r.files.push({ id: 'f-secret', name: 'secret-audit.md', bytes: 10, seq: secretFileMsg.seq, sha256: 'deadbeef' })
  const pubFileMsg = msg(r, '公开附件消息', { author: bob.id, name: bob.name })
  r.files.push({ id: 'f-pub', name: 'public-spec.md', bytes: 20, seq: pubFileMsg.seq, sha256: 'cafebabe' })

  const secretRevMsg = msg(r, '候选版本：secret-rev\n权限修复草案', { author: bob.id, name: bob.name, channel: 'private' })
  const pubRevMsg = msg(r, '候选版本：public-rev\n权限修复方案', { author: alice.id, name: alice.name, replyTo: secret.seq, sourceSeq: secret.seq, fileIds: ['f-secret', 'f-pub'] })
  r.revisions.push(
    { id: 'rev-secret', seq: secretRevMsg.seq, title: 'secret-rev', text: 'hidden', author: bob.id, base: null },
    { id: 'rev-pub', seq: pubRevMsg.seq, title: 'public-rev', text: 'visible', author: alice.id, base: 'rev-secret' },
  )
  r.adopted = 'rev-secret'

  const pubNextRevMsg = msg(r, '候选版本：later-secret-rev', { author: bob.id, name: bob.name, channel: 'private' })
  r.revisions.push({ id: 'rev-later', seq: pubNextRevMsg.seq, title: 'later-secret-rev', text: 'hidden', author: bob.id, base: 'rev-pub' })

  const memAnnounce = msg(r, '群记忆（决定，来源 #1）：secret-token 决定', { memoryKind: '决定', sourceSeq: secret.seq })
  r.memory = [{ id: 'mem-1', seq: memAnnounce.seq, source: secret.seq, kind: '决定', text: 'secret-token 决定', at: Date.now() }]

  const secretTask = msg(r, '秘密委派', { author: bob.id, name: bob.name, channel: 'private' })
  const pubOutcome = msg(r, '提交「auth-patch」：权限补丁已完成。', { author: alice.id, name: alice.name })
  r.invites.push({ id: 'inv-secret', action: 'delegate', from: bob.id, to: alice.id, seq: secretTask.seq, question: 'secret', work: 'submitted', resultSeq: pubOutcome.seq, stale: true })
  r.outcomes.push({ id: 'out-pub', seq: pubOutcome.seq, label: 'auth-patch', text: 'ok', author: alice.id, workId: 'inv-secret' })

  // Late-joining member Cara only sees seq >= pubFileMsg.seq (cannot see secret #1, secretFileMsg #2, secretRevMsg #4)
  const hiddenSet = new Set([secret.seq, secretFileMsg.seq, secretRevMsg.seq, pubNextRevMsg.seq, secretTask.seq])
  const can = x => x && x.channel === 'public' && !hiddenSet.has(x.seq)

  const hits = recall(r, bob, can, '权限 public-rev auth-patch secret-token', { limit: 10 })
  const serialized = JSON.stringify(hits)
  assert.doesNotMatch(serialized, /secret-token-xyz|secret-audit\.md|secret-rev|later-secret-rev|rev-secret|inv-secret/)
  for (const seq of hiddenSet) assert.ok(!hits.some(h => h.seq === seq))

  const revHit = hits.find(h => h.seq === pubRevMsg.seq)
  assert.ok(revHit)
  assert.equal(revHit.evidence.replyTo, undefined)
  assert.equal(revHit.evidence.sourceSeq, undefined)
  assert.equal(revHit.evidence.revision.baseSeq, undefined)
  assert.equal(revHit.evidence.revision.supersededBySeq, undefined)
  assert.equal(revHit.evidence.revision.adopted, false)
  assert.deepEqual(revHit.evidence.files.map(f => f.name), ['public-spec.md'])

  // Memory entry with invisible source must NOT be tagged as memory
  const memHit = hits.find(h => h.seq === memAnnounce.seq)
  if (memHit) assert.equal(memHit.evidence?.memoryKind, undefined)

  // Outcome pointing to invisible invite must NOT leak workId/status/stale
  const outHit = hits.find(h => h.seq === pubOutcome.seq)
  assert.ok(outHit)
  assert.equal(outHit.evidence.outcome.workId, undefined)
  assert.equal(outHit.evidence.outcome.status, undefined)
  assert.equal(outHit.evidence.work, undefined)
})

test('briefing returns compact stats, keySeqs, member todos, and obeys after/cut/can/goalFrom boundaries', () => {
  const r = makeBaseRoom()
  const [alice, bob, cara] = r.members

  // Before offline window (seq 1..2)
  msg(r, '旧消息：开始讨论', { author: 'user', name: '你' })
  const aliceOld = msg(r, 'Alice 的早期方案', { author: alice.id, name: alice.name })
  // Pending work assigned before offline window
  r.invites.push({
    id: 'inv-old', action: 'delegate', from: bob.id, to: alice.id,
    seq: aliceOld.seq, question: '请补齐旧任务', work: 'assigned',
  })

  // Offline window (seq 3..13)
  const reqNew = msg(r, '请务必保持接口向后兼容，不要删旧参数。', { author: 'user', name: '你' }) // 3
  const goalMsg = msg(r, '群目标已更新 · 第 2 版', { goalRevision: 2 }) // 4
  r.goal = { revision: 2, seq: goalMsg.seq, objective: 'v2 goal', requirements: '', criteria: '', strategy: 'discussion', status: 'active', refs: [reqNew.seq], files: [], reports: [], at: Date.now() }
  const noticeMsg = msg(r, 'Bob 更新了群公告：本周冻结依赖升级') // 5
  const revMsg = msg(r, '候选版本：api-v2\n兼容方案', { author: bob.id, name: bob.name }) // 6
  r.revisions.push({ id: 'rev-a2', seq: revMsg.seq, title: 'api-v2', text: 'ok', author: bob.id, base: null })
  r.adopted = 'rev-a2'
  const outMsg = msg(r, '提交「bench」：基准测试完成', { author: cara.id, name: cara.name }) // 7
  r.outcomes.push({ id: 'out-b', seq: outMsg.seq, label: 'bench', text: 'done', author: cara.id, workId: 'inv-done' })
  const reviewPassMsg = msg(r, '复查 #7 · 成员认可：通过', { author: alice.id, name: alice.name }) // 8
  r.invites.push({
    id: 'inv-done', action: 'delegate', from: alice.id, to: cara.id,
    seq: 3, question: '跑基准', work: 'pass', resultSeq: outMsg.seq, reviewSeq: reviewPassMsg.seq,
  })
  const staleRes = msg(r, '提交「old-patch」：旧补丁', { author: bob.id, name: bob.name }) // 9
  r.invites.push({
    id: 'inv-stale', action: 'delegate', from: bob.id, to: alice.id,
    seq: 6, question: '复核旧补丁', work: 'submitted', resultSeq: staleRes.seq, stale: true,
  })
  const mentionMsg = msg(r, '@Alice 请确认兼容边界', { author: bob.id, name: bob.name }) // 10
  const replyMsg = msg(r, '我同意这个方案', { author: cara.id, name: cara.name, replyTo: aliceOld.seq }) // 11
  const fileMsg = msg(r, '上传了报告', { author: bob.id, name: bob.name }) // 12
  r.files.push({ id: 'f-1', name: 'report.md', bytes: 100, seq: fileMsg.seq, sha256: 'abc' })
  const memMsg = msg(r, '群记忆（决定，来源 #3）：保持兼容', { memoryKind: '决定', sourceSeq: reqNew.seq }) // 13
  r.memory = [{ id: 'm-1', seq: memMsg.seq, source: reqNew.seq, kind: '决定', text: '保持兼容', at: Date.now() }]
  r.pins.push(reqNew.seq)
  r.waits.push({ id: 'w-1', memberId: bob.id, target: alice.id, label: 'final-spec', status: 'waiting', after: 12, at: Date.now() })
  // Duplicate inbox mention should not duplicate todo for seq 10
  r.inboxes[alice.id] = [{ id: 'ib-1', kind: 'member_mention', seq: mentionMsg.seq, from: bob.id, text: '@Alice ...' }]

  // Beyond cut (seq 14..15) — must NEVER leak into briefing(..., 2, 13)
  const futureRev = msg(r, '候选版本：future-v3', { author: bob.id, name: bob.name }) // 14
  r.revisions.push({ id: 'rev-f3', seq: futureRev.seq, title: 'future-v3', text: 'hidden', author: bob.id, base: 'rev-a2' })
  const futureMsg = msg(r, '@Alice 未来消息', { author: 'user', name: '你' }) // 15

  // Add an invite whose reviewSeq is above cut (14) — must be hidden when cut = 13
  r.invites.push({
    id: 'inv-future-review', action: 'delegate', from: bob.id, to: alice.id,
    seq: reqNew.seq, question: 'future review hidden', work: 'rework', reviewSeq: futureRev.seq,
  })

  const can = x => visible(alice, x, 13)
  const b = briefing(r, alice, can, 2, 13)

  assert.equal(b.after, 2)
  assert.equal(b.cut, 13)
  assert.equal(b.hasUpdates, true)
  assert.equal(b.counts.total, 11)
  assert.deepEqual(b.keySeqs.human, [reqNew.seq])
  assert.deepEqual(b.keySeqs.humanRequirements, [reqNew.seq])
  assert.deepEqual(b.keySeqs.goals, [goalMsg.seq])
  assert.deepEqual(b.keySeqs.notices, [noticeMsg.seq])
  assert.deepEqual(b.keySeqs.memory, [memMsg.seq])
  assert.deepEqual(b.keySeqs.revisions, [revMsg.seq])
  assert.deepEqual(b.keySeqs.adopted, [revMsg.seq])
  assert.deepEqual(b.keySeqs.outcomes, [outMsg.seq])
  assert.ok(b.keySeqs.completed.includes(reviewPassMsg.seq))
  assert.deepEqual(b.keySeqs.stale, [staleRes.seq])
  assert.deepEqual(b.keySeqs.files, [fileMsg.seq])
  assert.deepEqual(b.keySeqs.pinned, [reqNew.seq])
  assert.equal(b.goal.revision, 2)
  assert.equal(b.goal.changed, true)
  assert.equal(b.adopted.seq, revMsg.seq)
  assert.match(b.summary, /新增 11 条/)

  // Todo checks: old assigned delegate, stale item, mention (deduped), reply, wait_target
  const kinds = b.todos.map(t => `${t.kind}:${t.seq ?? t.label}`)
  assert.ok(kinds.includes(`delegate:${aliceOld.seq}`))
  assert.ok(kinds.includes(`stale:${staleRes.seq}`))
  assert.ok(kinds.includes(`mention:${mentionMsg.seq}`))
  assert.equal(b.todos.filter(t => t.seq === mentionMsg.seq).length, 1)
  assert.ok(kinds.includes(`reply:${replyMsg.seq}`))
  assert.ok(kinds.includes('wait_target:final-spec'))
  // Future items beyond cut must not appear anywhere
  const serialized = JSON.stringify(b)
  assert.doesNotMatch(serialized, /future-v3|未来消息|future review hidden/)
  assert.ok(!b.todos.some(t => t.seq === futureMsg.seq))

  // Member with goalFrom > goal.revision must not see goal announcement
  alice.goalFrom = 5
  const bNoGoal = briefing(r, alice, can, 2, 13)
  assert.equal(bNoGoal.counts.goals, 0)
  assert.equal(bNoGoal.goal, null)

  // Removed member gets empty briefing
  alice.removed = true
  const bRemoved = briefing(r, alice, can, 2, 13)
  assert.equal(bRemoved.hasUpdates, false)
  assert.equal(bRemoved.counts.total, 0)
  assert.deepEqual(bRemoved.todos, [])

  // No new messages & no todos -> clean summary
  addMember(r, { member: { name: 'Dan' } })
  const dan = r.members.at(-1)
  const bEmpty = briefing(r, dan, x => visible(dan, x), r.messages.length, r.messages.length)
  assert.equal(bEmpty.hasUpdates, false)
  assert.equal(bEmpty.summary, '无新增可见消息')
})

test('recall enforces capacity limits and stays fast on 6000 messages while retaining early anchors', () => {
  const r = makeBaseRoom()
  const [alice] = r.members
  const earlyReq = msg(r, '务必保留：生产环境禁止关闭 sandbox 隔离。', { author: 'user', name: '你' })
  for (let i = 0; i < 5999; i++) {
    msg(r, `批量日志 #${i}：常规构建与样式检查已完成。`, { author: alice.id, name: alice.name })
  }
  const can = x => visible(alice, x)
  const t0 = performance.now()
  const hits = recall(r, alice, can, 'sandbox 隔离', { limit: 99 })
  const elapsed = performance.now() - t0

  assert.ok(elapsed < 1000, `expected fast recall on 6000 msgs, got ${elapsed.toFixed(1)}ms`)
  assert.ok(hits.length >= 1 && hits.length <= 30)
  assert.equal(hits[0].seq, earlyReq.seq)
  const totalExcerpt = hits.reduce((sum, h) => sum + h.excerpt.length, 0)
  assert.ok(totalExcerpt <= 2400)
})
