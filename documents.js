import * as fs from 'node:fs/promises'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { check } from './room.js'

const MiB = 1024 * 1024
const LIMITS = Object.freeze({
  maxInputBytes: 50 * MiB,
  maxOutputChars: 64000,
  defaultPdfChars: 16000,
  defaultTableChars: 16000,
  maxPdfPages: 10000,
  maxPdfRawPageChars: 500000,
  maxPdfTextItems: 200000,
  maxPdfOperators: 200000,
  maxZipEntries: 2000,
  maxZipEntryBytes: 32 * MiB,
  maxZipTotalBytes: 64 * MiB,
  maxZipRatio: 100,
  maxZipRatioMinBytes: MiB,
  maxXmlDepth: 64,
  maxSharedStrings: 1000000,
  maxTableRows: 200,
  defaultTableRows: 50,
  maxTableCols: 100,
  defaultTableCols: 50,
  maxCellChars: 2000,
  maxSheetRow: 1048576,
  maxSheetCol: 16384,
  maxCsvFieldsPerRow: 16384,
  maxMetadataChars: 500,
})

const BUILTIN_DATE_FMT_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22,
  27, 28, 29, 30, 31, 32, 33, 34, 35, 36,
  45, 46, 47,
  50, 51, 52, 53, 54, 55, 56, 57, 58,
])

const ALLOWED_DELIMITERS = new Set([',', '\t', ';', '|'])
const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/
const PUA_RE = /[\uE000-\uF8FF]/g

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function toBytes(input) {
  check(typeof input !== 'string', '仅接受字节数据，不接受文件路径')
  let src
  if (input instanceof Uint8Array) src = input
  else if (input instanceof ArrayBuffer) src = new Uint8Array(input)
  else if (ArrayBuffer.isView(input)) src = new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  else throw new Error('仅接受字节数据（Uint8Array、Buffer 或 ArrayBuffer），不接受文件路径')
  check(src.byteLength > 0, '文件内容为空')
  check(src.byteLength <= LIMITS.maxInputBytes, `文件超过大小限制（最大 ${LIMITS.maxInputBytes / MiB} MiB）`)
  const copy = new Uint8Array(src.byteLength)
  copy.set(src)
  return copy
}

function sanitizeLabel(name) {
  if (name === undefined || name === null) return ''
  check(typeof name === 'string', '文件名必须是字符串')
  const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  const base = cleaned ? path.basename(cleaned.replace(/\\/g, '/')) : ''
  return base.slice(0, 240)
}

function getExtension(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name)
  return m ? m[1].toLowerCase() : ''
}

function intArg(value, fallback, min, max, label) {
  if (value === undefined || value === null) return fallback
  check(Number.isSafeInteger(value) && value >= min && value <= max, `${label}必须是 ${min} 至 ${max} 的整数`)
  return value
}

function startsWithBytes(bytes, sig, offset = 0) {
  if (offset < 0 || offset + sig.length > bytes.length) return false
  for (let i = 0; i < sig.length; i++) if (bytes[offset + i] !== sig[i]) return false
  return true
}

function isPdfMagic(bytes) {
  const limit = Math.min(bytes.length, 1024)
  for (let i = 0; i <= limit - 5; i++) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2D) {
      return true
    }
  }
  return false
}

function isZipMagic(bytes) {
  return startsWithBytes(bytes, [0x50, 0x4B, 0x03, 0x04]) ||
    startsWithBytes(bytes, [0x50, 0x4B, 0x05, 0x06]) ||
    startsWithBytes(bytes, [0x50, 0x4B, 0x07, 0x08])
}

function isOle2Magic(bytes) {
  return startsWithBytes(bytes, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])
}

function colToLetters(col) {
  let n = col
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function lettersToCol(letters) {
  let n = 0
  const upper = letters.toUpperCase()
  for (let i = 0; i < upper.length; i++) {
    const code = upper.charCodeAt(i)
    if (code < 65 || code > 90) return 0
    n = n * 26 + (code - 64)
  }
  return n
}

function parseCellRef(ref) {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(ref)
  if (!m) return null
  const col = lettersToCol(m[1])
  const row = Number(m[2])
  if (col < 1 || col > LIMITS.maxSheetCol || row < 1 || row > LIMITS.maxSheetRow) return null
  return { row, col }
}

function parseRange(rangeStr) {
  check(typeof rangeStr === 'string' && rangeStr.trim().length > 0 && rangeStr.length <= 64, '单元格范围格式无效，示例：A1:D20')
  const trimmed = rangeStr.trim()
  const parts = trimmed.split(':')
  check(parts.length === 1 || parts.length === 2, '单元格范围格式无效，示例：A1:D20')
  const a = parseCellRef(parts[0])
  const b = parts.length === 2 ? parseCellRef(parts[1]) : a
  check(a && b, '单元格范围格式无效，示例：A1:D20')
  const startRow = Math.min(a.row, b.row)
  const endRow = Math.max(a.row, b.row)
  const startCol = Math.min(a.col, b.col)
  const endCol = Math.max(a.col, b.col)
  return {
    startRow,
    endRow,
    startCol,
    endCol,
    label: formatRange(startRow, startCol, endRow, endCol),
  }
}

function formatRange(startRow, startCol, endRow, endCol) {
  const a = `${colToLetters(startCol)}${startRow}`
  const b = `${colToLetters(endCol)}${endRow}`
  return a === b ? a : `${a}:${b}`
}

function clipCell(value, counter) {
  if (typeof value !== 'string') return value
  if (value.length <= LIMITS.maxCellChars) return value
  counter.count++
  return value.slice(0, LIMITS.maxCellChars)
}

function applyRowCharBudget(rows, maxChars) {
  const out = []
  let used = 2
  let truncated = false
  for (let i = 0; i < rows.length; i++) {
    const serialized = JSON.stringify(rows[i])
    const cost = serialized.length + (out.length ? 1 : 0)
    if (out.length > 0 && used + cost > maxChars) {
      truncated = true
      break
    }
    if (out.length === 0 && used + cost > maxChars) {
      const budgetPerCell = Math.max(16, Math.floor((maxChars - 32) / Math.max(1, rows[i].length)))
      const clipped = rows[i].map(cell => typeof cell === 'string' && cell.length > budgetPerCell ? cell.slice(0, budgetPerCell) : cell)
      out.push(clipped)
      truncated = true
      break
    }
    out.push(rows[i])
    used += cost
  }
  return { rows: out, truncated }
}

// ---------- Safe text decoding (UTF-8 / UTF-16 / GB18030) ----------

function decodeTextBytes(bytes, warnings) {
  if (startsWithBytes(bytes, [0xEF, 0xBB, 0xBF])) {
    const body = bytes.subarray(3)
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(body), encoding: 'utf-8-bom' }
    } catch {
      warnings.push('UTF-8 编码存在异常字节，部分字符已替换为占位符')
      return { text: new TextDecoder('utf-8', { fatal: false }).decode(body), encoding: 'utf-8-lossy' }
    }
  }
  if (startsWithBytes(bytes, [0xFF, 0xFE])) {
    return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le' }
  }
  if (startsWithBytes(bytes, [0xFE, 0xFF])) {
    return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be' }
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }
  } catch {
    try {
      const text = new TextDecoder('gb18030', { fatal: true }).decode(bytes)
      warnings.push('未检测到有效 UTF-8，已按 GB18030 解码中文文本')
      return { text, encoding: 'gb18030' }
    } catch {
      warnings.push('文本编码异常，部分字符无法正确解码并已替换为占位符')
      return { text: new TextDecoder('utf-8', { fatal: false }).decode(bytes), encoding: 'utf-8-lossy' }
    }
  }
}

