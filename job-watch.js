// Host-level zero-token background job condition & timer watcher for Relay Room v0.3.0.
// Watches produce room events only; they never invoke models directly or expand authorization.
import * as fs from 'node:fs'
import path from 'node:path'
import { randomUUID as uuid } from 'node:crypto'
import { check, str, number, resolve } from './room.js'

export const MAX_ACTIVE_JOB_WATCHES = 12
export const DEFAULT_CHECK_INTERVAL_SECONDS = 20
export const DEFAULT_COOLDOWN_SECONDS = 30
export const DEFAULT_TIMEOUT_MINUTES = 360
export const MAX_TIMEOUT_MINUTES = 1440
export const MAX_LOG_READ_BYTES = 256 * 1024

const SENSITIVE_SEGMENT = /^(?:\.relay-room|\.git|\.dsh|\.ssh|\.env(?:\..*)?|\.credentials.*|\.npmrc|\.aws|\.gnupg|\.hg|\.svn|.*\.asar)$/i
const TEMP_FILE_RE = /(?:^\.|^~|\.(?:tmp|temp|part|partial|crdownload|swp|swo|lock)$)/i
const UNSAFE_REGEX_RE = /(\([^)]*[+*][^)]*\)[+*?{]|\(\?[=!<]|\\[1-9])/

const equalPath = (a, b) => path.relative(a, b) === ''
const underRoot = (root, file) => {
  const rel = path.relative(root, file)
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

function safeWorkspacePath(cwd, rawPath, allowDir = false) {
  check(typeof rawPath === 'string' && rawPath.trim() && rawPath.length <= 2048 && !rawPath.includes('\0') && !/^(?:\\\\|\/\/)/.test(rawPath), '无效的工作区路径')
  const normalizedRoot = fs.existsSync(cwd) ? fs.realpathSync.native(cwd) : path.resolve(cwd)
  const trimmed = rawPath.trim()
  const resolved = path.isAbsolute(trimmed) ? path.resolve(trimmed) : path.resolve(normalizedRoot, trimmed)
  check(underRoot(normalizedRoot, resolved) || (allowDir && equalPath(normalizedRoot, resolved)), '后台监听路径必须位于当前工作区内')
  const rel = path.relative(normalizedRoot, resolved)
  const parts = rel ? rel.split(path.sep).filter(Boolean) : []
  check(!parts.some(p => SENSITIVE_SEGMENT.test(p)), '禁止监听内部数据或敏感目录')
  // Reject symlink escape if target or existing parent exists.
  let probe = resolved
  while (probe && (underRoot(normalizedRoot, probe) || equalPath(normalizedRoot, probe))) {
    const st = fs.lstatSync(probe, { throwIfNoEntry: false })
    if (st) {
      const real = fs.realpathSync.native(probe)
      check(underRoot(normalizedRoot, real) || equalPath(normalizedRoot, real), '不允许通过符号链接跨越工作区边界')
      break
    }
    const parent = path.dirname(probe)
    if (parent === probe) break
    probe = parent
  }
  return { resolved, rel: rel.split(path.sep).join('/') || '.' }
}

function compileGlob(pattern) {
  const raw = str(pattern || '*', 128)
  check(!/[\\/\0]/.test(raw), '文件名匹配模式不能包含路径分隔符')
  const escaped = raw.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
  return new RegExp(`^${escaped}$`, 'i')
}

function normalizeMatchers(list, useRegex, label) {
  if (list == null) return []
  const arr = Array.isArray(list) ? list : [list]
  check(arr.length <= 10, `${label}最多包含 10 条匹配规则`)
  return arr.map(item => {
    const text = str(item, useRegex ? 120 : 200)
    if (useRegex) {
      check(!UNSAFE_REGEX_RE.test(text), `不允许存在回溯风险的正则：${text}`)
      try { new RegExp(text) } catch { throw Error(`无效正则表达式：${text}`) }
    }
    return text
  })
}

function normalizeCondition(raw, cwd, allowEmpty = false) {
  if (raw == null) {
    check(allowEmpty, '请提供监听条件 condition')
    return null
  }
  check(raw && typeof raw === 'object' && !Array.isArray(raw), 'condition 必须是对象')
  const type = str(raw.type, 32)
  if (type === 'file_exists') {
    const { rel } = safeWorkspacePath(cwd, raw.path, false)
    const minBytes = raw.minBytes == null ? 0 : number(raw.minBytes, 0, 1024 * 1024 * 1024)
    const stableSeconds = raw.stableSeconds == null ? 0 : number(raw.stableSeconds, 0, 300)
    return { type, path: rel, minBytes, stableSeconds }
  }
  if (type === 'file_count') {
    const { rel } = safeWorkspacePath(cwd, raw.directory ?? raw.dir ?? '.', true)
    const pattern = str(raw.pattern || '*', 128)
    compileGlob(pattern)
    const atLeast = number(raw.atLeast ?? raw.count, 1, 100000)
    const minBytes = raw.minBytes == null ? 1 : number(raw.minBytes, 0, 1024 * 1024 * 1024)
    const stableSeconds = raw.stableSeconds == null ? 15 : number(raw.stableSeconds, 0, 300)
    return { type, directory: rel, pattern, atLeast, minBytes, stableSeconds }
  }
  if (type === 'log_match') {
    const { rel } = safeWorkspacePath(cwd, raw.path, false)
    const regex = Boolean(raw.regex)
    const success = normalizeMatchers(raw.success, regex, '成功匹配条件')
    const failure = normalizeMatchers(raw.failure, regex, '失败匹配条件')
    check(success.length > 0 || failure.length > 0, 'log_match 至少需要提供 success 或 failure 匹配条件')
    return { type, path: rel, success, failure, regex }
  }
  throw Error('不支持的监听条件类型，可选：file_exists / file_count / log_match')
}

function captureBaseline(condition, failureCondition, cwd) {
  const baseline = {}
  const initLog = (cond, key) => {
    if (!cond || cond.type !== 'log_match') return
    try {
      const { resolved } = safeWorkspacePath(cwd, cond.path, false)
      const st = fs.lstatSync(resolved, { throwIfNoEntry: false })
      baseline[key] = st?.isFile() ? st.size : 0
    } catch {
      baseline[key] = 0
    }
  }
  initLog(condition, 'offset')
  initLog(failureCondition, 'failureOffset')
  return baseline
}

export function ensureJobWatches(r) {
  r.jobWatches ??= []
  return r.jobWatches
}

export function activeJobWatches(r) {
  return (r.jobWatches || []).filter(w => w.status === 'active')
}

export function createJobWatchRecord({ room, member, run, cwd, args = {}, kind = 'watch_job', now = Date.now() }) {
  ensureJobWatches(room)
  check(room.settings?.allowWatch!==false && member.canWatch !== false, '群或当前成员未开启事件关注与后台监听权限')
  check(activeJobWatches(room).length < MAX_ACTIVE_JOB_WATCHES, `单群最多同时保留 ${MAX_ACTIVE_JOB_WATCHES} 个活跃后台监听`)

  let wakeTarget = member
  if (args.wakeTarget && !/^self$/i.test(String(args.wakeTarget).trim())) {
    wakeTarget = resolve(room, args.wakeTarget)
    check(wakeTarget && !wakeTarget.removed && !wakeTarget.muted, '唤醒目标成员不存在或已静音')
    if (wakeTarget.id !== member.id) {
      check(member.canInvite !== false && wakeTarget.allowInvites !== false, '跨成员唤醒需要开启邀请与接受邀请权限')
    }
  }

  let workId = null
  if (args.workId) {
    const id = str(args.workId, 128)
    const found = (room.invites || []).find(i => i.id === id && i.work !== 'cancelled')
    check(found, '指定的委派编号不存在或已取消')
    workId = found.id
  } else {
    const assigned = (room.invites || []).filter(i => i.to === member.id && i.work === 'assigned' && i.runId === run?.id)
    if (assigned.length === 1) workId = assigned[0].id
  }

  const label = str(args.label || (kind === 'wake_after' ? '定时巡检后台进度' : '后台任务完成监听'), 120)
  const cooldownSeconds = args.cooldownSeconds == null ? DEFAULT_COOLDOWN_SECONDS : number(args.cooldownSeconds, 10, 3600)
  let condition, failureCondition = null, baseline = {}, intervalSeconds, maxTriggers, deadline, nextCheckAt

  if (kind === 'wake_after') {
    const minutes = number(args.minutes, 1, MAX_TIMEOUT_MINUTES)
    condition = { type: 'wake_after', minutes }
    intervalSeconds = Math.min(60, Math.max(10, Math.floor(minutes * 60)))
    maxTriggers = args.maxTriggers == null ? 1 : number(args.maxTriggers, 1, 12)
    const timeoutMinutes = args.timeoutMinutes == null ? Math.min(MAX_TIMEOUT_MINUTES, Math.max(minutes + 5, minutes * maxTriggers + 10)) : number(args.timeoutMinutes, minutes, MAX_TIMEOUT_MINUTES)
    deadline = now + timeoutMinutes * 60000
    nextCheckAt = now + minutes * 60000
  } else {
    condition = normalizeCondition(args.condition, cwd, false)
    failureCondition = normalizeCondition(args.failureCondition, cwd, true)
    baseline = captureBaseline(condition, failureCondition, cwd)
    intervalSeconds = args.intervalSeconds == null ? DEFAULT_CHECK_INTERVAL_SECONDS : number(args.intervalSeconds, 5, 300)
    maxTriggers = args.maxTriggers == null ? 1 : number(args.maxTriggers, 1, 5)
    const timeoutMinutes = args.timeoutMinutes == null ? DEFAULT_TIMEOUT_MINUTES : number(args.timeoutMinutes, 1, MAX_TIMEOUT_MINUTES)
    deadline = now + timeoutMinutes * 60000
    nextCheckAt = now + intervalSeconds * 1000
  }

  // Never extend beyond an explicit human-set hard run deadline if present.
  if (run?.hardDeadline && deadline > run.hardDeadline) {
    deadline = Math.max(now + 1000, run.hardDeadline)
  }

  const record = {
    id: 'JW-' + uuid().slice(0, 8),
    kind,
    label,
    workspaceId: room.workspaceId,
    roomId: room.id,
    runId: run?.id || '',
    chainId: run?.chainId || run?.id || uuid(),
    ownerId: member.id,
    ownerEpoch: member.epoch,
    sessionGeneration: member.generation,
    wakeTargetId: wakeTarget.id,
    targetEpoch: wakeTarget.epoch,
    workId,
    goalRevision: run?.goalRevision ?? (room.goal?.status === 'active' ? room.goal.revision : undefined),
    condition,
    failureCondition,
    baseline,
    createdAt: now,
    deadline,
    intervalSeconds,
    cooldownSeconds,
    maxTriggers,
    triggerCount: 0,
    lastCheckedAt: null,
    nextCheckAt,
    lastTriggeredAt: null,
    status: 'active',
    lastOutcome: '',
    progress: '',
    eventId: null,
    authorizationScope: {
      access: run?.access || 'project',
      nativeTools: run?.nativeTools !== false,
      goalRun: Boolean(run?.goalRun),
      goalRevision: run?.goalRevision,
      seq: run?.seq || room.messages.length,
      autoLimit: run?.autoLimit ?? room.settings?.autoLimit ?? 50,
    },
  }
  room.jobWatches.push(record)
  if (room.jobWatches.length > 64) {
    const active = room.jobWatches.filter(w => w.status === 'active')
    const past = room.jobWatches.filter(w => w.status !== 'active').slice(-(64 - active.length))
    room.jobWatches = [...past, ...active]
  }
  return record
}

export function describeCondition(cond) {
  if (!cond) return ''
  if (cond.type === 'file_exists') return `文件出现：${cond.path}`
  if (cond.type === 'file_count') return `目录 ${cond.directory} 匹配 ${cond.pattern} 不少于 ${cond.atLeast} 个`
  if (cond.type === 'log_match') {
    const parts = []
    if (cond.success?.length) parts.push(`完成[${cond.success.join('|')}]`)
    if (cond.failure?.length) parts.push(`失败[${cond.failure.join('|')}]`)
    return `日志 ${cond.path}：${parts.join(' / ')}`
  }
  if (cond.type === 'wake_after') return `${cond.minutes} 分钟后巡检唤醒`
  return cond.type
}

export function summarizeJobWatch(w, room) {
  const by = id => room?.members?.find(x => x.id === id)
  return {
    id: w.id,
    kind: w.kind,
    label: w.label,
    status: w.status,
    ownerId: w.ownerId,
    ownerName: by(w.ownerId)?.name || '历史成员',
    wakeTargetId: w.wakeTargetId,
    wakeTargetName: by(w.wakeTargetId)?.name || '历史成员',
    condition: describeCondition(w.condition),
    failureCondition: w.failureCondition ? describeCondition(w.failureCondition) : '',
    progress: w.progress || '',
    lastOutcome: w.lastOutcome || '',
    createdAt: w.createdAt,
    deadline: w.deadline,
    nextCheckAt: w.nextCheckAt,
    lastCheckedAt: w.lastCheckedAt,
    triggerCount: w.triggerCount,
    maxTriggers: w.maxTriggers,
    workId: w.workId || null,
  }
}

function checkFileExists(cond, cwd, baseline, key, now) {
  const { resolved } = safeWorkspacePath(cwd, cond.path, false)
  const st = fs.lstatSync(resolved, { throwIfNoEntry: false })
  if (!st || !st.isFile() || st.size < (cond.minBytes || 0)) {
    delete baseline[key]
    return { matched: false, progress: `等待文件 ${cond.path}` }
  }
  const stableMs = (cond.stableSeconds || 0) * 1000
  if (stableMs > 0) {
    const sig = `${st.size}:${Math.trunc(st.mtimeMs)}`
    const prev = baseline[key]
    if (!prev || prev.sig !== sig) {
      baseline[key] = { sig, since: now }
      return { matched: false, progress: `已检测到 ${cond.path}，等待写入稳定` }
    }
    if (now - prev.since < stableMs) {
      return { matched: false, progress: `已检测到 ${cond.path}，等待写入稳定` }
    }
  }
  return { matched: true, detail: `检测到文件 ${cond.path}（${st.size} 字节）` }
}

function checkFileCount(cond, cwd, baseline, now) {
  const { resolved } = safeWorkspacePath(cwd, cond.directory, true)
  const st = fs.lstatSync(resolved, { throwIfNoEntry: false })
  if (!st || !st.isDirectory()) {
    delete baseline.countStable
    return { matched: false, progress: `等待目录 ${cond.directory}` }
  }
  const re = compileGlob(cond.pattern)
  const entries = fs.readdirSync(resolved, { withFileTypes: true })
  const matchedFiles = []
  for (const entry of entries) {
    if (!entry.isFile() || TEMP_FILE_RE.test(entry.name) || !re.test(entry.name)) continue
    const full = path.join(resolved, entry.name)
    const fst = fs.lstatSync(full, { throwIfNoEntry: false })
    if (!fst || !fst.isFile() || fst.size < (cond.minBytes ?? 1)) continue
    matchedFiles.push([entry.name, fst.size, Math.trunc(fst.mtimeMs)])
  }
  matchedFiles.sort((a, b) => a[0].localeCompare(b[0]))
  const count = matchedFiles.length
  if (count < cond.atLeast) {
    delete baseline.countStable
    return { matched: false, progress: `当前 ${count}/${cond.atLeast} 个文件` }
  }
  const stableMs = (cond.stableSeconds || 0) * 1000
  if (stableMs > 0) {
    const sig = matchedFiles.map(x => x.join(':')).join('|')
    const prev = baseline.countStable
    if (!prev || prev.sig !== sig) {
      baseline.countStable = { sig, since: now }
      return { matched: false, progress: `已达 ${count}/${cond.atLeast} 个文件，等待写入稳定` }
    }
    if (now - prev.since < stableMs) {
      return { matched: false, progress: `已达 ${count}/${cond.atLeast} 个文件，等待写入稳定` }
    }
  }
  return { matched: true, detail: `目录 ${cond.directory} 已有 ${count} 个稳定文件（阈值 ${cond.atLeast}，模式 ${cond.pattern}）` }
}

function matchPattern(chunk, pattern, regex) {
  if (!regex) return chunk.includes(pattern)
  return new RegExp(pattern).test(chunk)
}

function checkLogMatch(cond, cwd, baseline, offsetKey) {
  const { resolved } = safeWorkspacePath(cwd, cond.path, false)
  const st = fs.lstatSync(resolved, { throwIfNoEntry: false })
  if (!st || !st.isFile()) {
    baseline[offsetKey] = 0
    return { matched: false, progress: `等待日志文件 ${cond.path}` }
  }
  let offset = Number.isSafeInteger(baseline[offsetKey]) && baseline[offsetKey] >= 0 ? baseline[offsetKey] : 0
  if (st.size < offset) offset = 0 // log truncated or rotated
  if (st.size === offset) return { matched: false, progress: `日志监听中（已读 ${offset} 字节）` }
  const toRead = Math.min(st.size - offset, MAX_LOG_READ_BYTES)
  const fd = fs.openSync(resolved, 'r')
  let chunk = ''
  try {
    const buf = Buffer.alloc(toRead)
    const readBytes = fs.readSync(fd, buf, 0, toRead, offset)
    baseline[offsetKey] = offset + readBytes
    chunk = buf.subarray(0, readBytes).toString('utf8')
  } finally {
    fs.closeSync(fd)
  }
  // Failure patterns always take precedence over success patterns.
  for (const pat of cond.failure || []) {
    if (matchPattern(chunk, pat, cond.regex)) {
      return { matched: true, outcome: 'failure', detail: `日志 ${cond.path} 命中失败标志「${pat}」` }
    }
  }
  for (const pat of cond.success || []) {
    if (matchPattern(chunk, pat, cond.regex)) {
      return { matched: true, outcome: 'success', detail: `日志 ${cond.path} 命中完成标志「${pat}」` }
    }
  }
  return { matched: false, progress: `日志监听中（已读 ${baseline[offsetKey]} 字节）` }
}

export function evaluateJobWatch(w, cwd, now = Date.now()) {
  if (!w || w.status !== 'active') return { matched: false }
  w.baseline ??= {}
  w.lastCheckedAt = now
  if (w.deadline && now >= w.deadline) {
    return { matched: true, outcome: 'expired', detail: `后台监听「${w.label}」已到达最长等待时限，请核查任务实际状态` }
  }
  if (w.lastTriggeredAt && (now - w.lastTriggeredAt) < (w.cooldownSeconds || DEFAULT_COOLDOWN_SECONDS) * 1000) {
    return { matched: false, progress: w.progress || '冷却保护中' }
  }
  if (w.kind === 'wake_after' || w.condition?.type === 'wake_after') {
    const due = w.nextCheckAt || (w.createdAt + (w.condition?.minutes || 1) * 60000)
    if (now >= due) {
      return { matched: true, outcome: 'timer', detail: `已到达约定巡检时间（${w.condition?.minutes || 1} 分钟），唤醒检查「${w.label}」进度` }
    }
    const leftMin = Math.max(1, Math.ceil((due - now) / 60000))
    w.progress = `距下次巡检约 ${leftMin} 分钟`
    return { matched: false, progress: w.progress }
  }

  // Always check explicit failureCondition first.
  if (w.failureCondition) {
    try {
      const fRes = w.failureCondition.type === 'file_exists'
        ? checkFileExists(w.failureCondition, cwd, w.baseline, 'failureStable', now)
        : w.failureCondition.type === 'log_match'
          ? checkLogMatch(w.failureCondition, cwd, w.baseline, 'failureOffset')
          : { matched: false }
      if (fRes.matched) {
        return { matched: true, outcome: 'failure', detail: fRes.detail || `命中失败条件：${describeCondition(w.failureCondition)}` }
      }
    } catch { /* ignore transient fs errors */ }
  }

  try {
    let res
    if (w.condition.type === 'file_exists') res = checkFileExists(w.condition, cwd, w.baseline, 'fileStable', now)
    else if (w.condition.type === 'file_count') res = checkFileCount(w.condition, cwd, w.baseline, now)
    else if (w.condition.type === 'log_match') res = checkLogMatch(w.condition, cwd, w.baseline, 'offset')
    else return { matched: false }
    if (res.progress) w.progress = res.progress
    if (res.matched) {
      return { matched: true, outcome: res.outcome || 'success', detail: res.detail || `命中完成条件：${describeCondition(w.condition)}` }
    }
    return { matched: false, progress: res.progress || '' }
  } catch (err) {
    w.progress = `检查受限：${String(err?.message || '').slice(0, 80)}`
    return { matched: false, progress: w.progress }
  }
}

export function createJobWatchScheduler({ scanRooms, tickRoom, intervalMs = 15000 }) {
  let timer = null
  let running = false
  let disposed = false

  async function sweep(opts = {}) {
    if (disposed || running) return
    running = true
    try {
      const targets = (await scanRooms?.()) || []
      for (const target of targets) {
        if (disposed) break
        try { await tickRoom(target.workspaceId, target.roomId, opts) } catch { /* per-room isolation */ }
      }
    } finally {
      running = false
    }
  }

  function start() {
    if (disposed || timer) return
    timer = setInterval(() => { void sweep() }, Math.max(1000, intervalMs))
    timer.unref?.()
    // Run one deferred startup sweep so persisted watches survive host restart without opening the UI.
    const boot = setTimeout(() => { void sweep({ startup: true }) }, 1500)
    boot.unref?.()
  }

  function nudge() {
    if (!disposed) void sweep()
  }

  function dispose() {
    disposed = true
    if (timer) { clearInterval(timer); timer = null }
  }

  return { start, sweep, nudge, dispose }
}
