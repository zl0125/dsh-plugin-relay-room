import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createStore, decodeDocument } from '../store.js'
import { createRoom } from '../room.js'
import { compareFiles } from '../versions.js'

const MiB = 1024 * 1024
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function makeStoreEnv(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-versions-'))
  const wsA = path.join(base, 'ws-a')
  const wsB = path.join(base, 'ws-b')
  const priv = path.join(base, 'private')
  fs.mkdirSync(wsA)
  fs.mkdirSync(wsB)
  const map = new Map([
    ['w1', { id: 'w1', path: wsA, title: 'A' }],
    ['w2', { id: 'w2', path: wsB, title: 'B' }],
  ])
  const ctx = { workspaceRegistry: { get: id => map.get(id), list: () => [...map.values()] } }
  const store = createStore(ctx, priv)
  store.enable('w1', true)
  store.enable('w2', true)
  t.after(() => {
    store.dispose()
    fs.rmSync(base, { recursive: true, force: true })
  })
  return { base, wsA, wsB, priv, store }
}

// Minimal uncompressed ZIP builder for testing xlsx structure validation.
function makeZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, 'utf8')
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    const local = Buffer.alloc(30 + nameBuf.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(dataBuf.length, 18)
    local.writeUInt32LE(dataBuf.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    nameBuf.copy(local, 30)
    locals.push(local, dataBuf)

    const cd = Buffer.alloc(46 + nameBuf.length)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt32LE(dataBuf.length, 20)
    cd.writeUInt32LE(dataBuf.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt32LE(offset, 42)
    nameBuf.copy(cd, 46)
    centrals.push(cd)
    offset += local.length + dataBuf.length
  }
  const cdBuf = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cdBuf, eocd])
}

test('snapshotFile captures encrypted immutable versions while keeping live reference dynamic', t => {
  const { wsA, store } = makeStoreEnv(t)
  const target = path.join(wsA, 'notes.md')
  fs.writeFileSync(target, 'line 1\nline 2\nline 3\n')

  const room = createRoom('w1', { name: 'r1', members: [{ name: 'A' }] })
  const [ref] = store.references('w1', ['notes.md'])
  ref.seq = 1
  room.files.push(ref)
  store.save('w1', room)

  const snap1 = store.snapshotFile('w1', room.id, ref)
  assert.equal(snap1.kind, 'snapshot')
  assert.equal(snap1.name, 'notes.md')
  assert.equal(snap1.sourceId, ref.id)
  assert.equal(snap1.sourcePath, 'notes.md')
  assert.equal(snap1.bytes, Buffer.byteLength('line 1\nline 2\nline 3\n'))
  assert.equal(snap1.sha256, sha(Buffer.from('line 1\nline 2\nline 3\n')))
  assert.equal('path' in snap1, false)
  snap1.seq = 2
  room.files.push(snap1)
  store.save('w1', room)

  // Verify encrypted on disk (no plaintext leak in asset file).
  const assetPath = path.join(wsA, '.relay-room', 'rooms', sha(room.id), 'assets', snap1.id)
  const rawAsset = fs.readFileSync(assetPath)
  assert.equal(rawAsset.includes(Buffer.from('line 2')), false)

  // Update the live workspace file and snapshot again.
  fs.writeFileSync(target, 'line 1\nline 2 updated\nline 3\nline 4\n')
  assert.equal(store.getFile('w1', room.id, ref).toString('utf8'), 'line 1\nline 2 updated\nline 3\nline 4\n')
  assert.equal(store.getFile('w1', room.id, snap1).toString('utf8'), 'line 1\nline 2\nline 3\n')

  const snap2 = store.snapshotFile('w1', room.id, ref)
  snap2.seq = 3
  room.files.push(snap2)
  store.save('w1', room)

  const bytes1 = store.getFile('w1', room.id, snap1)
  const bytes2 = store.getFile('w1', room.id, snap2)
  const diff = compareFiles(bytes1, bytes2)
  assert.equal(diff.kind, 'text')
  assert.equal(diff.equal, false)
  assert.equal(diff.added, 2)
  assert.equal(diff.deleted, 1)
  assert.ok(diff.lines.some(l => l.type === 'del' && l.text === 'line 2'))
  assert.ok(diff.lines.some(l => l.type === 'add' && l.text === 'line 2 updated'))
  assert.ok(diff.lines.some(l => l.type === 'add' && l.text === 'line 4'))

  // Corrupting ciphertext or expected metadata fails verification.
  assert.throws(() => store.getFile('w1', room.id, { ...snap1, sha256: '0'.repeat(64) }), /校验失败/)
  const tampered = Buffer.from(rawAsset)
  tampered[tampered.length - 1] ^= 0xff
  fs.writeFileSync(assetPath, tampered)
  assert.throws(() => store.getFile('w1', room.id, snap1))
})

