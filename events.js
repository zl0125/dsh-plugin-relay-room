// Event-driven inbox, watch, wait, claim, and cycle detection primitives for Relay Room v0.2.0.
import { randomUUID as uuid } from 'node:crypto'
import { check, member, number, resolve, str, visible, extractMemberMentions } from './room.js'

export const WATCH_KINDS = ['discussion', 'member', 'reply', 'batch', 'revision', 'file', 'outcome', 'review', 'user']

export function ensureEventState(r) {
  r.inboxes ??= {}
  r.watches ??= []
  r.waits ??= []
  r.claims ??= []
  return r
}

export function enqueue(r, memberId, item) {
  ensureEventState(r)
  const list = r.inboxes[memberId] ??= []
  const key = item.key || `${item.kind}:${item.seq ?? ''}:${item.refId ?? ''}:${item.from ?? ''}`
  if (list.some(x => x.key === key)) return false
  list.push({ id: uuid(), at: Date.now(), ...item, key })
  // Only coalescible ambient updates may be evicted, never direct requests,
  // interrupted work, approvals, outcomes or an outstanding user's instructions.
  if (list.length > 64) {
    const i=list.findIndex(x=>x.auto && x.kind==='watch' && x.from!=='user')
    if(i>=0) list.splice(i,1)
  }
  return true
}

export function peekInbox(r, memberId) {
  ensureEventState(r)
  return r.inboxes[memberId] || []
}

export function takeInbox(r, memberId) {
  ensureEventState(r)
  const items = r.inboxes[memberId] || []
  delete r.inboxes[memberId]
  return items
}

export function clearInboxes(r, memberId) {
  ensureEventState(r)
  if (memberId) delete r.inboxes[memberId]
  else r.inboxes = {}
}

export function hasPendingInbox(r) {
  ensureEventState(r)
  return Object.values(r.inboxes).some(list => Array.isArray(list) && list.length > 0)
}

export function checkDependencyCycle(r, memberId, targetId) {
  ensureEventState(r)
  check(memberId !== targetId, '不能等待或循环关注自己')
  const seen = new Set()
  const stack = [targetId]
  while (stack.length) {
    const next = stack.pop()
    check(next !== memberId, '检测到循环等待，请先解除已有等待或直接提交对应成果')
    if (seen.has(next)) continue
    seen.add(next)
    for (const w of r.waits) if (w.status === 'waiting' && w.memberId === next && w.target) stack.push(w.target)
    for (const w of r.watches) if (w.status === 'active' && w.memberId === next && w.kind === 'member' && w.target) stack.push(w.target)
  }
}

export function registerWatch(r, m, args = {}, runId = null, after = null) {
  ensureEventState(r)
  check(r.settings.allowWatch !== false && m.canWatch !== false, '当前群聊或成员未开启关注后续消息权限')
  const kind = str(args.kind || '', 32)
  check(WATCH_KINDS.includes(kind), `不支持的关注类型，可选：${WATCH_KINDS.join(' / ')}`)
  let target, seq, fileId, label
  if (args.target) {
    const t = resolve(r, args.target)
    check(t.id !== m.id, '不能关注自己的发言')
    target = t.id
  }
  if (kind === 'member') {
    check(target, '关注指定成员时请提供 target')
    checkDependencyCycle(r, m.id, target)
  }
  if (args.seq != null) seq = number(args.seq, 1, Math.max(1, r.messages.length + 1))
  if (kind === 'reply') check(seq != null, '关注消息回复时请提供 seq')
  if (args.fileId) fileId = str(args.fileId, 128)
  if (args.label) label = str(args.label, 120)
  const repeat = Boolean(args.repeat)
  const active = r.watches.filter(w => w.status === 'active' && w.memberId === m.id)
  const dup = active.find(w => w.kind === kind && w.target === target && w.seq === seq && w.fileId === fileId && w.label === label)
  if (dup) {
    if (repeat) dup.repeat = true
    return dup
  }
  check(active.length < 16, '单个成员最多同时保持 16 项活跃关注')
  const anchorAfter = Number.isSafeInteger(after) && after >= 0 ? Math.min(after, r.messages.length) : r.messages.length
  const watch = {
    id: uuid(), memberId: m.id, epoch: m.epoch, kind, target, seq, fileId, label, repeat,
    runId, after: anchorAfter, status: 'active', at: Date.now(), lastSeq: 0,
  }
  r.watches.push(watch)
  return watch
}

