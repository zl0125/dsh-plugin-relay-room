import { createHash } from 'node:crypto'

const MiB = 1024 * 1024
const MAX_FILE_BYTES = 32 * MiB
const MAX_TEXT_BYTES = 4 * MiB
const MAX_DIFF_D = 400
const MAX_DIFF_TOTAL_LINES = 20000
const MAX_LINE_CHARS = 500
const CONTEXT_LINES = 2
const DEFAULT_TEXT_LIMIT = 80
const MAX_TEXT_LIMIT = 200
const BINARY_CHUNK_BYTES = 16
const DEFAULT_BINARY_LIMIT = 16
const MAX_BINARY_LIMIT = 32
const MAX_BINARY_SAMPLE_RANGES = 64

const check = (ok, reason) => { if (!ok) throw new Error(reason) }
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

function toBuffer(input) {
  check(Buffer.isBuffer(input) || input instanceof Uint8Array, '需要有效的二进制文件内容')
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input.buffer, input.byteOffset, input.byteLength)
  check(buf.length <= MAX_FILE_BYTES, '文件超过差异比较大小限制')
  return buf
}

function tryDecodeUtf8(buf) {
  if (buf.length > MAX_TEXT_BYTES) return { ok: false, reason: 'text_too_large' }
  if (buf.includes(0)) return { ok: false, reason: 'binary' }
  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf) }
  } catch {
    return { ok: false, reason: 'binary' }
  }
}

function splitLines(text) {
  return text.length === 0 ? [] : text.split('\n')
}

function clipLine(text) {
  if (text.length <= MAX_LINE_CHARS) return { text, clipped: false }
  return { text: text.slice(0, MAX_LINE_CHARS), clipped: true }
}

function detectFormat(buf) {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf'
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) {
    const marker = buf.subarray(0, Math.min(buf.length, 65536))
    if (marker.includes('xl/')) return 'xlsx'
    return 'zip'
  }
  const sig = buf.subarray(0, 12).toString('hex')
  if (sig.startsWith('89504e470d0a1a0a')) return 'png'
  if (sig.startsWith('ffd8ff')) return 'jpeg'
  if (/^47494638(37|39)61/.test(sig)) return 'gif'
  if (/^52494646.{8}57454250/.test(sig)) return 'webp'
  return 'unknown'
}

// Myers O((N+M)D) line diff bounded by maxD edit steps.
function myersDiff(a, b, maxD) {
  const n = a.length, m = b.length
  const limit = Math.min(n + m, maxD)
  const off = limit
  const v = new Int32Array(2 * limit + 1)
  const trace = []
  let found = -1
  for (let d = 0; d <= limit; d++) {
    trace.push(v.slice(off - d, off + d + 1))
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])
      let x = down ? v[off + k + 1] : v[off + k - 1] + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) { x++; y++ }
      v[off + k] = x
      if (x === n && y === m) { found = d; break }
    }
    if (found >= 0) break
  }
  if (found < 0) return null
  const edits = []
  let x = n, y = m
  for (let d = found; d >= 0; d--) {
    const snap = trace[d]
    const getV = k => snap[k + d]
    const k = x - y
    const prevK = (k === -d || (k !== d && getV(k - 1) < getV(k + 1))) ? k + 1 : k - 1
    const prevX = d === 0 ? 0 : getV(prevK)
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      edits.push({ type: 'context', oldIdx: x - 1, newIdx: y - 1 })
      x--; y--
    }
    if (d > 0) {
      if (x === prevX) {
        edits.push({ type: 'add', oldIdx: null, newIdx: y - 1 })
        y--
      } else {
        edits.push({ type: 'del', oldIdx: x - 1, newIdx: null })
        x--
      }
    }
  }
  edits.reverse()
  return edits
}