function decodeXmlBytes(bytes) {
  if (startsWithBytes(bytes, [0xEF, 0xBB, 0xBF])) return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(3))
  if (startsWithBytes(bytes, [0xFF, 0xFE])) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (startsWithBytes(bytes, [0xFE, 0xFF])) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
}

function hasBinaryNul(bytes) {
  if (startsWithBytes(bytes, [0xFF, 0xFE]) || startsWithBytes(bytes, [0xFE, 0xFF])) return false
  const len = Math.min(bytes.length, 8192)
  for (let i = 0; i < len; i++) if (bytes[i] === 0) return true
  return false
}

// ---------- Safe ZIP reader with hard zip-bomb limits ----------

function readU16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8)
}

function readU32(bytes, offset) {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
}

function normalizeZipPath(raw) {
  check(!raw.includes('\0'), 'ZIP 条目路径包含非法空字节')
  const unified = raw.replace(/\\/g, '/')
  check(!unified.startsWith('/') && !/^[A-Za-z]:/.test(unified), 'ZIP 条目包含非法绝对路径')
  const parts = unified.split('/')
  const out = []
  for (const part of parts) {
    if (!part || part === '.') continue
    check(part !== '..', 'ZIP 条目包含路径穿越字符')
    out.push(part)
  }
  return out.join('/')
}

function openZip(bytes) {
  const minEocd = 22
  check(bytes.length >= minEocd, 'ZIP 文件已损坏或过短')
  const maxComment = 65535
  const searchStart = Math.max(0, bytes.length - minEocd - maxComment)
  let eocdPos = -1
  for (let i = bytes.length - minEocd; i >= searchStart; i--) {
    if (readU32(bytes, i) === 0x06054b50) {
      const commentLen = readU16(bytes, i + 20)
      if (i + minEocd + commentLen === bytes.length) {
        eocdPos = i
        break
      }
    }
  }
  check(eocdPos >= 0, 'ZIP 结束目录缺失，文件可能已损坏')
  const diskNo = readU16(bytes, eocdPos + 4)
  const cdDiskNo = readU16(bytes, eocdPos + 6)
  const diskEntries = readU16(bytes, eocdPos + 8)
  const totalEntries = readU16(bytes, eocdPos + 10)
  const cdSize = readU32(bytes, eocdPos + 12)
  const cdOffset = readU32(bytes, eocdPos + 16)

  check(diskNo === 0 && cdDiskNo === 0 && diskEntries === totalEntries, '不支持分卷 ZIP 文件')
  check(totalEntries !== 0xFFFF && cdSize !== 0xFFFFFFFF && cdOffset !== 0xFFFFFFFF, '不支持 ZIP64 格式')
  check(totalEntries <= LIMITS.maxZipEntries, `压缩包条目数超过上限（最大 ${LIMITS.maxZipEntries}）`)
  check(cdOffset + cdSize <= eocdPos, 'ZIP 中央目录边界无效')

  const entries = new Map()
  const lowerIndex = new Map()
  let pos = cdOffset
  const cdEnd = cdOffset + cdSize
  let totalDecompressed = 0

  for (let i = 0; i < totalEntries; i++) {
    check(pos + 46 <= cdEnd && readU32(bytes, pos) === 0x02014b50, 'ZIP 中央目录条目已损坏')
    const flags = readU16(bytes, pos + 8)
    const method = readU16(bytes, pos + 10)
    const crc32 = readU32(bytes, pos + 16)
    const compSize = readU32(bytes, pos + 20)
    const uncompSize = readU32(bytes, pos + 24)
    const nameLen = readU16(bytes, pos + 28)
    const extraLen = readU16(bytes, pos + 30)
    const commentLen = readU16(bytes, pos + 32)
    const localOffset = readU32(bytes, pos + 42)
    pos += 46
    check(pos + nameLen + extraLen + commentLen <= cdEnd, 'ZIP 条目长度越界')
    const nameBytes = bytes.subarray(pos, pos + nameLen)
    const rawName = new TextDecoder('utf-8', { fatal: false }).decode(nameBytes)
    pos += nameLen + extraLen + commentLen
    const name = normalizeZipPath(rawName)
    if (!name || rawName.endsWith('/') || rawName.endsWith('\\')) continue
    check(!entries.has(name), 'ZIP 包含重复条目路径')
    check(localOffset + 30 <= bytes.length, 'ZIP 本地文件头偏移越界')
    const entry = { name, flags, method, crc32, compSize, uncompSize, localOffset }
    entries.set(name, entry)
    lowerIndex.set(name.toLowerCase(), entry)
  }

  function find(target) {
    const norm = normalizeZipPath(target)
    return entries.get(norm) || lowerIndex.get(norm.toLowerCase()) || null
  }

  function hasPrefix(prefix) {
    const low = normalizeZipPath(prefix).toLowerCase() + '/'
    for (const key of lowerIndex.keys()) if (key.startsWith(low)) return true
    return false
  }

  function readEntry(entry, maxBytes = LIMITS.maxZipEntryBytes) {
    check(entry, 'ZIP 条目不存在')
    check((entry.flags & 0x1) === 0, '压缩包条目已加密，无法读取')
    check(entry.method === 0 || entry.method === 8, `不支持的 ZIP 压缩方式：${entry.method}`)
    check(entry.compSize !== 0xFFFFFFFF && entry.uncompSize !== 0xFFFFFFFF, '不支持 ZIP64 条目')
    const remainingTotal = LIMITS.maxZipTotalBytes - totalDecompressed
    check(remainingTotal > 0, '解压总量超过安全上限，疑似压缩炸弹')
    const allowedBytes = Math.min(maxBytes, remainingTotal)
    check(entry.uncompSize <= allowedBytes, '解压后体积超过安全上限，疑似压缩炸弹')
    if (entry.compSize > 0 && entry.uncompSize > LIMITS.maxZipRatioMinBytes) {
      check(entry.uncompSize / entry.compSize <= LIMITS.maxZipRatio, '压缩比异常过高，疑似压缩炸弹')
    }

    const lo = entry.localOffset
    check(lo + 30 <= bytes.length && readU32(bytes, lo) === 0x04034b50, 'ZIP 本地文件头已损坏')
    const lfhNameLen = readU16(bytes, lo + 26)
    const lfhExtraLen = readU16(bytes, lo + 28)
    const dataStart = lo + 30 + lfhNameLen + lfhExtraLen
    const dataEnd = dataStart + entry.compSize
    check(dataEnd <= bytes.length, 'ZIP 压缩数据越界')
    const compSlice = bytes.subarray(dataStart, dataEnd)

    let data
    if (entry.method === 0) {
      check(compSlice.length <= allowedBytes, '解压后体积超过安全上限，疑似压缩炸弹')
      data = Buffer.from(compSlice)
    } else {
      try {
        data = zlib.inflateRawSync(compSlice, { maxOutputLength: allowedBytes })
      } catch (err) {
        if (err && (err.code === 'ERR_BUFFER_TOO_LARGE' || /Cannot create a Buffer larger|maxOutputLength/i.test(String(err.message)))) {
          throw new Error('检测到压缩炸弹或解压后体积超过安全上限')
        }
        throw new Error(`ZIP 解压失败：${err?.message || '数据已损坏'}`)
      }
    }

    if (entry.compSize > 0 && data.length > LIMITS.maxZipRatioMinBytes) {
      check(data.length / entry.compSize <= LIMITS.maxZipRatio, '实际压缩比异常过高，疑似压缩炸弹')
    }
    const actualCrc = zlib.crc32(data) >>> 0
    check(actualCrc === entry.crc32, `ZIP 校验失败（CRC32 不匹配）：${entry.name}`)
    totalDecompressed += data.length
    return data
  }

  return { entries, find, hasPrefix, readEntry }
}