export function removeWatch(r, memberId, id, force = false) {
  ensureEventState(r)
  const w = r.watches.find(x => x.id === id)
  check(w, '关注不存在')
  check(force || w.memberId === memberId, '只能取消自己的关注')
  w.status = 'cancelled'
  return w
}

export function registerWait(r, m, args = {}, runId = null, after = null) {
  ensureEventState(r)
  const target = resolve(r, args.target)
  checkDependencyCycle(r, m.id, target.id)
  const label = str(args.label || '', 120)
  const repeat = Boolean(args.repeat)
  const dup = r.waits.find(w => w.status === 'waiting' && w.memberId === m.id && w.target === target.id && w.label === label)
  if (dup) {
    if (repeat) dup.repeat = true
    return dup
  }
  check(r.waits.filter(w => w.status === 'waiting' && w.memberId === m.id).length < 16, '单个成员最多同时等待 16 项结果')
  const anchorAfter = Number.isSafeInteger(after) && after >= 0 ? Math.min(after, r.messages.length) : r.messages.length
  const w = {
    id: uuid(), memberId: m.id, epoch: m.epoch, target: target.id, label, repeat,
    runId, after: anchorAfter, status: 'waiting', at: Date.now(),
  }
  r.waits.push(w)
  return w
}

export function cancelWaitItem(r, memberId, id, force = false) {
  ensureEventState(r)
  const w = r.waits.find(x => x.id === id)
  check(w, '等待不存在')
  check(force || w.memberId === memberId, '只能取消自己的等待')
  w.status = 'cancelled'
  return w
}

export function registerClaim(r, m, scope, runId = null) {
  ensureEventState(r)
  const cleaned = str(scope, 240)
  const norm = cleaned.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  const conflict = r.claims.find(c => c.active && c.memberId !== m.id && (c.norm === norm || c.norm.startsWith(norm + '/') || norm.startsWith(c.norm + '/')))
  const existing = r.claims.find(c => c.active && c.memberId === m.id && c.norm === norm)
  if (existing) return { claim: existing, conflict: conflict ? { member: r.members.find(x => x.id === conflict.memberId)?.handle, scope: conflict.scope } : null }
  check(r.claims.filter(c => c.active && c.memberId === m.id).length < 12, '单个成员最多同时认领 12 项操作范围')
  const claim = { id: uuid(), memberId: m.id, epoch: m.epoch, runId, scope: cleaned, norm, active: true, at: Date.now() }
  r.claims.push(claim)
  return { claim, conflict: conflict ? { member: r.members.find(x => x.id === conflict.memberId)?.handle, scope: conflict.scope } : null }
}

export function releaseClaims(r, memberId = null) {
  ensureEventState(r)
  for (const c of r.claims) if (c.active && (!memberId || c.memberId === memberId)) c.active = false
}

export function findClaimConflict(r, memberId, targetPath) {
  ensureEventState(r)
  if (!targetPath || typeof targetPath !== 'string') return null
  const norm = targetPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  for (const c of r.claims) {
    if (!c.active || c.memberId === memberId) continue
    if (c.norm === norm || norm.endsWith('/' + c.norm) || c.norm.endsWith('/' + norm) || norm.startsWith(c.norm + '/') || c.norm.startsWith(norm + '/')) {
      const owner = r.members.find(x => x.id === c.memberId && !x.removed)
      if (owner) return `范围「${c.scope}」正由 @${owner.handle} 认领操作，请先协调或等待其释放`
    }
  }
  return null
}

