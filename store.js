// The workspace owns encrypted snapshots; only the trusted host owns keys and
// commit pointers. Never open a database or trust runnable state from a checkout.
import { DatabaseSync } from 'node:sqlite'
import { createHash, createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import * as fs from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { isDmId, workspaceDirectory } from './protocol.js'

const MiB = 1024 * 1024
const dshHome = process.env.DSH_HOME?.trim() || path.join(homedir(), '.dsh')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false })
const check = (ok, reason) => { if (!ok) throw new Error(reason) }
const equal = (a, b) => path.relative(a, b) === ''
const under = (root, file) => {
  const rel = path.relative(root, file)
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}
function component(name) {
  check(typeof name === 'string' && name.length > 0 && name.length <= 200 &&
    !/[<>:"/\\|?*\u0000-\u001f]|[ .]$|~\d/i.test(name) &&
    !/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\s*\.|$)/i.test(name), '无效的文件名或路径')
  return name
}
function directory(root, name, create = false) {
  const dir = path.join(root, component(name))
  if (create && !stat(dir)) fs.mkdirSync(dir, { mode: 0o700 })
  check(stat(dir)?.isDirectory() && equal(fs.realpathSync.native(dir), dir), '目录缺失或包含链接')
  return dir
}
function validateFile(file, max) {
  const s = stat(file)
  check(s?.isFile() && s.nlink === 1 && equal(fs.realpathSync.native(file), file), '文件缺失、非普通文件或包含链接')
  check(s.size <= max, '文件超过大小限制')
  return s
}
function read(file, max) {
  const s = validateFile(file, max)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0))
  try {
    const actual = fs.fstatSync(fd)
    check(actual.ino === s.ino && actual.dev === s.dev && actual.size === s.size && actual.nlink === 1, '文件已变化，请重新读取')
    const data = Buffer.alloc(s.size)
    for (let n = 0; n < data.length;) {
      const count = fs.readSync(fd, data, n, data.length - n, n)
      check(count, '文件已变化，请重新读取')
      n += count
    }
    return data
  } finally { fs.closeSync(fd) }
}
// Owner-only preview of a workspace or generated image referenced in a saved reply.
// Do not expose a general-purpose local file reader to the web client.
const LOCAL_IMAGE_RE = /^!\[[^\]\n]*\]\((?:<([^<>\r\n]+?\.(?:png|jpe?g|webp|gif))>|((?!https?:|data:|blob:)[^\s()\r\n]+?\.(?:png|jpe?g|webp|gif)))\)/i
const normWinDrive = p => process.platform === 'win32' && /^[a-z]:/i.test(p) ? p[0].toUpperCase() + p.slice(1) : p
export function generatedImage(text,offset,workspaceRoot){
  check(Number.isSafeInteger(offset)&&offset>=0&&offset<text.length,'无效的图片位置')
  const match=LOCAL_IMAGE_RE.exec(text.slice(offset))
  check(match,'没有可预览的本地图片')
  const rawDest=(match[1]??match[2]??'').trim()
  check(rawDest,'没有可预览的本地图片')
  const decodeCandidate=raw=>{
    if(/^file:/i.test(raw)){try{return fileURLToPath(raw)}catch{return ''}}
    return raw
  }
  const primary=decodeCandidate(rawDest)
  const candidates=primary?[primary]:[]
  if(!/^file:/i.test(rawDest)&&/%[0-9a-f]{2}/i.test(rawDest)){
    try{const dec=decodeURIComponent(rawDest);if(dec!==primary)candidates.push(dec)}catch{}
  }
  const brainRoot=normWinDrive(path.resolve(path.join(homedir(),'.gemini','antigravity-cli','brain')))
  const wsRoot=workspaceRoot?normWinDrive(path.resolve(workspaceRoot)):''
  let resolvedFile='',resolvedName=''
  for(const candidate of candidates){
    const isAbs=/^[a-z]:[\\/]/i.test(candidate)||path.isAbsolute(candidate)
    if(isAbs){
      const file=normWinDrive(path.resolve(candidate))
      const brainParts=path.relative(brainRoot,file).split(path.sep)
      if(under(brainRoot,file)&&brainParts.length===2&&/^[a-f0-9-]{36}$/i.test(brainParts[0])){
        resolvedFile=file;resolvedName=component(brainParts[1]);break
      }
      if(wsRoot&&under(wsRoot,file)){
        const rel=path.relative(wsRoot,file)
        if(rel){
          try{resolvedFile=projectPath(wsRoot,rel,false);resolvedName=path.basename(resolvedFile);break}catch{}
        }
      }
    }else if(wsRoot){
      const rel=candidate.replace(/^(?:\.[\\/])+/,'')
      if(rel){
        try{resolvedFile=projectPath(wsRoot,rel,false);resolvedName=path.basename(resolvedFile);break}catch{}
      }
    }
  }
  check(resolvedFile,'仅预览当前工作区或生图目录中的图片')
  const bytes=read(resolvedFile,20*MiB)
  const type=imageType(bytes)
  check(type,'不是支持的图片格式')
  return {name:resolvedName||component(path.basename(resolvedFile)),mediaType:'image/'+type,base64:bytes.toString('base64')}
}
function imageType(bytes) {
  const sig=bytes.subarray(0,12).toString('hex')
  return sig.startsWith('ffd8ff')?'jpeg':sig.startsWith('89504e470d0a1a0a')?'png':/^47494638(37|39)61/.test(sig)?'gif':/^52494646.{8}57454250/.test(sig)?'webp':null
}
export function decodeImage({name,base64}) {
  check(typeof base64==='string','图片数据无效')
  const data=Buffer.from(base64,'base64'), type=imageType(data)
  check(type && data.toString('base64')===base64,'请发送有效的 PNG、JPEG、WebP 或 GIF 图片')
  const stem=component(name||'截图').replace(/\.(png|jpe?g|gif|webp)$/i,'')||'截图'
  return {data,mediaType:'image/'+type,name:component(stem.slice(0,190)+'.'+(type==='jpeg'?'jpg':type))}
}
const docTypes={
  pdf:'application/pdf',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv:'text/csv',
  txt:'text/plain',
  md:'text/markdown',
}
function isXlsxZip(data) {
  if (data.length < 22 || data.readUInt32LE(0) !== 0x04034b50) return false
  const min = Math.max(0, data.length - 65557)
  let eocd = -1
  for (let i = data.length - 22; i >= min; i--) {
    if (data.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) return false
  const cdCount = data.readUInt16LE(eocd + 10)
  const cdSize = data.readUInt32LE(eocd + 12)
  const cdOffset = data.readUInt32LE(eocd + 16)
  if (cdCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff || cdOffset + cdSize > eocd) return false
  let pos = cdOffset, hasTypes = false, hasXl = false, count = 0
  while (pos + 46 <= cdOffset + cdSize && count < cdCount) {
    if (data.readUInt32LE(pos) !== 0x02014b50) return false
    const nameLen = data.readUInt16LE(pos + 28)
    const extraLen = data.readUInt16LE(pos + 30)
    const commentLen = data.readUInt16LE(pos + 32)
    if (pos + 46 + nameLen + extraLen + commentLen > cdOffset + cdSize) return false
    const entry = data.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')
    if (entry === '[Content_Types].xml') hasTypes = true
    else if (entry.startsWith('xl/')) hasXl = true
    pos += 46 + nameLen + extraLen + commentLen
    count++
  }
  return hasTypes && hasXl
}
export function decodeDocument(item) {
  check(item && typeof item === 'object' && !Array.isArray(item), '无效的文档参数')
  const { name, base64 } = item
  const safeName = component(name)
  const match = /\.([a-z0-9]+)$/i.exec(safeName)
  const ext = match?.[1]?.toLowerCase()
  check(ext && Object.hasOwn(docTypes, ext), '仅支持 PDF、XLSX、CSV、TXT 或 MD 文件')
  const stem = safeName.slice(0, -(ext.length + 1))
  check(stem.length > 0, '无效的文件名或路径')
  component(stem)
  const maxBytes = 8 * MiB
  check(typeof base64 === 'string' && base64.length <= Math.ceil(maxBytes / 3) * 4, '文档过大或数据无效')
  const data = Buffer.from(base64, 'base64')
  check(data.toString('base64') === base64 && data.length <= maxBytes, '文档过大或 Base64 数据无效')
  if (ext === 'pdf') {
    check(data.length >= 5 && data.subarray(0, 5).toString('latin1') === '%PDF-', '请发送有效的 PDF 文档')
  } else if (ext === 'xlsx') {
    check(isXlsxZip(data), '请发送有效的 XLSX 工作簿')
  } else {
    let text
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data) }
    catch { throw new Error('文本文件必须使用有效的 UTF-8 编码') }
    check(!text.includes('\0'), '文本文件不能包含空字节')
  }
  return { data, mediaType: docTypes[ext], name: component(stem + '.' + ext) }
}
function create(file, bytes, mode = 0o600) {
  fs.writeFileSync(file, bytes, { flag: 'wx', mode, flush: true })
}
function seal(key, aad, bytes) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(aad))
  const data = Buffer.concat([cipher.update(bytes), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data])
}
function open(key, aad, bytes) {
  check(bytes.length >= 28, '群聊密文损坏')
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12), { authTagLength: 16 })
  decipher.setAAD(Buffer.from(aad))
  decipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()])
}
function projectPath(root, relative, mkdir = false) {
  check(typeof relative === 'string' && relative.length <= 2048, '请提供工作区相对路径')
  const parts = relative.split(/[\\/]/).map(component)
  check(!parts.some(p => /^(?:\.relay-room|\.git|\.dsh|\.ssh|\.env(?:\..*)?|\.credentials.*|\.npmrc|\.aws|\.gnupg|\.hg|\.svn|.*\.asar)$/i.test(p)), '禁止访问内部数据或敏感目录')
  const name = parts.pop()
  for (const part of parts) root = directory(root, part, mkdir)
  return path.join(root, name)
}
function textBytes(text, max) {
  check(typeof text === 'string' && !text.includes('\0') && Buffer.byteLength(text) <= max, '仅支持限制大小内的 UTF-8 文本')
  return Buffer.from(text)
}