test('snapshotFile enforces room isolation, workspace isolation, path checks, and size limit', t => {
  const { base, wsA, wsB, store } = makeStoreEnv(t)
  const fileA = path.join(wsA, 'doc.txt')
  fs.writeFileSync(fileA, 'alpha')
  fs.writeFileSync(path.join(wsB, 'doc.txt'), 'beta')
  fs.writeFileSync(path.join(base, 'outside.txt'), 'secret')

  const roomA = createRoom('w1', { name: 'rA', members: [{ name: 'A' }] })
  const roomB = createRoom('w1', { name: 'rB', members: [{ name: 'A' }] })
  const roomW2 = createRoom('w2', { name: 'rW2', members: [{ name: 'A' }] })
  store.save('w1', roomA)
  store.save('w1', roomB)
  store.save('w2', roomW2)

  const [ref] = store.references('w1', ['doc.txt'])
  const snapA = store.snapshotFile('w1', roomA.id, ref)

  // Cannot save room A snapshot into room B or workspace 2.
  roomB.files.push(snapA)
  assert.throws(() => store.save('w1', roomB), /不匹配/)
  roomB.files.pop()

  roomW2.files.push(snapA)
  assert.throws(() => store.save('w2', roomW2), /不匹配/)
  roomW2.files.pop()

  // Saving into room A succeeds; reading from room B or workspace 2 fails.
  roomA.files.push(snapA)
  store.save('w1', roomA)
  assert.equal(store.getFile('w1', roomA.id, snapA).toString('utf8'), 'alpha')
  assert.throws(() => store.getFile('w1', roomB.id, snapA))
  assert.throws(() => store.getFile('w2', roomW2.id, snapA))

  // Even copying the ciphertext into room B fails AAD verification.
  const srcAsset = path.join(wsA, '.relay-room', 'rooms', sha(roomA.id), 'assets', snapA.id)
  const dstDir = path.join(wsA, '.relay-room', 'rooms', sha(roomB.id), 'assets')
  fs.mkdirSync(dstDir, { recursive: true })
  fs.copyFileSync(srcAsset, path.join(dstDir, snapA.id))
  assert.throws(() => store.getFile('w1', roomB.id, snapA))

  // Rejects non-reference files, traversal, sensitive dirs, and mutated staged metadata.
  assert.throws(() => store.snapshotFile('w1', roomA.id, snapA), /仅支持/)
  assert.throws(() => store.snapshotFile('w1', roomA.id, { id: 'x', kind: 'reference', path: '../outside.txt' }), /无效的文件名或路径/)
  assert.throws(() => store.snapshotFile('w1', roomA.id, { id: 'x', kind: 'reference', path: '.env' }), /禁止访问/)
  assert.throws(() => store.snapshotFile('w1', roomA.id, { id: 'x', kind: 'reference', path: '.relay-room/workspace.id' }), /禁止访问/)

  // Size limit (> 32 MiB).
  const big = path.join(wsA, 'big.bin')
  fs.writeFileSync(big, Buffer.alloc(32 * MiB + 1, 0x41))
  const [bigRef] = store.references('w1', ['big.bin'])
  assert.throws(() => store.snapshotFile('w1', roomA.id, bigRef), /大小限制/)
  fs.unlinkSync(big)

  // Hardlink rejection.
  const hard = path.join(wsA, 'hard.txt')
  fs.linkSync(fileA, hard)
  assert.throws(() => store.snapshotFile('w1', roomA.id, { id: 'h1', kind: 'reference', path: 'hard.txt' }), /普通文件或包含链接/)
  fs.unlinkSync(hard)
})