// ---------- Strict non-recursive XML scanner (no XXE / no entities / no proto pollution) ----------

function decodeXmlEntities(text) {
  if (!text.includes('&')) return text
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|amp|quot|apos);/g, (whole, body) => {
    if (body === 'lt') return '<'
    if (body === 'gt') return '>'
    if (body === 'amp') return '&'
    if (body === 'quot') return '"'
    if (body === 'apos') return "'"
    const code = body[1] === 'x' || body[1] === 'X'
      ? Number.parseInt(body.slice(2), 16)
      : Number.parseInt(body.slice(1), 10)
    if (!Number.isFinite(code) || code <= 0 || code > 0x10FFFF) return whole
    if (code >= 0xD800 && code <= 0xDFFF) return ''
    return String.fromCodePoint(code)
  })
}

function decodeOoxmlEscapes(text) {
  if (!text.includes('_x')) return text
  return text.replace(/_x([0-9A-Fa-f]{4})_/g, (whole, hex) => {
    const code = Number.parseInt(hex, 16)
    if (code === 0x5F) return '_'
    if (code >= 0xD800 && code <= 0xDFFF) return whole
    return String.fromCharCode(code)
  })
}

function localXmlName(name) {
  const colon = name.indexOf(':')
  return colon >= 0 ? name.slice(colon + 1) : name
}

function parseXmlAttrs(raw) {
  const attrs = Object.create(null)
  let i = 0
  const len = raw.length
  while (i < len) {
    while (i < len && raw.charCodeAt(i) <= 32) i++
    if (i >= len) break
    const nameStart = i
    while (i < len) {
      const c = raw.charCodeAt(i)
      if (c <= 32 || c === 61 || c === 47) break
      i++
    }
    if (i === nameStart) break
    const name = raw.slice(nameStart, i)
    while (i < len && raw.charCodeAt(i) <= 32) i++
    if (raw.charCodeAt(i) !== 61) continue
    i++
    while (i < len && raw.charCodeAt(i) <= 32) i++
    const quote = raw.charCodeAt(i)
    if (quote !== 34 && quote !== 39) continue
    i++
    const valStart = i
    const valEnd = raw.indexOf(String.fromCharCode(quote), valStart)
    if (valEnd < 0) break
    attrs[name] = decodeXmlEntities(raw.slice(valStart, valEnd))
    i = valEnd + 1
  }
  return attrs
}

function scanXml(xml, handlers) {
  check(!/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml), 'XML 包含不安全的 DTD/实体声明，已拒绝解析')
  let i = 0
  let depth = 0
  const len = xml.length
  while (i < len) {
    const lt = xml.indexOf('<', i)
    if (lt < 0) {
      if (handlers.text && i < len) handlers.text(decodeXmlEntities(xml.slice(i)))
      break
    }
    if (lt > i && handlers.text) {
      handlers.text(decodeXmlEntities(xml.slice(i, lt)))
    }
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4)
      check(end >= 0, 'XML 注释未闭合')
      i = end + 3
      continue
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9)
      check(end >= 0, 'XML CDATA 未闭合')
      if (handlers.text) handlers.text(xml.slice(lt + 9, end))
      i = end + 3
      continue
    }
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2)
      check(end >= 0, 'XML 处理指令未闭合')
      i = end + 2
      continue
    }
    const gt = xml.indexOf('>', lt + 1)
    check(gt >= 0, 'XML 标签未闭合')
    if (xml.charCodeAt(lt + 1) === 47) {
      const rawName = xml.slice(lt + 2, gt).trim()
      depth = Math.max(0, depth - 1)
      if (handlers.close) handlers.close(localXmlName(rawName), rawName)
      i = gt + 1
      continue
    }
    const body = xml.slice(lt + 1, gt)
    const selfClosing = body.endsWith('/')
    const cleanBody = selfClosing ? body.slice(0, -1) : body
    let sp = 0
    while (sp < cleanBody.length && cleanBody.charCodeAt(sp) > 32) sp++
    const rawName = cleanBody.slice(0, sp)
    const attrStr = sp < cleanBody.length ? cleanBody.slice(sp) : ''
    const name = localXmlName(rawName)
    if (!selfClosing) {
      depth++
      check(depth <= LIMITS.maxXmlDepth, 'XML 嵌套层数超过安全上限')
    }
    if (handlers.open) handlers.open(name, parseXmlAttrs(attrStr), selfClosing, rawName)
    if (selfClosing && handlers.close) handlers.close(name, rawName)
    i = gt + 1
  }
}

// ---------- XLSX parsing (zero external dependencies) ----------