function memberPolicy(m) {
  const policy = { toolPolicy: m.toolPolicy === undefined ? 'project' : m.toolPolicy }
  check(['chat', 'inspect', 'project'].includes(policy.toolPolicy), '无效的成员工具范围')
  for (const key of ['participate', 'canWatch', 'autoReply', 'canInvite', 'allowInvites', 'canDirect', 'allowDelegation','canCreateGoal','canUpdateGoal','canPublishNotice','canEditInfo','canAddMemory']) {
    check(m[key] === undefined || typeof m[key] === 'boolean', `${key} 需要开关值`)
    policy[key] = m[key] ?? true
  }
  return policy
}

function upgradeRoom(r) {
  check(r.settings && typeof r.settings === 'object' && !Array.isArray(r.settings) &&
    Array.isArray(r.members) && Array.isArray(r.messages), '旧群聊结构无效，无法升级')
  const s = r.settings
  for (const key of ['defaultMode', 'routerModel', 'routerEffort', 'rounds', 'sticky', 'budget', 'minutes', 'routing', 'routerHistory']) delete s[key]
  s.auto ??= 'auto'
  check(['manual', 'confirm', 'auto'].includes(s.auto), '旧群邀请设置无效')
  for (const key of ['allowWatch', 'allowDelegate', 'allowReview', 'allowMemberManage']) {
    s[key] ??= true
    check(typeof s[key] === 'boolean', `${key} 需要开关值`)
  }
  s.autoLimit ??= 50
  check(Number.isSafeInteger(s.autoLimit) && s.autoLimit >= 1 && s.autoLimit <= 1000, '自动发言上限无效')
  for (const m of r.members) Object.assign(m, memberPolicy(m))
  for (const key of ['invites', 'waits', 'outcomes']) {
    r[key] ??= []
    check(Array.isArray(r[key]), '旧群协作记录无效')
  }
  const reason = '升级已停止旧版调度，请核对未完成的消息、协作和实际操作，必要时重新发起。'
  let needsReview = ['running', 'paused', 'stopping'].includes(r.run?.status) || !!r.run?.inflight?.length
  for (const row of r.messages) {
    const d = row.delivery
    if (!d) continue
    if (['queued', 'recognizing', 'approval'].includes(d.state)) {
      needsReview = true
      d.state = 'failed'
      d.reason = reason
    }
    for (const key of ['plan', 'stamp', 'until', 'selection', 'result']) delete d[key]
  }
  for (const i of r.invites) {
    if (i.status !== 'pending' && !['assigned', 'submitted', 'unconfirmed'].includes(i.work)) continue
    needsReview = true
    if (i.status === 'pending') i.status = 'cancelled'
    if (i.work) { i.previousWork = i.work; i.work = 'cancelled' }
    i.reason = reason
  }
  for (const w of r.waits) if (w.status === 'waiting') {
    needsReview = true
    w.status = 'cancelled'
    w.reason = reason
  }
  for (const goal of [...(r.goalHistory ?? []), r.goal]) if (goal) {
    delete goal.rounds
    if (goal.usage) delete goal.usage.rounds
    if (goal.lastRun) delete goal.lastRun.round
  }
  if (r.goal?.status === 'active' && r.goal.strategy !== 'context') {
    r.goal.status = 'paused'
    needsReview = true
  }
  delete r.run
  delete r.topic
  delete r.lastPublic
  r.migration = { at: Date.now(), fromRev: r.rev, needsReview, reason: needsReview ? reason : '' }
  Object.assign(r, { schemaVersion: 2, inboxes: {}, watches: [], claims: [] })
}