test('stageDocument validates pdf/xlsx/csv/txt/md copies and stores encrypted snapshots', t => {
  const { wsA, store } = makeStoreEnv(t)
  const room = createRoom('w1', { name: 'docs', members: [{ name: 'A' }] })

  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'latin1')
  const xlsxBytes = makeZip([
    ['[Content_Types].xml', '<Types/>'],
    ['xl/workbook.xml', '<workbook/>'],
  ])
  const csvBytes = Buffer.from('\ufeffa,b\n1,2\n', 'utf8')
  const txtBytes = Buffer.from('hello 世界\n', 'utf8')
  const mdBytes = Buffer.from('# Title\n\nbody\n', 'utf8')

  const staged = [
    store.stageDocument({ name: 'Report.PDF', base64: pdfBytes.toString('base64') }),
    store.stageDocument({ name: 'Sheet.xlsx', base64: xlsxBytes.toString('base64') }),
    store.stageDocument({ name: 'data.csv', base64: csvBytes.toString('base64') }),
    store.stageDocument({ name: 'empty.txt', base64: '' }),
    store.stageDocument({ name: 'notes.txt', base64: txtBytes.toString('base64') }),
    store.stageDocument({ name: 'README.MD', base64: mdBytes.toString('base64') }),
  ]

  assert.equal(staged[0].name, 'Report.pdf')
  assert.equal(staged[0].mediaType, 'application/pdf')
  assert.equal(staged[1].mediaType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  assert.equal(staged[5].name, 'README.md')
  for (const f of staged) {
    assert.equal(f.kind, 'snapshot')
    f.seq = room.files.length + 1
    room.files.push(f)
  }
  store.save('w1', room)

  assert.deepEqual(store.getFile('w1', room.id, staged[0]), pdfBytes)
  assert.deepEqual(store.getFile('w1', room.id, staged[1]), xlsxBytes)
  assert.deepEqual(store.getFile('w1', room.id, staged[2]), csvBytes)
  assert.deepEqual(store.getFile('w1', room.id, staged[3]), Buffer.alloc(0))
  assert.deepEqual(store.getFile('w1', room.id, staged[4]), txtBytes)
  assert.deepEqual(store.getFile('w1', room.id, staged[5]), mdBytes)

  const asset = path.join(wsA, '.relay-room', 'rooms', sha(room.id), 'assets', staged[4].id)
  assert.equal(fs.readFileSync(asset).includes(Buffer.from('hello')), false)

  // Format, filename, encoding, and size rejections.
  assert.throws(() => decodeDocument({ name: 'bad.exe', base64: txtBytes.toString('base64') }), /仅支持/)
  assert.throws(() => decodeDocument({ name: 'bad.html', base64: txtBytes.toString('base64') }), /仅支持/)
  assert.throws(() => decodeDocument({ name: 'dir/notes.txt', base64: txtBytes.toString('base64') }), /无效的文件名/)
  assert.throws(() => decodeDocument({ name: '../notes.txt', base64: txtBytes.toString('base64') }), /无效的文件名/)
  assert.throws(() => decodeDocument({ name: 'CON.txt', base64: txtBytes.toString('base64') }), /无效的文件名/)
  assert.throws(() => decodeDocument({ name: '.txt', base64: '' }), /无效的文件名/)
  assert.throws(() => decodeDocument({ name: 'fake.pdf', base64: txtBytes.toString('base64') }), /PDF/)
  const docxLike = makeZip([['[Content_Types].xml', '<Types/>'], ['word/document.xml', '<doc/>']])
  assert.throws(() => decodeDocument({ name: 'fake.xlsx', base64: docxLike.toString('base64') }), /XLSX/)
  assert.throws(() => decodeDocument({ name: 'bad.txt', base64: Buffer.from([0xff, 0xfe]).toString('base64') }), /UTF-8/)
  assert.throws(() => decodeDocument({ name: 'nul.csv', base64: txtBytes.toString('base64') }), /无效的文件名/)
  assert.throws(() => decodeDocument({ name: 'nullbyte.csv', base64: Buffer.from('a\0b').toString('base64') }), /空字节/)
  assert.throws(() => decodeDocument({ name: 'ws.txt', base64: 'YWJj\n' }), /Base64/)
  assert.throws(() => decodeDocument({ name: 'huge.txt', base64: Buffer.alloc(8 * MiB + 1, 0x61).toString('base64') }), /过大/)
})

