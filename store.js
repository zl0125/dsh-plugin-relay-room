// The workspace owns encrypted snapshots; only the trusted host owns keys and
// commit pointers. Never open a database or trust runnable state from a checkout.
import { DatabaseSync } from 'node:sqlite'
import { createHash, createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import * as fs from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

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
// Owner-only preview of a generated image referenced in a saved reply.
// Do not expose a general-purpose local file reader to the web client.
export function generatedImage(text,offset){
  check(Number.isSafeInteger(offset)&&offset>=0&&offset<text.length,'无效的图片位置')
  const match=/^!\[[^\]\n]*\]\(<?((?:file:\/\/\/|[a-z]:[\\/]|\/)[^<>\r\n]*?\.(?:png|jpe?g|webp|gif))>?\)/i.exec(text.slice(offset))
  check(match,'没有可预览的本地图片')
  const file=path.resolve(/^file:/i.test(match[1])?fileURLToPath(match[1]):match[1])
  const root=path.join(homedir(),'.gemini','antigravity-cli','brain')
  const parts=path.relative(root,file).split(path.sep)
  check(under(root,file)&&parts.length===2&&/^[a-f0-9-]{36}$/i.test(parts[0]),'仅预览生图目录中的图片')
  const name=component(parts[1]),bytes=read(file,20*MiB)
  const sig=bytes.subarray(0,12).toString('hex')
  const type=sig.startsWith('ffd8ff')?'jpeg':sig.startsWith('89504e470d0a1a0a')?'png':/^47494638(37|39)61/.test(sig)?'gif':/^52494646.{8}57454250/.test(sig)?'webp':null
  check(type,'不是支持的图片格式')
  return {name,mediaType:'image/'+type,base64:bytes.toString('base64')}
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

export function createStore(ctx, privateRoot = path.join(dshHome, 'data', 'relay-room')) {
  let db, closed = false
  check(path.isAbsolute(privateRoot), '缺少可信 DSH 数据目录')
  const protectedRoots = [privateRoot, dshHome, process.env.DSH_PROFILE_DIR, process.env.DSH_INSTALL_DIR, process.env.DSH_NODE_EXECUTABLE]
    .filter(p => p && path.isAbsolute(p)).map(p => {
      try { return fs.realpathSync.native(p) } catch { return path.normalize(p) }
    })
  function workspace(id) {
    check(!closed, '群聊存储已关闭')
    const w = ctx.workspaceRegistry.get(id)
    check(w && w.id === id && path.isAbsolute(w.path), '工作区未注册')
    const root = fs.realpathSync.native(w.path)
    check(stat(root)?.isDirectory() && equal(root, w.path), '工作区丢失或路径已变化')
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
    return ctx.workspaceRegistry.list().map(({ id, path, title }) => {
      const item = { id, title, path, enabled: false, rooms: [] }
      try {
        const root = workspace(id)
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
    return use(wid, b => {
      const h = current(b, rid)
      const file = path.join(roomDir(b, rid), h.token + '.room')
      const room = JSON.parse(open(b.secret, `room:${rid}:${h.token}`, read(file, 128 * MiB + 28)))
      check(room.id === rid && room.rev === h.rev, '房间版本与索引不一致')
      return room
    }, true)
  }
  function save(wid, room) {
    let previous
    const rev = use(wid, b => {
      const rid = room.id
      const h = head(b, rid)
      check((room.rev ?? 0) === (h?.rev ?? 0), '群聊版本冲突，请刷新后再试')
      const next = (h?.rev ?? 0) + 1
      const dir = roomDir(b, rid, !h)
      if (h) previous = path.join(dir, h.token + '.room')
      const token = randomUUID()
      const payload = textBytes(JSON.stringify({ ...room, rev: next }), 128 * MiB)
      const label = JSON.stringify({ id: rid, name: room.name, archived: !!room.archived, dissolved:!!room.dissolved,
        anchorId: room.anchorId, pinned: !!room.settings?.pinned, muted: !!room.settings?.muted,
        hidePrivateSessions: room.settings?.hidePrivateSessions!==false, rev:next,
        lastSeq: room.messages?.findLast(x=>x.channel==='public')?.seq || 0 })
      // Only a fully flushed snapshot can become the trusted committed head.
      create(path.join(dir, token + '.room'), seal(b.secret, `room:${rid}:${token}`, payload))
      db.prepare('INSERT OR REPLACE INTO heads VALUES(?,?,?,?,?)').run(b.sid, rid, next, token, seal(b.secret, `label:${rid}:${token}`, label))
      return next
    }, true)
    room.rev = rev
    if (previous) {
      try { validateFile(previous, Infinity); fs.unlinkSync(previous) } catch { /* Unreferenced ciphertext is never loaded. */ }
    }
    return room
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
      const data = read(path.join(dir, component(file.id)), 32 * MiB + 28)
      const bytes = open(b.secret, `asset:${rid}:${file.id}`, data)
      check(hash(bytes) === file.sha256 && bytes.length === file.bytes, '群文件校验失败')
      return bytes
    })
  }
  function references(wid, paths, search=false, selected) {
    check(Array.isArray(paths)&&paths.length>0&&paths.length<=8&&paths.every(p=>typeof p==='string'&&p.length>0),'请提供 1–8 个工作区文件路径，不支持上传副本')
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
        const found=matches.get(p)
        check(!found||found.length===1,'文件未找到或存在同名文件，请用户指定工作区相对路径（根目录用 ./文件名）')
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
  function dispose() { if (!closed) { closed = true; db?.close() } }
  return { list, enable, load, save, cwd: workspace, references, getFile, generatedImage, readProject, writeProject, exportFile, chatWidth, dispose }
}