function isDateFormatCode(code) {
  if (!code || typeof code !== 'string') return false
  let stripped = ''
  let inQuote = false
  let inBracket = false
  for (let i = 0; i < code.length; i++) {
    const ch = code[i]
    if (ch === '\\') { i++; continue }
    if (ch === '"') { inQuote = !inQuote; continue }
    if (inQuote) continue
    if (ch === '[') { inBracket = true; continue }
    if (ch === ']') { inBracket = false; continue }
    if (inBracket) continue
    stripped += ch
  }
  const firstSection = stripped.split(';')[0]
  if (firstSection.includes('@')) return false
  if (/[#0?%]/.test(firstSection) && !/[ydhs]/i.test(firstSection)) return false
  return /[ymdhsa]/i.test(firstSection) && !/\b(?:general)\b/i.test(firstSection) && /[ydhs]/i.test(firstSection)
}

function excelSerialToIso(serial, date1904) {
  if (!Number.isFinite(serial) || serial < 0 || serial > 2958465) return null
  let adjusted = serial
  if (date1904) {
    adjusted += 1461
  } else if (serial >= 60) {
    adjusted -= 1
  }
  const ms = Math.round((adjusted - 25568) * 86400 * 1000)
  const d = new Date(ms)
  if (!Number.isFinite(d.getTime())) return null
  const year = d.getUTCFullYear()
  const month = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  const frac = Math.abs(serial - Math.trunc(serial))
  if (frac < 1e-8) return `${year}-${month}-${day}`
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  const ss = String(d.getUTCSeconds()).padStart(2, '0')
  return `${year}-${month}-${day}T${hh}:${mm}:${ss}`
}

function parseStyles(zip) {
  const entry = zip.find('xl/styles.xml')
  if (!entry) return { dateStyleIndices: new Set() }
  const xml = decodeXmlBytes(zip.readEntry(entry))
  const customDateFmtIds = new Set()
  const dateStyleIndices = new Set()
  let inCellXfs = false
  let xfIndex = 0
  scanXml(xml, {
    open(name, attrs) {
      if (name === 'numFmt') {
        const id = Number(attrs.numFmtId)
        if (Number.isInteger(id) && isDateFormatCode(attrs.formatCode)) customDateFmtIds.add(id)
      } else if (name === 'cellXfs') {
        inCellXfs = true
        xfIndex = 0
      } else if (inCellXfs && name === 'xf') {
        const id = Number(attrs.numFmtId || 0)
        if (BUILTIN_DATE_FMT_IDS.has(id) || customDateFmtIds.has(id)) {
          dateStyleIndices.add(xfIndex)
        }
        xfIndex++
      }
    },
    close(name) {
      if (name === 'cellXfs') inCellXfs = false
    },
  })
  return { dateStyleIndices }
}

function parseWorkbook(zip) {
  const wbEntry = zip.find('xl/workbook.xml')
  check(wbEntry, 'XLSX 缺少 xl/workbook.xml')
  const wbXml = decodeXmlBytes(zip.readEntry(wbEntry))
  const sheets = []
  let date1904 = false
  scanXml(wbXml, {
    open(name, attrs) {
      if (name === 'workbookPr') {
        date1904 = attrs.date1904 === '1' || attrs.date1904 === 'true'
      } else if (name === 'sheet') {
        const rId = attrs['r:id'] || attrs.id || ''
        const state = attrs.state === 'hidden' || attrs.state === 'veryHidden' ? attrs.state : 'visible'
        sheets.push({
          index: sheets.length + 1,
          name: decodeOoxmlEscapes(attrs.name || `Sheet${sheets.length + 1}`),
          state,
          rId,
        })
      }
    },
  })

  const relsEntry = zip.find('xl/_rels/workbook.xml.rels')
  const rels = new Map()
  if (relsEntry) {
    const relsXml = decodeXmlBytes(zip.readEntry(relsEntry))
    scanXml(relsXml, {
      open(name, attrs) {
        if (name !== 'Relationship') return
        if (attrs.TargetMode && attrs.TargetMode.toLowerCase() === 'external') return
        const id = attrs.Id
        const target = attrs.Target
        if (!id || !target) return
        if (/^[a-z]+:\/\//i.test(target)) return
        const resolved = target.startsWith('/')
          ? normalizeZipPath(target.slice(1))
          : normalizeZipPath('xl/' + target)
        rels.set(id, resolved)
      },
    })
  }

  for (const s of sheets) {
    s.target = rels.get(s.rId) || null
  }
  return { sheets, date1904 }
}

function parseSharedStrings(zip) {
  const entry = zip.find('xl/sharedStrings.xml')
  if (!entry) return []
  const xml = decodeXmlBytes(zip.readEntry(entry))
  const strings = []
  let inSi = false
  let inT = false
  let inPhonetic = false
  let buf = ''
  scanXml(xml, {
    open(name) {
      if (name === 'si') { inSi = true; buf = '' }
      else if (inSi && name === 'rPh') inPhonetic = true
      else if (inSi && !inPhonetic && name === 't') inT = true
    },
    text(chunk) {
      if (inT) buf += chunk
    },
    close(name) {
      if (name === 't') inT = false
      else if (name === 'rPh') inPhonetic = false
      else if (name === 'si') {
        inSi = false
        check(strings.length < LIMITS.maxSharedStrings, '共享字符串数量超过安全上限')
        strings.push(decodeOoxmlEscapes(buf))
        buf = ''
      }
    },
  })
  return strings
}

function selectSheet(sheets, selector) {
  check(sheets.length > 0, '工作簿不包含任何工作表')
  if (selector === undefined || selector === null || selector === '') {
    return sheets.find(s => s.state === 'visible') || sheets[0]
  }
  if (typeof selector === 'number') {
    check(Number.isSafeInteger(selector) && selector >= 1 && selector <= sheets.length,
      `工作表序号超出范围：请求第 ${selector} 个，共 ${sheets.length} 个`)
    return sheets[selector - 1]
  }
  if (typeof selector === 'string') {
    const trimmed = selector.trim()
    const byName = sheets.find(s => s.name === trimmed) || sheets.find(s => s.name === selector)
    if (byName) return byName
    if (/^\d+$/.test(trimmed)) {
      const idx = Number(trimmed)
      if (Number.isSafeInteger(idx) && idx >= 1 && idx <= sheets.length) return sheets[idx - 1]
    }
    const available = sheets.slice(0, 20).map(s => `${s.index}:${s.name}`).join('、')
    throw new Error(`未找到工作表「${selector}」，可选工作表：${available}`)
  }
  throw new Error('sheet 参数必须是工作表名称或从 1 开始的序号')
}

function readXlsx(bytes, name, args) {
  const warnings = []
  const ext = getExtension(name)
  const zip = openZip(bytes)
  const hasMacros = ext === 'xlsm' || zip.find('xl/vbaProject.bin') !== null
  if (hasMacros) warnings.push('检测到宏启用工作簿（VBA/xlsm），已忽略宏且未执行任何代码')
  if (zip.hasPrefix('xl/externalLinks')) warnings.push('工作簿包含外部链接，已忽略且未发起任何远程请求')

  const { sheets, date1904 } = parseWorkbook(zip)
  const publicSheets = sheets.map(({ index, name: sName, state }) => ({ index, name: sName, state }))
  const listOnly = args.listOnly === true

  const offset = intArg(args.offset, 0, 0, LIMITS.maxSheetRow, 'offset')
  const limit = intArg(args.limit, LIMITS.defaultTableRows, 1, LIMITS.maxTableRows, 'limit')
  const colOffset = intArg(args.colOffset, 0, 0, LIMITS.maxSheetCol, 'colOffset')
  const colLimit = intArg(args.colLimit, LIMITS.defaultTableCols, 1, LIMITS.maxTableCols, 'colLimit')
  const maxChars = intArg(args.maxChars, LIMITS.defaultTableChars, 1, LIMITS.maxOutputChars, 'maxChars')
  const reqRange = args.range !== undefined && args.range !== null && args.range !== '' ? parseRange(args.range) : null

  if (listOnly) {
    return {
      kind: 'xlsx',
      name,
      size: bytes.byteLength,
      sheets: publicSheets,
      sheet: null,
      listOnly: true,
      range: null,
      requestedRange: reqRange ? reqRange.label : null,
      startRow: null,
      startCol: null,
      rows: [],
      rowCount: 0,
      colCount: 0,
      totalRows: null,
      totalCols: null,
      offset,
      limit,
      colOffset,
      colLimit,
      nextOffset: null,
      truncated: false,
      truncatedCells: 0,
      hasMacros,
      missingFormulaValues: 0,
      warnings,
    }
  }

  const chosen = selectSheet(sheets, args.sheet)
  if (chosen.state !== 'visible') warnings.push(`当前工作表「${chosen.name}」为隐藏表（${chosen.state}）`)
  check(chosen.target, `工作表「${chosen.name}」缺少有效的内部映射（可能是图表页或外部引用）`)
  const sheetEntry = zip.find(chosen.target)
  check(sheetEntry, `工作表「${chosen.name}」的 XML 数据缺失：${chosen.target}`)

  const sharedStrings = parseSharedStrings(zip)
  const { dateStyleIndices } = parseStyles(zip)
  const sheetXml = decodeXmlBytes(zip.readEntry(sheetEntry))

  const baseStartRow = reqRange ? reqRange.startRow : 1
  const baseEndRow = reqRange ? reqRange.endRow : LIMITS.maxSheetRow
  const baseStartCol = reqRange ? reqRange.startCol : 1
  const baseEndCol = reqRange ? reqRange.endCol : LIMITS.maxSheetCol

  const winStartRow = baseStartRow + offset
  const winEndRow = Math.min(baseEndRow, winStartRow + limit - 1)
  const winStartCol = baseStartCol + colOffset
  const winEndCol = Math.min(baseEndCol, winStartCol + colLimit - 1)

  const rowMap = new Map()
  let maxSeenRow = 0
  let maxSeenCol = 0
  let nextRowNum = 1
  let curRowNum = 0
  let nextColNum = 1
  let curCell = null
  let inV = false
  let inF = false
  let inIs = false
  let inT = false
  let inRPh = false
  let missingFormulaValues = 0
  let missingSharedStrings = 0
  let cellTruncCounter = { count: 0 }
  let seenFormulaCount = 0
  let maxWindowCol = 0

  scanXml(sheetXml, {
    open(tag, attrs) {
      if (tag === 'row') {
        const r = attrs.r ? Number(attrs.r) : nextRowNum
        curRowNum = Number.isInteger(r) && r >= 1 && r <= LIMITS.maxSheetRow ? r : nextRowNum
        nextRowNum = curRowNum + 1
        nextColNum = 1
        if (curRowNum > maxSeenRow) maxSeenRow = curRowNum
      } else if (tag === 'c') {
        let row = curRowNum
        let col = nextColNum
        if (attrs.r) {
          const parsed = parseCellRef(attrs.r)
          if (parsed) {
            row = parsed.row
            col = parsed.col
          }
        }
        nextColNum = col + 1
        if (row > maxSeenRow) maxSeenRow = row
        if (col > maxSeenCol) maxSeenCol = col
        const inWindow = row >= winStartRow && row <= winEndRow && col >= winStartCol && col <= winEndCol
        curCell = {
          row,
          col,
          type: attrs.t || '',
          style: attrs.s !== undefined ? Number(attrs.s) : -1,
          hasFormula: false,
          hasValueTag: false,
          v: '',
          isText: '',
          inWindow,
        }
      } else if (curCell) {
        if (tag === 'v') { inV = true; curCell.hasValueTag = true }
        else if (tag === 'f') { inF = true; curCell.hasFormula = true }
        else if (tag === 'is') { inIs = true }
        else if (inIs && tag === 'rPh') { inRPh = true }
        else if (inIs && !inRPh && tag === 't') { inT = true }
      }
    },
    text(chunk) {
      if (!curCell) return
      if (inV) curCell.v += chunk
      else if (inT) curCell.isText += chunk
    },
    close(tag) {
      if (tag === 'v') inV = false
      else if (tag === 'f') inF = false
      else if (tag === 't') inT = false
      else if (tag === 'rPh') inRPh = false
      else if (tag === 'is') inIs = false
      else if (tag === 'c' && curCell) {
        const c = curCell
        curCell = null
        if (c.hasFormula) seenFormulaCount++
        if (!c.inWindow) return
        let value = null
        const t = c.type
        if (c.hasFormula && (!c.hasValueTag || c.v === '') && t !== 'str' && t !== 'inlineStr') {
          missingFormulaValues++
          value = null
        } else if (t === 's') {
          const idx = Number(c.v)
          if (Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length) {
            value = clipCell(sharedStrings[idx], cellTruncCounter)
          } else {
            missingSharedStrings++
            value = null
          }
        } else if (t === 'inlineStr') {
          value = clipCell(decodeOoxmlEscapes(c.isText), cellTruncCounter)
        } else if (t === 'str' || t === 'e') {
          value = clipCell(decodeOoxmlEscapes(c.v), cellTruncCounter)
        } else if (t === 'b') {
          value = c.v === '1' || c.v.toLowerCase() === 'true'
        } else if (c.v !== '') {
          const num = Number(c.v)
          if (Number.isFinite(num)) {
            if (dateStyleIndices.has(c.style)) {
              value = excelSerialToIso(num, date1904) ?? num
            } else {
              value = num
            }
          } else {
            value = clipCell(decodeOoxmlEscapes(c.v), cellTruncCounter)
          }
        } else {
          value = null
        }
        let arr = rowMap.get(c.row)
        if (!arr) {
          arr = new Map()
          rowMap.set(c.row, arr)
        }
        arr.set(c.col, value)
        if (c.col > maxWindowCol) maxWindowCol = c.col
      }
    },
  })

  if (seenFormulaCount > 0) warnings.push(`工作表包含 ${seenFormulaCount} 个公式单元格，本工具不执行公式，仅读取已有缓存结果`)
  if (missingFormulaValues > 0) warnings.push(`其中 ${missingFormulaValues} 个公式单元格缺少缓存结果，已返回 null`)
  if (missingSharedStrings > 0) warnings.push(`有 ${missingSharedStrings} 个共享字符串索引缺失，已返回 null`)
  if (cellTruncCounter.count > 0) warnings.push(`有 ${cellTruncCounter.count} 个单元格文本超过 ${LIMITS.maxCellChars} 字符并已截断`)

  const totalRows = reqRange ? (reqRange.endRow - reqRange.startRow + 1) : maxSeenRow
  const totalCols = reqRange ? (reqRange.endCol - reqRange.startCol + 1) : maxSeenCol

  const effectiveEndRow = Math.min(winEndRow, reqRange ? reqRange.endRow : maxSeenRow)
  const effectiveEndCol = reqRange ? winEndCol : Math.min(winEndCol, Math.max(maxWindowCol, 0))
  const width = effectiveEndCol >= winStartCol ? effectiveEndCol - winStartCol + 1 : 0

  let builtRows = []
  if (effectiveEndRow >= winStartRow && width > 0) {
    for (let r = winStartRow; r <= effectiveEndRow; r++) {
      const cells = rowMap.get(r)
      const rowArr = new Array(width)
      for (let c = 0; c < width; c++) {
        rowArr[c] = cells?.has(winStartCol + c) ? cells.get(winStartCol + c) : null
      }
      builtRows.push(rowArr)
    }
  }

  const budgeted = applyRowCharBudget(builtRows, maxChars)
  const finalRows = budgeted.rows
  const rowCount = finalRows.length
  const colCount = rowCount > 0 ? width : 0
  const hasMoreRows = (offset + rowCount) < totalRows
  const hasMoreCols = (colOffset + colCount) < totalCols
  const truncated = budgeted.truncated || hasMoreRows || hasMoreCols
  const actualRange = rowCount > 0 && colCount > 0
    ? formatRange(winStartRow, winStartCol, winStartRow + rowCount - 1, winStartCol + colCount - 1)
    : null

  if (budgeted.truncated) warnings.push(`输出达到字符上限（${maxChars}），已截断部分行，请使用 offset 或缩小 range 继续读取`)

  return {
    kind: 'xlsx',
    name,
    size: bytes.byteLength,
    sheets: publicSheets,
    sheet: { index: chosen.index, name: chosen.name, state: chosen.state },
    listOnly: false,
    range: actualRange,
    requestedRange: reqRange ? reqRange.label : null,
    startRow: rowCount > 0 ? winStartRow : null,
    startCol: colCount > 0 ? winStartCol : null,
    rows: finalRows,
    rowCount,
    colCount,
    totalRows,
    totalCols,
    offset,
    limit,
    colOffset,
    colLimit,
    nextOffset: hasMoreRows ? offset + rowCount : null,
    truncated,
    truncatedCells: cellTruncCounter.count,
    hasMacros,
    missingFormulaValues,
    warnings,
  }
}

// ---------- CSV / TSV parsing (zero external dependencies) ----------

function readCsv(bytes, name, args) {
  const warnings = []
  check(!hasBinaryNul(bytes), '文件内容包含二进制空字节，不是有效的 CSV 文本')
  const ext = getExtension(name)
  let delimiter = ext === 'tsv' ? '\t' : ','
  if (args.delimiter !== undefined && args.delimiter !== null) {
    check(typeof args.delimiter === 'string' && ALLOWED_DELIMITERS.has(args.delimiter), 'delimiter 仅支持 ,、\\t、;、|')
    delimiter = args.delimiter
  }

  const offset = intArg(args.offset, 0, 0, LIMITS.maxSheetRow, 'offset')
  const limit = intArg(args.limit, LIMITS.defaultTableRows, 1, LIMITS.maxTableRows, 'limit')
  const colOffset = intArg(args.colOffset, 0, 0, LIMITS.maxSheetCol, 'colOffset')
  const colLimit = intArg(args.colLimit, LIMITS.defaultTableCols, 1, LIMITS.maxTableCols, 'colLimit')
  const maxChars = intArg(args.maxChars, LIMITS.defaultTableChars, 1, LIMITS.maxOutputChars, 'maxChars')
  const reqRange = args.range !== undefined && args.range !== null && args.range !== '' ? parseRange(args.range) : null

  const baseStartRow = reqRange ? reqRange.startRow : 1
  const baseEndRow = reqRange ? reqRange.endRow : LIMITS.maxSheetRow
  const baseStartCol = reqRange ? reqRange.startCol : 1
  const baseEndCol = reqRange ? reqRange.endCol : LIMITS.maxSheetCol

  const winStartRow = baseStartRow + offset
  const winEndRow = Math.min(baseEndRow, winStartRow + limit - 1)
  const winStartCol = baseStartCol + colOffset
  const winEndCol = Math.min(baseEndCol, winStartCol + colLimit - 1)

  const { text, encoding } = decodeTextBytes(bytes, warnings)
  const rows = []
  let totalRows = 0
  let totalCols = 0
  let unclosedQuote = false
  const cellTruncCounter = { count: 0 }

  let i = 0
  const len = text.length
  const delimCode = delimiter.charCodeAt(0)

  while (i < len) {
    const rowNum = totalRows + 1
    const keepRow = rowNum >= winStartRow && rowNum <= winEndRow
    const keptCells = keepRow ? [] : null
    let colIdx = 0

    while (true) {
      colIdx++
      check(colIdx <= LIMITS.maxCsvFieldsPerRow, 'CSV 单行列数超过安全上限')
      let field = ''
      const ch = text.charCodeAt(i)
      if (ch === 34) {
        i++
        let closed = false
        let start = i
        while (i < len) {
          const c = text.charCodeAt(i)
          if (c === 34) {
            field += text.slice(start, i)
            if (i + 1 < len && text.charCodeAt(i + 1) === 34) {
              field += '"'
              i += 2
              start = i
              continue
            }
            i++
            closed = true
            break
          }
          i++
        }
        if (!closed) {
          field += text.slice(start)
          unclosedQuote = true
        }
        while (i < len) {
          const after = text.charCodeAt(i)
          if (after === delimCode || after === 10 || after === 13) break
          field += text[i]
          i++
        }
      } else {
        const start = i
        while (i < len) {
          const c = text.charCodeAt(i)
          if (c === delimCode || c === 10 || c === 13) break
          i++
        }
        field = text.slice(start, i)
      }

      if (keepRow && colIdx >= winStartCol && colIdx <= winEndCol) {
        keptCells.push(clipCell(field, cellTruncCounter))
      }

      if (i >= len) break
      const sep = text.charCodeAt(i)
      if (sep === delimCode) {
        i++
        continue
      }
      if (sep === 13) {
        i++
        if (i < len && text.charCodeAt(i) === 10) i++
      } else if (sep === 10) {
        i++
      }
      break
    }

    totalRows = rowNum
    if (colIdx > totalCols) totalCols = colIdx
    if (keepRow) rows.push(keptCells)
  }

  if (unclosedQuote) warnings.push('检测到未闭合的引号，已按文件末尾结束当前字段')
  if (cellTruncCounter.count > 0) warnings.push(`有 ${cellTruncCounter.count} 个单元格文本超过 ${LIMITS.maxCellChars} 字符并已截断`)

  const scopedTotalRows = reqRange ? (reqRange.endRow - reqRange.startRow + 1) : totalRows
  const scopedTotalCols = reqRange ? (reqRange.endCol - reqRange.startCol + 1) : totalCols
  const maxWidth = rows.reduce((m, r) => Math.max(m, r.length), 0)
  const paddedRows = rows.map(r => r.length < maxWidth ? [...r, ...new Array(maxWidth - r.length).fill('')] : r)
  const budgeted = applyRowCharBudget(paddedRows, maxChars)
  const finalRows = budgeted.rows
  const rowCount = finalRows.length
  const colCount = rowCount > 0 ? maxWidth : 0
  const hasMoreRows = (offset + rowCount) < scopedTotalRows
  const hasMoreCols = (colOffset + colCount) < scopedTotalCols
  const truncated = budgeted.truncated || hasMoreRows || hasMoreCols
  const actualRange = rowCount > 0 && colCount > 0
    ? formatRange(winStartRow, winStartCol, winStartRow + rowCount - 1, winStartCol + colCount - 1)
    : null

  if (budgeted.truncated) warnings.push(`输出达到字符上限（${maxChars}），已截断部分行，请使用 offset 或缩小 range 继续读取`)

  return {
    kind: 'csv',
    name,
    size: bytes.byteLength,
    encoding,
    delimiter,
    range: actualRange,
    requestedRange: reqRange ? reqRange.label : null,
    startRow: rowCount > 0 ? winStartRow : null,
    startCol: colCount > 0 ? winStartCol : null,
    rows: finalRows,
    rowCount,
    colCount,
    totalRows: scopedTotalRows,
    totalCols: scopedTotalCols,
    offset,
    limit,
    colOffset,
    colLimit,
    nextOffset: hasMoreRows ? offset + rowCount : null,
    truncated,
    truncatedCells: cellTruncCounter.count,
    warnings,
  }
}

// ---------- PDF reading (local-only pdfjs-dist, zero remote fetches, no JS/XFA) ----------

let pdfRuntimePromise = null

async function loadPdfRuntime() {
  if (!pdfRuntimePromise) {
    pdfRuntimePromise = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
      const pkgUrl = import.meta.resolve('pdfjs-dist/package.json')
      const pkgDir = path.dirname(fileURLToPath(pkgUrl))
      const cmapsDir = path.join(pkgDir, 'cmaps')
      const fontsDir = path.join(pkgDir, 'standard_fonts')
      const workerPath = path.join(pkgDir, 'legacy', 'build', 'pdf.worker.mjs')
      if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href
      }
      return { pdfjs, cmapsDir, fontsDir }
    })().catch(err => {
      pdfRuntimePromise = null
      throw new Error(`无法加载 PDF 解析库（pdfjs-dist）：${err?.message || err}`)
    })
  }
  return pdfRuntimePromise
}