test('compareFiles produces bounded text diffs, fallback pagination, and binary change evidence', () => {
  // Identical text.
  const same = compareFiles(Buffer.from('a\nb'), Buffer.from('a\nb'))
  assert.equal(same.kind, 'text')
  assert.equal(same.equal, true)
  assert.equal(same.total, 0)
  assert.deepEqual(same.lines, [])

  // Trailing newline and CRLF differences are visible.
  const eol = compareFiles(Buffer.from('a'), Buffer.from('a\n'))
  assert.equal(eol.equal, false)
  assert.equal(eol.added, 1)
  assert.equal(eol.deleted, 0)

  const crlf = compareFiles(Buffer.from('a\nb'), Buffer.from('a\r\nb'))
  assert.equal(crlf.equal, false)
  assert.equal(crlf.added, 1)
  assert.equal(crlf.deleted, 1)

  // Pagination & line clipping.
  const longA = Buffer.from(['h1', 'h2', 'h3', 'x'.repeat(700), 't1', 't2', 't3'].join('\n'))
  const longB = Buffer.from(['h1', 'h2', 'h3', 'y'.repeat(700), 'extra', 't1', 't2', 't3'].join('\n'))
  const page1 = compareFiles(longA, longB, { offset: 0, limit: 3 })
  assert.equal(page1.kind, 'text')
  assert.equal(page1.added, 2)
  assert.equal(page1.deleted, 1)
  assert.equal(page1.truncated, true)
  assert.equal(page1.lines.length, 3)
  assert.equal(page1.nextOffset, 3)

  const page2 = compareFiles(longA, longB, { offset: page1.nextOffset, limit: 10 })
  assert.equal(page2.nextOffset, null)
  assert.ok(page1.lines.some(l => l.type === 'del' && l.clipped === true && l.text.length === 500))
  assert.ok(page2.lines.some(l => l.type === 'add' && l.clipped === true && l.text.length === 500))
  assert.ok(page2.lines.some(l => l.type === 'add' && l.text === 'extra'))

  // Tricky Myers cases: repeated lines, empty-to-nonempty, nonempty-to-empty, interleaved hunks.
  const cases = [
    ['', 'a\nb'],
    ['a\nb', ''],
    ['x', 'y\nz'],
    ['a\nb\na\nc\na', 'a\nd\na\na\ne'],
    ['1\n2\n3\n4\n5\n6\n7\n8', '1\nX\n3\n4\n5\n6\nY\n8'],
  ]
  for (const [sa, sb] of cases) {
    const res = compareFiles(Buffer.from(sa), Buffer.from(sb), { limit: 200 })
    assert.equal(res.kind, 'text')
    assert.equal(res.approximate, false)
    assert.equal(res.nextOffset, null)
    const delCount = res.lines.filter(l => l.type === 'del').length
    const addCount = res.lines.filter(l => l.type === 'add').length
    assert.equal(delCount, res.deleted)
    assert.equal(addCount, res.added)
  }

  // Large diff (> MAX_DIFF_D) triggers bounded approximate fallback without failing.
  const bigA = Buffer.from(Array.from({ length: 500 }, (_, i) => `old-${i}`).join('\n'))
  const bigB = Buffer.from(Array.from({ length: 500 }, (_, i) => `new-${i}`).join('\n'))
  const fallback = compareFiles(bigA, bigB, { offset: 0, limit: 5 })
  assert.equal(fallback.kind, 'text')
  assert.equal(fallback.approximate, true)
  assert.equal(fallback.reason, 'diff_too_large')
  assert.equal(fallback.deleted, 500)
  assert.equal(fallback.added, 500)
  assert.equal(fallback.lines.length, 5)
  assert.equal(fallback.nextOffset, 5)

  // Binary evidence (PDF header + binary bytes, pure deletion does not leak suffix).
  const binA = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0xff])])
  const binB = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from([0x00, 0x01, 0x99, 0x03, 0x04, 0xff])])
  const binDiff = compareFiles(binA, binB)
  assert.equal(binDiff.kind, 'binary')
  assert.equal(binDiff.equal, false)
  assert.equal(binDiff.reason, 'binary')
  assert.equal(binDiff.before.format, 'pdf')
  assert.equal(binDiff.commonPrefixBytes, 11)
  assert.equal(binDiff.commonSuffixBytes, 3)
  assert.deepEqual(binDiff.changedSpan, { start: 11, oldLength: 1, newLength: 1 })
  assert.equal(binDiff.changedBytes, 1)
  assert.deepEqual(binDiff.ranges, [{ offset: 11, beforeHex: '02', afterHex: '99' }])

  const delBin = compareFiles(Buffer.from([0x00, 1, 2, 3, 4, 5]), Buffer.from([0x00, 1, 2, 5]))
  assert.equal(delBin.kind, 'binary')
  assert.deepEqual(delBin.ranges, [{ offset: 3, beforeHex: '0304', afterHex: '' }])

  // Identical binary.
  const sameBin = compareFiles(binA, binA)
  assert.equal(sameBin.kind, 'binary')
  assert.equal(sameBin.equal, true)
  assert.equal(sameBin.changedBytes, 0)

  // Text > 4 MiB falls back to binary evidence cleanly.
  const hugeTxtA = Buffer.alloc(4 * MiB + 10, 0x61)
  const hugeTxtB = Buffer.from(hugeTxtA)
  hugeTxtB[hugeTxtB.length - 1] = 0x62
  const hugeDiff = compareFiles(hugeTxtA, hugeTxtB)
  assert.equal(hugeDiff.kind, 'binary')
  assert.equal(hugeDiff.reason, 'text_too_large')
  assert.equal(hugeDiff.changedBytes, 1)

  // Invalid inputs rejected.
  assert.throws(() => compareFiles('abc', 'def'))
  assert.throws(() => compareFiles(Buffer.from('a'), Buffer.from('b'), { offset: -1 }))
  assert.throws(() => compareFiles(Buffer.from('a'), Buffer.from('b'), { limit: 0 }))
})