export function createStore(ctx, privateRoot = path.join(dshHome, 'data', 'relay-room')) {
  // Bytes stay out of room JSON and are only written after routing and ACL checks.
  const staged = new WeakMap()
  function stageImage(item) {
    const {data:bytes,name}=decodeImage(item)
    const file={id:randomUUID(),kind:'image',name,bytes:bytes.length,sha256:hash(bytes)}
    staged.set(file,bytes)
    return file
  }
  function stageDocument(item) {
    const {data:bytes,name,mediaType}=decodeDocument(item)
    const sha256=hash(bytes)
    const file={id:randomUUID(),kind:'snapshot',name,mediaType,bytes:bytes.length,sha256}
    staged.set(file,{id:file.id,kind:'snapshot',bytes,sha256})
    return file
  }
  function snapshotFile(wid, rid, file) {
    check(file && typeof file === 'object' && !Array.isArray(file) && file.kind === 'reference', '仅支持为工作区引用保存版本快照')
    check(typeof file.id === 'string' && file.id.length > 0 && file.id.length <= 200 && typeof file.path === 'string' && file.path.length > 0, '无效的引用文件')
    component(file.id)
    return use(wid, b => {
      current(b, rid)
      const target = original(b.root, file.path)
      const bytes = read(target, 32 * MiB)
      const name = component(path.basename(target))
      const sourcePath = path.relative(b.root, target).split(path.sep).join('/')
      const sha256 = hash(bytes)
      const snapshot = { id: randomUUID(), name, kind: 'snapshot', bytes: bytes.length, sha256, sourceId: file.id, sourcePath, capturedAt: Date.now() }
      staged.set(snapshot, { wid, rid, id: snapshot.id, kind: 'snapshot', bytes, sha256 })
      return snapshot
    })
  }
  let db, closed = false
  check(path.isAbsolute(privateRoot), '缺少可信 DSH 数据目录')
  const protectedRoots = [privateRoot, dshHome, process.env.DSH_PROFILE_DIR, process.env.DSH_INSTALL_DIR, process.env.DSH_NODE_EXECUTABLE]
    .filter(p => p && path.isAbsolute(p)).map(p => {
      try { return fs.realpathSync.native(p) } catch { return path.normalize(p) }
    })
  function workspace(id) {
    check(!closed, '群聊存储已关闭')
    const w = ctx.workspaceRegistry.get(id)
    const main = workspaceDirectory(ctx.workspaceRegistry, w)
    check(w && w.id === id && typeof main === 'string' && path.isAbsolute(main), '工作区未注册')
    const root = fs.realpathSync.native(main)
    check(stat(root)?.isDirectory() && equal(root, main), '工作区丢失或路径已变化')
    check(!protectedRoots.some(p => under(root, p) || under(p, root)) &&
      !root.split(path.sep).some(p => /^(\.relay-room|\.dsh|.*\.asar)$/i.test(p)), '工作区与受保护目录重叠')
    return root
  }
  function database(init) {
    check(!closed, '群聊存储已关闭')
    if (db) return db
    const dir = path.parse(privateRoot).root
    let base = dir
    for (const part of path.relative(dir, privateRoot).split(path.sep)) {
      if (!init && !stat(path.join(base, part))) return null
      base = directory(base, part, init)
    }
    const file = path.join(base, 'keys.sqlite')
    if (!stat(file)) {
      if (!init) return null
      create(file, '')
    }
    validateFile(file, Infinity)
    const conn = new DatabaseSync(file)
    try {
      conn.exec(`PRAGMA busy_timeout=1500; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;
        CREATE TABLE IF NOT EXISTS bindings (wid TEXT PRIMARY KEY, root TEXT UNIQUE, sid TEXT UNIQUE, secret BLOB, enabled INTEGER) STRICT;
        CREATE TABLE IF NOT EXISTS heads (sid TEXT, rid TEXT, rev INTEGER, token TEXT, label BLOB, PRIMARY KEY(sid,rid)) STRICT;`)
      db = conn
      return conn
    } catch (err) { conn.close(); throw err }
  }
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw err
    }
  }
  function binding(wid, root) {
    const row = db.prepare('SELECT * FROM bindings WHERE wid=?').get(wid)
    check(row && row.root === root, '工作区绑定无效，请先开启群聊')
    const dir = directory(root, '.relay-room')
    const marker = read(path.join(dir, 'workspace.id'), 128).toString()
    check(marker === row.sid, '群聊目录已替换，拒绝自动恢复')
    return { ...row, root, dir }
  }
  function use(wid, fn, write = false) {
    const root = workspace(wid)
    check(database(false), '请先开启工作区群聊')
    const run = () => {
      const b = binding(wid, root)
      check(b.enabled, '此工作区未开启群聊')
      return fn(b)
    }
    return write ? transaction(run) : run()
  }
  function head(b, rid) {
    check(typeof rid === 'string' && /^[a-z0-9_-]{1,128}$/i.test(rid), '无效群聊编号')
    return db.prepare('SELECT * FROM heads WHERE sid=? AND rid=?').get(b.sid, rid)
  }
  // Long-lived rooms and their file watchers must not follow a changed main directory.
  function cwd(wid) {
    const root = workspace(wid)
    if (ctx.workspaceRegistry.environments && database(false)) {
      const saved = db.prepare('SELECT root FROM bindings WHERE wid=?').get(wid)
      check(!saved || saved.root === root, '工作区主目录已变化，请恢复原主目录后再使用群聊')
    }
    return root
  }
  function roomDir(b, rid, init = false) {
    const rooms = directory(b.dir, 'rooms', init)
    return directory(rooms, hash(rid), init)
  }
  function current(b, rid) {
    const h = head(b, rid)
    check(h, '群聊不存在')
    return h
  }
  function enable(wid, on) {
    check(typeof on === 'boolean', '请指定群聊开关')
    const root = workspace(wid)
    if (!database(on)) return false
    return transaction(() => {
      const old = db.prepare('SELECT * FROM bindings WHERE wid=?').get(wid)
      if (!old) {
        if (!on) return false
        check(!stat(path.join(root, '.relay-room')) && !db.prepare('SELECT 1 FROM bindings WHERE root=?').get(root), '检测到既有群聊数据，需核对原绑定，禁止覆盖或自动接管')
        const sid = randomUUID()
        const dir = directory(root, '.relay-room', true)
        create(path.join(dir, 'workspace.id'), sid)
        db.prepare('INSERT INTO bindings VALUES(?,?,?,?,1)').run(wid, root, sid, randomBytes(32))
      } else {
        if (on) binding(wid, root)
        db.prepare('UPDATE bindings SET enabled=? WHERE wid=?').run(Number(on), wid)
      }
      return on
    })
  }
  function list() {
    return ctx.workspaceRegistry.list().map(({ id, title }) => {
      const item = { id, title, path: '', enabled: false, rooms: [] }
      try {
        const root = workspace(id)
        item.path = root
        if (!database(false) || !db.prepare('SELECT 1 FROM bindings WHERE wid=?').get(id)) {
          if (stat(root + '/.relay-room')) item.error = '发现未绑定群聊目录，禁止自动接管'
          return item
        }
        const b = binding(id, root)
        const rows = db.prepare('SELECT * FROM heads WHERE sid=? ORDER BY rowid DESC').all(b.sid)
        item.rooms = rows.map(h => JSON.parse(open(b.secret, `label:${h.rid}:${h.token}`, h.label))).filter(r=>!r.dissolved)
        item.enabled = !!b.enabled
      } catch (err) { item.error = err.message }
      return item
    })
  }
  function load(wid, rid) {
    let previous
    const result = use(wid, b => {
      const h = current(b, rid)
      const dir = roomDir(b, rid), file = path.join(dir, h.token + '.room')
      const bytes = read(file, 128 * MiB + 28)
      const room = JSON.parse(open(b.secret, `room:${rid}:${h.token}`, bytes))
      check(room.id === rid && room.rev === h.rev, '房间版本与索引不一致')
      if (room.schemaVersion === 2) return room
      check(room.schemaVersion === undefined || room.schemaVersion === 1, '无法读取此版本的群聊，请升级插件')
      check(room.workspaceId === wid, '群聊与工作区绑定不匹配')
      // Keep the original token (part of the authenticated data). A prior failed
      // upgrade may have left a backup; only reuse an exact, regular-file copy.
      const backup = path.join(directory(dir, 'backups', true), h.token + '.room')
      if (!stat(backup)) create(backup, bytes)
      check(read(backup, bytes.length).equals(bytes), '群聊升级备份校验失败，已保留原数据')
      upgradeRoom(room)
      room.rev = commit(b, room, h, dir)
      previous = file
      return room
    }, true)
    discard(previous)
    return result
  }
  function commit(b, room, h, dir) {
    const rid = room.id, next = (h?.rev ?? 0) + 1
    const token = randomUUID()
    const payload = textBytes(JSON.stringify({ ...room, rev: next }), 128 * MiB)
    const label = JSON.stringify({ id: rid, name: room.name, archived: !!room.archived, dissolved:!!room.dissolved,
      anchorId: room.anchorId, pinned: !!room.settings?.pinned, muted: !!room.settings?.muted,
      hidePrivateSessions: room.settings?.hidePrivateSessions!==false, rev:next,
      activeJobWatches: (room.jobWatches || []).filter(w => w?.status === 'active').length,
      lastSeq: room.messages?.findLast(x=>x.channel==='public')?.seq || 0 })
    // Only a fully flushed snapshot can become the trusted committed head.
    create(path.join(dir, token + '.room'), seal(b.secret, `room:${rid}:${token}`, payload))
    db.prepare('INSERT OR REPLACE INTO heads VALUES(?,?,?,?,?)').run(b.sid, rid, next, token, seal(b.secret, `label:${rid}:${token}`, label))
    return next
  }
  function discard(previous) {
    if (previous) {
      try { validateFile(previous, Infinity); fs.unlinkSync(previous) } catch { /* Unreferenced ciphertext is never loaded. */ }
    }
  }
  function save(wid, room) {
    let previous
    const written=[]
    let rev
    try { rev = use(wid, b => {
      const rid = room.id
      const h = head(b, rid)
      check((room.rev ?? 0) === (h?.rev ?? 0), '群聊版本冲突，请刷新后再试')
      const dir = roomDir(b, rid, !h)
      for(const f of room.files||[]) if(staged.has(f)) {
        const entry=staged.get(f)
        const bytes=Buffer.isBuffer(entry)?entry:(
          check(
            (!entry.wid||entry.wid===wid)&&
            (!entry.rid||entry.rid===rid)&&
            entry.id===f.id&&
            entry.kind===f.kind&&
            entry.sha256===f.sha256&&
            entry.bytes.length===f.bytes,
            '待保存的文件与当前群聊或元数据不匹配'
          ),
          entry.bytes
        )
        const target=path.join(directory(dir,'assets',true),component(f.id))
        create(target,seal(b.secret,`asset:${rid}:${f.id}`,bytes))
        written.push(target)
      }
      if (h) previous = path.join(dir, h.token + '.room')
      return commit(b, room, h, dir)
    }, true) } catch(err) { written.forEach(discard); throw err }
    if(written.length) for(const f of room.files) staged.delete(f)
    room.rev = rev
    discard(previous)
    return room
  }
  // Both workspace heads share the same SQLite transaction. Copy ciphertext
  // under the destination key before switching the only authoritative head.
  function moveRoom(wid,target,room){
    const rid=room.id,written=[],old=[]
    check(wid!==target&&room.workspaceId===wid,'迁移来源无效')
    let next
    try{use(wid,source=>use(target,dest=>{
      const h=current(source,rid)
      check(h.rev===room.rev&&!head(dest,rid),'群聊版本变化或目标已存在同编号群聊')
      const from=roomDir(source,rid),to=roomDir(dest,rid,true)
      next=structuredClone(room);next.workspaceId=target;delete next.workspaceMove
      for(const f of next.files){
        const bytes=getFile(wid,rid,f)
        if(f.kind==='reference'){
          Object.assign(f,{kind:'snapshot',sourcePath:f.path,capturedAt:Date.now(),bytes:bytes.length,sha256:hash(bytes)})
          delete f.path
        }else old.push(path.join(directory(from,'assets'),component(f.id)))
        const file=path.join(directory(to,'assets',true),component(f.id)),aad=`asset:${rid}:${f.id}`
        if(!stat(file)){create(file,seal(dest.secret,aad,bytes));written.push(file)}
        check(open(dest.secret,aad,read(file,bytes.length+28)).equals(bytes),'迁移附件校验失败：'+f.name)
      }
      next.rev=commit(dest,next,h,to)
      db.prepare('DELETE FROM heads WHERE sid=? AND rid=?').run(source.sid,rid)
      old.push(path.join(from,h.token+'.room'))
    }),true)}catch(err){written.forEach(discard);throw err}
    old.forEach(discard)
    return next
  }
  function original(root,relative) {
    const file=projectPath(root,relative)
    check(stat(file),'原文件已移动或删除，请重新分享')
    validateFile(file,Infinity)
    return file
  }
  function getFile(wid, rid, file) {
    return use(wid, b => {
      current(b, rid)
      // Legacy encrypted snapshots may also have a path. Never reinterpret those as live files.
      if(file.kind==='reference')return read(original(b.root,file.path),32*MiB)
      const dir = directory(roomDir(b, rid), 'assets')
      const data = read(path.join(dir, component(file.id)), Math.max(32 * MiB, file.bytes || 0) + 28)
      const bytes = open(b.secret, `asset:${rid}:${file.id}`, data)
      check(hash(bytes) === file.sha256 && bytes.length === file.bytes, '群文件校验失败')
      return bytes
    })
  }
  function references(wid, paths, search=false, selected) {
    check(Array.isArray(paths)&&paths.length>0&&paths.every(p=>typeof p==='string'&&p.length>0),'请提供有效的工作区文件路径')
    return use(wid, b => {
      const matches=new Map(search?paths.filter(p=>!/[\\/]/.test(p)).map(p=>[p,[]]):[])
      // Bare names must be unique. Never choose the first match in an incomplete scan.
      if(matches.size){
        const dirs=[b.root]
        let remaining=12000
        for(const dir of dirs){
          const entries=fs.readdirSync(dir,{withFileTypes:true})
          remaining-=entries.length
          check(remaining>=0&&dirs.length<=512,'工作区较大，请用明确的相对路径发群（根目录用 ./文件名）')
          for(const entry of entries){
            if(entry.isFile())matches.get(entry.name)?.push(path.relative(b.root,path.join(dir,entry.name)))
            if(entry.isDirectory()&&!entry.name.startsWith('.')&&entry.name!=='node_modules')dirs.push(directory(dir,entry.name))
          }
        }
      }
      return paths.map((p,i)=>{
        let found=matches.get(p)
        if(found){
          check(found.length,`工作区未找到「${p}」。请将文件放入当前工作区，再从群文件分享相对路径；上传副本仅支持图片和 PDF、XLSX、CSV、TXT、MD（最多 8 MiB）。`)
          if(selected&&found.length>1){
            const item=selected[i]
            found=found.filter(relative=>{
              const info=stat(path.join(b.root,relative))
              return info?.size===item.size&&Math.abs(info.mtimeMs-item.lastModified)<2
            })
            check(found.length,`工作区内的「${p}」与所选文件大小或修改时间不符，请重新选择或在群文件中填写相对路径。`)
          }
          check(found.length===1,`「${p}」存在多个同名匹配，请在群文件中填写相对路径，例如 ${found[0].includes(path.sep)?found[0]:'./'+p}。`)
        }
        const file=original(b.root,found?found[0]:p.replace(/^\.[\\/]/,''))
        if(selected){
          const info=stat(file),item=selected[i]
          check(info?.size===item.size&&Math.abs(info.mtimeMs-item.lastModified)<2,'无法确认所选文件，请在群文件中填写工作区相对路径')
        }
        return {id:randomUUID(),kind:'reference',name:path.basename(file),path:path.relative(b.root,file).split(path.sep).join('/')}
      })
    })
  }
  function readProject(wid, relative) {
    return use(wid, b => {
      const bytes = read(projectPath(b.root, relative), 4 * MiB)
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      check(!text.includes('\0'), '不支持二进制文件')
      return { text, sha256: hash(bytes) }
    })
  }
  function writeProject(wid, relative, text, expected) {
    const bytes = textBytes(text, 4 * MiB)
    const fresh = expected === null || expected === ''
    check(fresh || (typeof expected === 'string' && /^[a-f0-9]{64}$/.test(expected)), '必须指定有效的文件基线')
    return use(wid, b => {
      const file = projectPath(b.root, relative, fresh)
      if (fresh) create(file, bytes)
      else {
        const old = validateFile(file, 4 * MiB)
        check((old.mode & 0o222) !== 0, '文件只读')
        const temp = path.join(path.dirname(file), `.relay-${randomUUID()}.tmp`)
        create(temp, bytes, old.mode & 0o777)
        try {
          check(hash(read(projectPath(b.root, relative), 4 * MiB)) === expected, '文件版本冲突，请重新读取')
          fs.renameSync(temp, file)
        } catch (err) {
          try { validateFile(temp, 4 * MiB); fs.unlinkSync(temp) } catch {}
          throw err
        }
      }
      return { sha256: hash(bytes) }
    }, true)
  }
  function exportFile(wid, rid, name, content) {
    return use(wid, b => {
      current(b, rid)
      const bytes = textBytes(content, 128 * MiB)
      const folder = directory(directory(b.root, 'RelayRoom', true), 'room-' + rid, true)
      const file = path.join(folder, component(name))
      create(file, bytes)
      return path.relative(b.root, file).split(path.sep).join('/')
    }, true)
  }
  function chatWidth(value) {
    const conn=database(value!==undefined)
    if(!conn)return 820
    conn.exec('CREATE TABLE IF NOT EXISTS room_layout (id INTEGER PRIMARY KEY, width INTEGER NOT NULL) STRICT')
    if(value!==undefined){
      check(Number.isSafeInteger(value)&&value>=360&&value<=8192,'无效的群聊宽度')
      conn.prepare('INSERT OR REPLACE INTO room_layout(id,width) VALUES(1,?)').run(value)
    }
    return conn.prepare('SELECT width FROM room_layout WHERE id=1').get()?.width??820
  }
  function releasedSessions(addIds) {
    const conn=database(Array.isArray(addIds)&&addIds.length>0)
    if(!conn)return []
    conn.exec('CREATE TABLE IF NOT EXISTS released_sessions (sid TEXT PRIMARY KEY) STRICT')
    if(Array.isArray(addIds)&&addIds.length){
      const stmt=conn.prepare('INSERT OR IGNORE INTO released_sessions(sid) VALUES(?)')
      for(const id of addIds){
        check(isDmId(id),'无效的成员会话标识')
        stmt.run(id)
      }
    }
    return conn.prepare('SELECT sid FROM released_sessions').all().map(x=>x.sid)
  }
  const defaultTemplates = [
    {
      id: 'multi', name: '多模型讨论', desc: '自动搭配不同模型从各自视角分析并互相补充，适合头脑风暴与综合问答。',
      members: [
        { name: '视角A', provider: '', model: '', effort: '', hint: '先给出结构清晰的主方案或核心结论，说明关键前提。' },
        { name: '视角B', provider: '', model: '', effort: '', hint: '从不同视角补充遗漏点、替代思路与潜在风险，避免重复。' },
        { name: '视角C', provider: '', model: '', effort: '', hint: '对比前述观点，提炼共识、分歧与可落地建议。' },
      ],
    },
    {
      id: 'review', name: '代码评审团', desc: '分工检查逻辑正确性、安全边界与可维护性，适合改前评审与疑难排错。',
      members: [
        { name: '主审', provider: '', model: '', effort: '', hint: '聚焦核心逻辑、正确性、回归风险与可复现证据。' },
        { name: '安全审查', provider: '', model: '', effort: '', hint: '重点检查边界条件、权限、错误处理、并发与数据安全。' },
        { name: '架构建议', provider: '', model: '', effort: '', hint: '关注模块职责、接口简洁度与长期维护成本，避免过度设计。' },
      ],
    },
    {
      id: 'debate', name: '方案辩论组', desc: '先立论再挑刺，最后收束决策，适合技术选型与复杂方案拍板。',
      members: [
        { name: '方案设计', provider: '', model: '', effort: '', hint: '提出清晰可执行的方案，给出收益、步骤与资源估算。' },
        { name: '质疑挑刺', provider: '', model: '', effort: '', hint: '专门寻找方案漏洞、隐含假设、反例与失败场景。' },
        { name: '综合裁决', provider: '', model: '', effort: '', hint: '权衡双方论据，给出取舍依据、风险缓解和最终建议。' },
      ],
    },
    {
      id: 'writing', name: '写作与审校', desc: '一位负责起草成文，一位负责逻辑润色与事实核对，适合文档、邮件与汇报。',
      members: [
        { name: '起草', provider: '', model: '', effort: '', hint: '紧扣目标受众和重点，写出清晰、自然、结构完整的正文。' },
        { name: '润色校对', provider: '', model: '', effort: '', hint: '检查逻辑衔接、表述精炼度、歧义与格式问题，给出具体修改建议。' },
      ],
    },
    {
      id: 'pipeline', name: '流水线协作', desc: '总控拆解派单、执行落地与后台监听、质检复查返工闭环，适合渲染/训练/视频制作/多阶段工程流水线。',
      members: [
        {
          name: '总导演', provider: '', model: '', effort: '',
          hint: '负责拆解阶段目标、用 relay delegate 向执行成员派单并协调节奏；收到质检或异常汇报后决定推进、返工或请人类拍板，不重复替执行方干活。',
          participate: true, canWatch: true, autoReply: true, canInvite: true, allowInvites: true, canDirect: true, allowDelegation: true, toolPolicy: 'project',
        },
        {
          name: '制作执行', provider: '', model: '', effort: '',
          hint: '负责具体工具执行与产物生成。启动长耗时后台脚本/渲染/训练后，严禁 sleep 轮询，立刻用 relay watch_job 或 wake_after 登记宿主监听并简短汇报；收到自动唤醒后先核验实际产出再用 relay outcome 交回。',
          participate: true, canWatch: true, autoReply: true, canInvite: true, allowInvites: true, canDirect: true, allowDelegation: true, toolPolicy: 'project',
        },
        {
          name: '质检审核', provider: '', model: '', effort: '',
          hint: '负责独立核验交付物完整性、质量与规范要求；检查通过用 relay review pass，发现问题用 relay review rework 明确指出返工项，遇关键取舍用 blocked 请人类确认。',
          participate: true, canWatch: true, autoReply: true, canInvite: true, allowInvites: true, canDirect: true, allowDelegation: true, toolPolicy: 'project',
        },
      ],
    },
  ]
  function normalizeTemplate(raw) {
    check(raw && typeof raw === 'object', '无效模板')
    const id = raw.id ? String(raw.id).trim() : 'tpl_' + randomUUID().slice(0, 8)
    check(/^[a-zA-Z0-9_-]{1,64}$/.test(id), '无效模板标识')
    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    check(name.length >= 1 && name.length <= 80, '模板名称需为 1 至 80 个字符')
    const desc = typeof raw.desc === 'string' ? raw.desc.trim() : ''
    check(desc.length <= 300, '模板说明不超过 300 个字符')
    check(Array.isArray(raw.members) && raw.members.length >= 1 && raw.members.length <= 20, '模板至少需要 1 位成员，最多 20 位')
    const seen = new Set()
    const members = raw.members.map(m => {
      check(m && typeof m === 'object', '无效模板成员')
      const mname = typeof m.name === 'string' ? m.name.trim() : ''
      check(mname.length >= 1 && mname.length <= 32, '成员名称需为 1 至 32 个字符')
      check(/^[\p{L}\p{N}_-]+$/u.test(mname) && !/^(all|user|system)$/i.test(mname), '昵称仅允许文字、数字、下划线和短横线，不能使用保留名称')
      const key = mname.toLowerCase()
      check(!seen.has(key), `模板中成员名称「${mname}」重复`)
      seen.add(key)
      const provider = typeof m.provider === 'string' ? m.provider.trim() : ''
      const model = typeof m.model === 'string' ? m.model.trim() : ''
      const effort = typeof m.effort === 'string' ? m.effort.trim() : ''
      const hint = typeof m.hint === 'string' ? m.hint.trim() : ''
      check(provider.length <= 256 && model.length <= 256 && effort.length <= 256 && hint.length <= 3000, '成员配置超出长度限制')
      check(Boolean(provider) === Boolean(model), '提供方和模型须同时选择或同时留空')
      check(m.agentPreset === undefined || typeof m.agentPreset === 'string', '成员会话模式必须为字符串')
      const agentPreset = m.agentPreset?.trim() || ''
      check(agentPreset.length <= 256, '成员会话模式超出长度限制')
      return { name: mname, provider, model, effort: model ? effort : '', hint, ...(agentPreset ? {agentPreset} : {}), ...memberPolicy(m) }
    })
    return { id, name, desc, members }
  }
  function templates(op) {
    const writing = op && op.mode && op.mode !== 'list'
    const conn = database(writing)
    const readCurrent = () => {
      if (!conn) return defaultTemplates.map(normalizeTemplate)
      conn.exec('CREATE TABLE IF NOT EXISTS room_templates (id INTEGER PRIMARY KEY, data TEXT NOT NULL) STRICT')
      const row = conn.prepare('SELECT data FROM room_templates WHERE id=1').get()
      if (!row) return defaultTemplates.map(normalizeTemplate)
      try {
        const parsed = JSON.parse(row.data)
        if (Array.isArray(parsed)) return parsed.map(normalizeTemplate)
      } catch { /* Never overwrite unreadable user templates on the next save. */ }
      throw Error('群聊模板格式无效，请核对原始数据')
    }
    if (op?.mode === 'reset') {
      conn.exec('CREATE TABLE IF NOT EXISTS room_templates (id INTEGER PRIMARY KEY, data TEXT NOT NULL) STRICT')
      conn.prepare('DELETE FROM room_templates WHERE id=1').run()
      return defaultTemplates.map(normalizeTemplate)
    }
    const list = readCurrent()
    if (!writing) return list
    let next
    if (op.mode === 'save') {
      const item = normalizeTemplate(op.template)
      const idx = list.findIndex(x => x.id === item.id)
      if (idx >= 0) {
        // Older editors omit the preset. An explicit empty string means follow default.
        const prior = new Map(list[idx].members.map(m=>[m.name.toLowerCase(),m]))
        item.members.forEach((m,i)=>{
          const old=prior.get(m.name.toLowerCase()),input=op.template.members[i]
          if(!old)return
          if(input.agentPreset===undefined && old.agentPreset)m.agentPreset=old.agentPreset
          for(const key of Object.keys(memberPolicy(old)))if(input[key]===undefined)m[key]=old[key]
        })
        next = list.map((x, i) => i === idx ? item : x)
      } else {
        check(list.length < 50, '最多保存 50 个模板')
        next = [item, ...list]
      }
    } else if (op.mode === 'delete') {
      const id = typeof op.id === 'string' ? op.id.trim() : ''
      check(/^[a-zA-Z0-9_-]{1,64}$/.test(id), '无效模板标识')
      next = list.filter(x => x.id !== id)
    } else {
      throw Error('未知模板操作')
    }
    conn.prepare('INSERT OR REPLACE INTO room_templates(id,data) VALUES(1,?)').run(JSON.stringify(next))
    return next
  }
  function deliveredFile(wid, filePath) {
    const root = cwd(wid)
    check(typeof filePath === 'string' && filePath.trim() && !filePath.includes('\0') && !/^(?:\\\\|\/\/)/.test(filePath) && filePath.length <= 4096, '无效的交付文件路径')
    const resolved = path.resolve(root, filePath)
    const parts = path.relative(path.parse(resolved).root, resolved).split(path.sep).filter(Boolean)
    check(!parts.some(p => /^(?:\.relay-room|\.git|\.dsh|\.ssh|\.env(?:\..*)?|\.credentials.*|\.npmrc|\.aws|\.gnupg|\.hg|\.svn|.*\.asar)$/i.test(p)), '禁止访问内部数据或敏感目录')
    check(!protectedRoots.some(p => under(p, resolved) || equal(p, resolved)), '禁止访问受保护目录')
    check(stat(resolved), '原文件已移动或删除')
    validateFile(resolved, Infinity)
    return resolved
  }
  function dispose() { if (!closed) { closed = true; db?.close() } }
  function roomGeneratedImage(wid, text, offset) {
    if (typeof text === 'number') return generatedImage(wid, text)
    return use(wid, b => generatedImage(text, offset, b.root))
  }
  return { get imageLimits(){return ctx.attachments?.imageLimits}, list, enable, load, save, moveRoom, cwd, stageImage, stageDocument, snapshotFile, references, deliveredFile, getFile, generatedImage: roomGeneratedImage, readProject, writeProject, exportFile, chatWidth, releasedSessions, templates, dispose }
}