function makeLocalBinaryDataFactory(cmapsDir, fontsDir) {
  const dirs = {
    cMapUrl: { root: path.resolve(cmapsDir), re: /^[A-Za-z0-9._-]+\.(?:bcmap|cmap)$/i, label: 'CMap' },
    standardFontDataUrl: { root: path.resolve(fontsDir), re: /^[A-Za-z0-9._-]+\.(?:pfb|ttf|otf|cff)$/i, label: '字体' },
  }
  return class LocalBinaryDataFactory {
    async fetch({ kind, filename }) {
      const spec = Object.hasOwn(dirs, kind) ? dirs[kind] : null
      if (!spec) throw new Error(`不允许加载未授权的 PDF 资源类型：${String(kind)}`)
      if (typeof filename !== 'string' || !filename || /[/\\]|\.\.|\0/.test(filename) || !spec.re.test(filename)) {
        throw new Error(`不允许读取非法的本地${spec.label}资源`)
      }
      const full = path.resolve(spec.root, filename)
      const rel = path.relative(spec.root, full)
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`禁止访问${spec.label}目录之外的资源`)
      }
      const buf = await fs.readFile(full)
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    }
  }
}

function shouldInsertSpace(prevText, nextText, gap, fontSize) {
  if (!prevText || !nextText) return false
  const last = prevText[prevText.length - 1]
  const first = nextText[0]
  if (/\s/.test(last) || /\s/.test(first)) return false
  if (CJK_RE.test(last) || CJK_RE.test(first)) return false
  return gap > Math.max(1, fontSize * 0.2)
}