function compareText(a, b, shaA, shaB, textA, textB, offset, limit) {
  const linesA = splitLines(textA)
  const linesB = splitLines(textB)
  const before = { bytes: a.length, sha256: shaA, lines: linesA.length }
  const after = { bytes: b.length, sha256: shaB, lines: linesB.length }
  const byteDelta = b.length - a.length

  if (a.length === b.length && a.equals(b)) {
    return {
      kind: 'text',
      equal: true,
      before,
      after,
      byteDelta: 0,
      added: 0,
      deleted: 0,
      approximate: false,
      offset,
      limit,
      total: 0,
      nextOffset: null,
      truncated: false,
      lines: [],
    }
  }

  let prefix = 0
  const minLen = Math.min(linesA.length, linesB.length)
  while (prefix < minLen && linesA[prefix] === linesB[prefix]) prefix++

  let suffix = 0
  while (
    suffix < linesA.length - prefix &&
    suffix < linesB.length - prefix &&
    linesA[linesA.length - 1 - suffix] === linesB[linesB.length - 1 - suffix]
  ) suffix++

  const midA = linesA.slice(prefix, linesA.length - suffix)
  const midB = linesB.slice(prefix, linesB.length - suffix)

  const canMyers = midA.length + midB.length <= MAX_DIFF_TOTAL_LINES
  const edits = canMyers ? myersDiff(midA, midB, MAX_DIFF_D) : null

  if (!edits) {
    // Bounded positional replacement fallback when diff exceeds edit/size budget.
    const added = midB.length
    const deleted = midA.length
    const leadCtx = Math.min(CONTEXT_LINES, prefix)
    const trailCtx = Math.min(CONTEXT_LINES, suffix)
    const leadStart = prefix - leadCtx
    const trailStartA = linesA.length - suffix
    const trailStartB = linesB.length - suffix
    const total = leadCtx + deleted + added + trailCtx
    const end = Math.min(total, offset + limit)
    const page = []
    for (let i = offset; i < end; i++) {
      let entry
      if (i < leadCtx) {
        const idx = leadStart + i
        const { text, clipped } = clipLine(linesA[idx])
        entry = { type: 'context', oldLine: idx + 1, newLine: idx + 1, text, ...(clipped ? { clipped: true } : {}) }
      } else if (i < leadCtx + deleted) {
        const idx = prefix + (i - leadCtx)
        const { text, clipped } = clipLine(linesA[idx])
        entry = { type: 'del', oldLine: idx + 1, newLine: null, text, ...(clipped ? { clipped: true } : {}) }
      } else if (i < leadCtx + deleted + added) {
        const idx = prefix + (i - leadCtx - deleted)
        const { text, clipped } = clipLine(linesB[idx])
        entry = { type: 'add', oldLine: null, newLine: idx + 1, text, ...(clipped ? { clipped: true } : {}) }
      } else {
        const rel = i - leadCtx - deleted - added
        const { text, clipped } = clipLine(linesA[trailStartA + rel])
        entry = { type: 'context', oldLine: trailStartA + rel + 1, newLine: trailStartB + rel + 1, text, ...(clipped ? { clipped: true } : {}) }
      }
      page.push(entry)
    }
    const nextOffset = end < total ? end : null
    return {
      kind: 'text',
      equal: false,
      before,
      after,
      byteDelta,
      added,
      deleted,
      approximate: true,
      reason: 'diff_too_large',
      offset,
      limit,
      total,
      nextOffset,
      truncated: true,
      lines: page,
    }
  }

  let added = 0, deleted = 0
  for (const e of edits) {
    if (e.type === 'add') added++
    else if (e.type === 'del') deleted++
  }

  // Keep only edits and up to CONTEXT_LINES surrounding unchanged lines.
  const keep = new Uint8Array(edits.length)
  for (let i = 0; i < edits.length; i++) {
    if (edits[i].type === 'context') continue
    const lo = Math.max(0, i - CONTEXT_LINES)
    const hi = Math.min(edits.length - 1, i + CONTEXT_LINES)
    for (let j = lo; j <= hi; j++) keep[j] = 1
  }

  const all = []
  const leadCtx = Math.min(CONTEXT_LINES, prefix)
  for (let i = prefix - leadCtx; i < prefix; i++) {
    all.push({ type: 'context', oldLine: i + 1, newLine: i + 1, raw: linesA[i] })
  }
  for (let i = 0; i < edits.length; i++) {
    if (!keep[i]) continue
    const e = edits[i]
    if (e.type === 'context') {
      all.push({ type: 'context', oldLine: prefix + e.oldIdx + 1, newLine: prefix + e.newIdx + 1, raw: linesA[prefix + e.oldIdx] })
    } else if (e.type === 'del') {
      all.push({ type: 'del', oldLine: prefix + e.oldIdx + 1, newLine: null, raw: linesA[prefix + e.oldIdx] })
    } else {
      all.push({ type: 'add', oldLine: null, newLine: prefix + e.newIdx + 1, raw: linesB[prefix + e.newIdx] })
    }
  }
  const trailCtx = Math.min(CONTEXT_LINES, suffix)
  const trailStartA = linesA.length - suffix
  const trailStartB = linesB.length - suffix
  for (let i = 0; i < trailCtx; i++) {
    all.push({ type: 'context', oldLine: trailStartA + i + 1, newLine: trailStartB + i + 1, raw: linesA[trailStartA + i] })
  }

  const total = all.length
  const end = Math.min(total, offset + limit)
  const page = all.slice(offset, end).map(item => {
    const { text, clipped } = clipLine(item.raw)
    return { type: item.type, oldLine: item.oldLine, newLine: item.newLine, text, ...(clipped ? { clipped: true } : {}) }
  })
  const nextOffset = end < total ? end : null
  return {
    kind: 'text',
    equal: false,
    before,
    after,
    byteDelta,
    added,
    deleted,
    approximate: false,
    offset,
    limit,
    total,
    nextOffset,
    truncated: nextOffset !== null || page.some(x => x.clipped),
    lines: page,
  }
}