function watchMatches(w, event) {
  if (w.status !== 'active') return false
  if (event.seq && event.seq <= w.after) return false
  if (event.seq && w.lastSeq >= event.seq) return false
  if (event.authorId && event.authorId === w.memberId) return false
  if (w.target && event.authorId && event.authorId !== w.target && w.kind !== 'reply') return false
  switch (w.kind) {
    case 'discussion':
      return ['message', 'reply', 'revision', 'outcome', 'review'].includes(event.kind)
    case 'member':
      return ['message', 'reply', 'revision', 'outcome', 'review'].includes(event.kind) && event.authorId === w.target
    case 'reply':
      return (event.kind === 'reply' || event.kind === 'message') && (event.replyTo === w.seq || event.sourceSeq === w.seq)
    case 'batch':
      return event.kind === 'batch_done'
    case 'revision':
      return event.kind === 'revision' && (!w.label || event.label === w.label)
    case 'file':
      return event.kind === 'file' && (!w.fileId || (event.fileIds || []).includes(w.fileId) || event.files?.some(f => f === w.fileId || f.endsWith('/' + w.fileId)))
    case 'outcome':
      return event.kind === 'outcome' && (!w.label || event.label === w.label)
    case 'review':
      return event.kind === 'review' && (!w.target || event.targetId === w.target || event.authorId === w.target)
    case 'user':
      return event.kind === 'user'
    default:
      return false
  }
}

function needsInvite(r,q,msg,id){
  if(!msg||msg.author==='user'||msg.author==='system')return false
  if(r.invites?.some(i=>i.runId===q.id&&i.seq===msg.seq&&i.to===id&&i.status!=='accepted'))return true
  return r.settings.auto!=='auto'&&extractMemberMentions(r,msg.text,msg.author).includes(id)
}

export function fanOut(r, q, event) {
  ensureEventState(r)
  const woken = []
  const msg = event.seq ? r.messages[event.seq - 1] : null
  if (r.settings.allowWatch !== false) {
    for (const w of r.watches) {
      if (!watchMatches(w, event)) continue
      const m = r.members.find(x => x.id === w.memberId && !x.removed && !x.muted)
      if (!m || m.epoch !== w.epoch || m.autoReply === false || m.canWatch === false) continue
      if (msg && (!visible(m, msg)||needsInvite(r,q,msg,m.id))) continue
      w.lastSeq = event.seq || w.lastSeq
      if (!w.repeat) w.status = 'triggered'
      const text = event.summary || `关注的事件已更新（${w.kind}${event.seq ? ` · #${event.seq}` : ''}）`
      if (enqueue(r, m.id, { kind: 'watch', watchId: w.id, watchKind: w.kind, seq: event.seq, from: event.authorId, text, auto: event.kind !== 'user', key: `watch:${w.id}:${event.seq || event.kind}` })) {
        woken.push(m.id)
      }
    }
  }
  if (event.kind === 'outcome') {
    for (const w of r.waits) {
      if (w.status !== 'waiting' || w.target !== event.authorId || w.label !== event.label) continue
      if (event.seq && event.seq <= w.after) continue
      const m = r.members.find(x => x.id === w.memberId && !x.removed && !x.muted)
      if (!m || (w.epoch && m.epoch !== w.epoch)) continue
      if (msg && !visible(m, msg)) continue
      if (w.last === event.outcomeId) continue
      w.last = event.outcomeId
      if (!w.repeat) w.status = 'triggered'
      const fromName = r.members.find(x => x.id === event.authorId)?.name || '成员'
      if (enqueue(r, m.id, { kind: 'wait', waitId: w.id, seq: event.seq, from: event.authorId, text: `等待的「${w.label}」已由 ${fromName} 提交（#${event.seq}）`, auto: true, key: `wait:${w.id}:${event.seq}` })) {
        woken.push(m.id)
      }
    }
  }
  return [...new Set(woken)]
}