function extractPageText(content, warnings) {
  const items = content?.items || []
  const count = Math.min(items.length, LIMITS.maxPdfTextItems)
  if (items.length > LIMITS.maxPdfTextItems) {
    warnings.push(`本页文本图元过多（${items.length}），仅解析前 ${LIMITS.maxPdfTextItems} 个`)
  }
  let text = ''
  let prevXEnd = null
  let prevY = null
  let prevFontSize = 12
  let prevStr = ''
  let rawTruncated = false

  for (let i = 0; i < count; i++) {
    const item = items[i]
    if (!item || typeof item.str !== 'string') continue
    const str = item.str
    const tr = Array.isArray(item.transform) ? item.transform : null
    const x = tr ? tr[4] : null
    const y = tr ? tr[5] : null
    const fontSize = tr ? Math.max(1, Math.hypot(tr[0], tr[1]) || Math.abs(tr[3]) || Math.abs(item.height) || 12) : 12

    if (prevY !== null && y !== null && Math.abs(y - prevY) > Math.max(prevFontSize, fontSize) * 0.45) {
      if (text && !text.endsWith('\n')) text += '\n'
      prevXEnd = null
      prevStr = ''
    } else if (prevXEnd !== null && x !== null && str.length > 0) {
      const gap = x - prevXEnd
      if (shouldInsertSpace(prevStr, str, gap, Math.max(prevFontSize, fontSize))) text += ' '
    }

    if (str.length > 0) {
      text += str
      prevStr = str
    }
    if (item.hasEOL) {
      if (text && !text.endsWith('\n')) text += '\n'
      prevXEnd = null
      prevStr = ''
    } else if (x !== null) {
      prevXEnd = x + (Number.isFinite(item.width) ? item.width : 0)
    }
    if (y !== null) prevY = y
    prevFontSize = fontSize

    if (text.length >= LIMITS.maxPdfRawPageChars) {
      text = text.slice(0, LIMITS.maxPdfRawPageChars)
      rawTruncated = true
      break
    }
  }

  const normalized = text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim()
  if (rawTruncated) warnings.push(`单页提取文本超过 ${LIMITS.maxPdfRawPageChars} 字符安全上限，已截断`)
  return normalized
}