function compareBinary(a, b, shaA, shaB, reason, offset, limit) {
  const before = { bytes: a.length, sha256: shaA, format: detectFormat(a) }
  const after = { bytes: b.length, sha256: shaB, format: detectFormat(b) }
  const byteDelta = b.length - a.length
  const equal = a.length === b.length && a.equals(b)

  if (equal) {
    return {
      kind: 'binary',
      equal: true,
      reason,
      before,
      after,
      byteDelta: 0,
      commonPrefixBytes: a.length,
      commonSuffixBytes: 0,
      changedSpan: { start: a.length, oldLength: 0, newLength: 0 },
      changedBytes: 0,
      offset,
      limit,
      total: 0,
      nextOffset: null,
      truncated: false,
      ranges: [],
    }
  }

  const minLen = Math.min(a.length, b.length)
  const maxLen = Math.max(a.length, b.length)
  let commonPrefixBytes = 0
  while (commonPrefixBytes < minLen && a[commonPrefixBytes] === b[commonPrefixBytes]) commonPrefixBytes++

  let commonSuffixBytes = 0
  while (
    commonSuffixBytes < minLen - commonPrefixBytes &&
    a[a.length - 1 - commonSuffixBytes] === b[b.length - 1 - commonSuffixBytes]
  ) commonSuffixBytes++

  const diffEndA = a.length - commonSuffixBytes
  const diffEndB = b.length - commonSuffixBytes
  const diffEndMin = minLen - commonSuffixBytes
  const diffEndMax = maxLen - commonSuffixBytes
  let changedInOverlap = 0
  const ranges = []
  let moreBeyondCap = false
  let i = commonPrefixBytes
  while (i < diffEndMin) {
    if (a[i] !== b[i]) {
      changedInOverlap++
      if (ranges.length < MAX_BINARY_SAMPLE_RANGES) {
        const last = ranges.at(-1)
        if (!last || i >= last.end) {
          const end = Math.min(diffEndMax, i + BINARY_CHUNK_BYTES)
          ranges.push({
            offset: i,
            end,
            beforeHex: a.subarray(i, Math.min(diffEndA, end)).toString('hex'),
            afterHex: b.subarray(i, Math.min(diffEndB, end)).toString('hex'),
          })
        }
      } else {
        moreBeyondCap = true
      }
    }
    i++
  }

  // Handle pure insertion/deletion tail beyond common prefix inside differing span.
  let tailPos = Math.max(diffEndMin, ranges.at(-1)?.end ?? commonPrefixBytes)
  while (tailPos < diffEndMax) {
    if (ranges.length < MAX_BINARY_SAMPLE_RANGES) {
      const end = Math.min(diffEndMax, tailPos + BINARY_CHUNK_BYTES)
      ranges.push({
        offset: tailPos,
        end,
        beforeHex: a.subarray(tailPos, Math.min(diffEndA, end)).toString('hex'),
        afterHex: b.subarray(tailPos, Math.min(diffEndB, end)).toString('hex'),
      })
      tailPos = end
    } else {
      moreBeyondCap = true
      break
    }
  }

  const total = ranges.length
  const end = Math.min(total, offset + limit)
  const page = ranges.slice(offset, end).map(({ offset: pos, beforeHex, afterHex }) => ({ offset: pos, beforeHex, afterHex }))
  const nextOffset = end < total ? end : null
  return {
    kind: 'binary',
    equal: false,
    reason,
    before,
    after,
    byteDelta,
    commonPrefixBytes,
    commonSuffixBytes,
    changedSpan: {
      start: commonPrefixBytes,
      oldLength: Math.max(0, a.length - commonPrefixBytes - commonSuffixBytes),
      newLength: Math.max(0, b.length - commonPrefixBytes - commonSuffixBytes),
    },
    changedBytes: changedInOverlap + Math.abs(byteDelta),
    offset,
    limit,
    total,
    nextOffset,
    truncated: nextOffset !== null || moreBeyondCap,
    ranges: page,
  }
}

export function compareFiles(bytesA, bytesB, options = {}) {
  const opts = options && typeof options === 'object' ? options : {}
  const offset = opts.offset ?? 0
  const requestedLimit = opts.limit
  check(Number.isSafeInteger(offset) && offset >= 0, '无效的差异偏移量')
  if (requestedLimit !== undefined) {
    check(Number.isSafeInteger(requestedLimit) && requestedLimit >= 1, '无效的差异条数限制')
  }

  const a = toBuffer(bytesA)
  const b = toBuffer(bytesB)
  const shaA = sha256(a)
  const shaB = sha256(b)

  const decA = tryDecodeUtf8(a)
  const decB = tryDecodeUtf8(b)
  if (decA.ok && decB.ok) {
    const limit = Math.min(requestedLimit ?? DEFAULT_TEXT_LIMIT, MAX_TEXT_LIMIT)
    return compareText(a, b, shaA, shaB, decA.text, decB.text, offset, limit)
  }

  const reason = (decA.reason === 'text_too_large' || decB.reason === 'text_too_large') ? 'text_too_large' : 'binary'
  const limit = Math.min(requestedLimit ?? DEFAULT_BINARY_LIMIT, MAX_BINARY_LIMIT)
  return compareBinary(a, b, shaA, shaB, reason, offset, limit)
}