export function catchUpWatch(r, q, w, cut) {
  ensureEventState(r)
  if (!w || w.status !== 'active' || r.settings.allowWatch === false) return false
  if (!Number.isSafeInteger(cut) || cut >= r.messages.length) return false
  const m = r.members.find(x => x.id === w.memberId && !x.removed && !x.muted)
  if (!m || m.epoch !== w.epoch || m.autoReply === false || m.canWatch === false) return false
  let woke = false
  const tryEvent = (ev, msg) => {
    if (w.status !== 'active' || !watchMatches(w, ev)) return false
    if (msg && (!visible(m, msg)||needsInvite(r,q,msg,m.id))) return false
    w.lastSeq = ev.seq || w.lastSeq
    if (!w.repeat) w.status = 'triggered'
    const text = ev.summary || `关注的事件已更新（${w.kind}${ev.seq ? ` · #${ev.seq}` : ''}）`
    if (enqueue(r, m.id, { kind: 'watch', watchId: w.id, watchKind: w.kind, seq: ev.seq, from: ev.authorId, text, auto: ev.kind !== 'user', key: `watch:${w.id}:${ev.seq || ev.kind}` })) {
      woke = true
    }
    return true
  }
  for (let seq = cut + 1; seq <= r.messages.length; seq++) {
    const x = r.messages[seq - 1]
    if (!x || x.channel !== 'public' || x.author === 'system' || x.author === m.id) continue
    if (x.author === 'user') {
      tryEvent({ kind: 'user', seq: x.seq, authorId: 'user', summary: `用户发表了新消息（#${x.seq}）` }, x)
    } else {
      const evKind = x.replyTo ? 'reply' : 'message'
      tryEvent({ kind: evKind, seq: x.seq, authorId: x.author, replyTo: x.replyTo, sourceSeq: x.sourceSeq, summary: `${x.name} 发表了新消息（#${x.seq}）` }, x)
      if (x.versions?.length || x.output?.files?.length) {
        const files = [...(x.versions || []).map(v => v.path), ...(x.output?.files || []).map(f => f.path)]
        tryEvent({ kind: 'file', seq: x.seq, authorId: x.author, files, summary: `${x.name} 更新了文件（#${x.seq}）` }, x)
      }
    }
    if (w.status !== 'active') break
  }
  if (w.status === 'active') {
    for (const rev of r.revisions || []) {
      if (rev.seq <= cut) continue
      const x = r.messages[rev.seq - 1]
      tryEvent({ kind: 'revision', seq: rev.seq, authorId: rev.author, label: rev.title, revisionId: rev.id, summary: `${x?.name || '成员'} 提交候选版本「${rev.title}」（#${rev.seq}）` }, x)
      if (w.status !== 'active') break
    }
  }
  if (w.status === 'active') {
    for (const out of r.outcomes || []) {
      if (out.seq <= cut) continue
      const x = r.messages[out.seq - 1]
      tryEvent({ kind: 'outcome', seq: out.seq, authorId: out.author, label: out.label, outcomeId: out.id, summary: `${x?.name || '成员'} 提交成果「${out.label}」（#${out.seq}）` }, x)
      if (w.status !== 'active') break
    }
  }
  if (w.status === 'active') {
    for (const inv of r.invites || []) {
      if (!inv.reviewSeq || inv.reviewSeq <= cut) continue
      const x = r.messages[inv.reviewSeq - 1]
      tryEvent({ kind: 'review', seq: inv.reviewSeq, authorId: inv.from, targetId: inv.to, summary: `${x?.name || '成员'} 复查了 #${inv.resultSeq}` }, x)
      if (w.status !== 'active') break
    }
  }
  return woke
}

export function catchUpWait(r, q, w, cut) {
  ensureEventState(r)
  if (!w || w.status !== 'waiting') return false
  if (!Number.isSafeInteger(cut) || cut >= r.messages.length) return false
  const m = r.members.find(x => x.id === w.memberId && !x.removed && !x.muted)
  if (!m || (w.epoch && m.epoch !== w.epoch)) return false
  let woke = false
  for (const out of r.outcomes || []) {
    if (out.seq <= cut || out.author !== w.target || out.label !== w.label) continue
    const msg = r.messages[out.seq - 1]
    if (msg && !visible(m, msg)) continue
    if (w.last === out.id) continue
    w.last = out.id
    if (!w.repeat) w.status = 'triggered'
    const fromName = r.members.find(x => x.id === out.author)?.name || '成员'
    if (enqueue(r, m.id, { kind: 'wait', waitId: w.id, seq: out.seq, from: out.author, text: `等待的「${w.label}」已由 ${fromName} 提交（#${out.seq}）`, auto: true, key: `wait:${w.id}:${out.seq}` })) {
      woke = true
    }
    if (w.status !== 'waiting') break
  }
  return woke
}

export function activeWaitCount(r) {
  ensureEventState(r)
  return r.waits.filter(w => w.status === 'waiting').length
}