async function pageHasImages(page, pdfjs) {
  try {
    const ops = pdfjs.OPS
    if (!ops) return false
    const imageOps = new Set([
      ops.paintImageXObject,
      ops.paintInlineImageXObject,
      ops.paintImageXObjectRepeat,
      ops.paintImageMaskXObject,
      ops.paintImageMaskXObjectRepeat,
      ops.paintSolidColorImageMask,
    ].filter(x => x !== undefined))
    const list = await page.getOperatorList()
    const fns = list?.fnArray || []
    const cap = Math.min(fns.length, LIMITS.maxPdfOperators)
    for (let i = 0; i < cap; i++) {
      if (imageOps.has(fns[i])) return true
    }
  } catch {
    return false
  }
  return false
}

async function readPdf(bytes, name, args) {
  const pageNum = intArg(args.page, 1, 1, LIMITS.maxPdfPages, 'page')
  const offset = intArg(args.offset, 0, 0, LIMITS.maxPdfRawPageChars, 'offset')
  const limit = intArg(args.limit, LIMITS.defaultPdfChars, 1, LIMITS.maxOutputChars, 'limit')
  const warnings = []
  const { pdfjs, cmapsDir, fontsDir } = await loadPdfRuntime()

  const LocalBinaryDataFactory = makeLocalBinaryDataFactory(cmapsDir, fontsDir)
  const loadingTask = pdfjs.getDocument({
    data: bytes,
    cMapUrl: pathToFileURL(cmapsDir + path.sep).href,
    cMapPacked: true,
    standardFontDataUrl: pathToFileURL(fontsDir + path.sep).href,
    useWorkerFetch: false,
    useWasm: false,
    useSystemFonts: false,
    disableFontFace: true,
    disableAutoFetch: true,
    disableStream: true,
    disableRange: true,
    disableWorkerRendering: true,
    isEvalSupported: false,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    enableXfa: false,
    verbosity: 0,
    BinaryDataFactory: LocalBinaryDataFactory,
  })

  let doc = null
  let page = null
  try {
    doc = await loadingTask.promise
    const totalPages = doc.numPages
    check(Number.isInteger(totalPages) && totalPages >= 1, 'PDF 不包含任何页面')
    check(totalPages <= LIMITS.maxPdfPages, `PDF 页数超过上限（最大 ${LIMITS.maxPdfPages} 页）`)
    check(pageNum <= totalPages, `页码超出范围：请求第 ${pageNum} 页，共 ${totalPages} 页`)

    page = await doc.getPage(pageNum)
    const content = await page.getTextContent({ includeMarkedContent: false })
    const fullText = extractPageText(content, warnings)
    const trimmedLen = fullText.trim().length

    let hasImages = false
    let needsOcr = false
    if (trimmedLen < 30) {
      hasImages = await pageHasImages(page, pdfjs)
      if (trimmedLen === 0) {
        if (hasImages) {
          needsOcr = true
          warnings.push('本页未提取到文字层，但检测到图片内容，可能是扫描件，需要 OCR 识别')
        } else {
          warnings.push('本页未提取到可读取的文字内容')
        }
      } else if (hasImages) {
        needsOcr = true
        warnings.push('本页仅提取到少量文字且包含图片，可能存在未识别的扫描内容，建议配合 OCR 核对')
      }
    }

    const replacementCount = (fullText.match(/\uFFFD/g) || []).length
    const puaCount = (fullText.match(PUA_RE) || []).length
    if (replacementCount > 0 || puaCount > 0) {
      needsOcr = true
      warnings.push('本页部分字符缺少 Unicode 映射或编码异常，可能需要 OCR 校对')
    }

    const metadata = {}
    try {
      const meta = await doc.getMetadata()
      const info = meta?.info
      if (info && typeof info.Title === 'string' && info.Title.trim()) {
        metadata.title = info.Title.trim().slice(0, LIMITS.maxMetadataChars)
      }
      if (info && typeof info.Author === 'string' && info.Author.trim()) {
        metadata.author = info.Author.trim().slice(0, LIMITS.maxMetadataChars)
      }
    } catch {
      // Metadata is optional; ignore failures.
    }

    const totalChars = fullText.length
    const sliced = offset < totalChars ? fullText.slice(offset, offset + limit) : ''
    const hasMore = offset + sliced.length < totalChars
    if (hasMore) warnings.push(`本页文字超过本次字符上限（${limit}），请使用 offset=${offset + sliced.length} 继续读取`)

    return {
      kind: 'pdf',
      name,
      size: bytes.byteLength,
      page: pageNum,
      totalPages,
      text: sliced,
      offset,
      limit,
      charCount: sliced.length,
      totalChars,
      nextOffset: hasMore ? offset + sliced.length : null,
      truncated: hasMore,
      hasNextPage: pageNum < totalPages,
      hasImages,
      needsOcr,
      encrypted: false,
      needsPassword: false,
      metadata,
      warnings,
    }
  } catch (err) {
    if (err?.name === 'PasswordException') {
      return {
        kind: 'pdf',
        name,
        size: bytes.byteLength,
        page: null,
        totalPages: null,
        text: '',
        offset: 0,
        limit,
        charCount: 0,
        totalChars: 0,
        nextOffset: null,
        truncated: false,
        hasNextPage: false,
        hasImages: false,
        needsOcr: false,
        encrypted: true,
        needsPassword: true,
        metadata: {},
        warnings: ['PDF 已加密，需要密码才能读取文字'],
      }
    }
    throw err
  } finally {
    try { page?.cleanup() } catch {}
    try { await doc?.destroy() } catch {}
    try { await loadingTask?.destroy() } catch {}
  }
}

// ---------- Public entry point ----------

export async function readDocument(bytes, name = '', args = {}) {
  const data = toBytes(bytes)
  const label = sanitizeLabel(name)
  const opts = args === undefined || args === null ? {} : args
  check(isPlainObject(opts), 'args 必须是对象')
  const ext = getExtension(label)
  const forcedFormat = typeof opts.format === 'string' ? opts.format.trim().toLowerCase() : ''

  if (isOle2Magic(data)) {
    if (ext === 'xlsx' || ext === 'xlsm' || ext === 'xls') {
      throw new Error('文件为旧版二进制格式或加密 Office 文档（OLE2），暂不支持直接读取，请解密或另存为 .xlsx / .csv')
    }
    throw new Error('不支持的文件格式（OLE2 二进制文档），仅支持 PDF、XLSX、CSV')
  }

  if (isPdfMagic(data) || ext === 'pdf' || forcedFormat === 'pdf') {
    check(isPdfMagic(data), '无效的 PDF 文件：缺少 %PDF- 文件头')
    return await readPdf(data, label, opts)
  }

  if (isZipMagic(data) || ext === 'xlsx' || ext === 'xlsm' || forcedFormat === 'xlsx') {
    check(isZipMagic(data), '无效的 XLSX 文件：缺少 ZIP 文件头')
    return readXlsx(data, label, opts)
  }

  if (ext === 'csv' || ext === 'tsv' || forcedFormat === 'csv' || forcedFormat === 'tsv') {
    return readCsv(data, label, opts)
  }

  throw new Error(`不支持的文件格式${ext ? `（.${ext}）` : ''}，仅支持 PDF、XLSX、CSV`)
}
