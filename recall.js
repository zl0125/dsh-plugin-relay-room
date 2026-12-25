// Local, deterministic history recall and offline briefing for Relay Room v0.2.4.
// Performs zero inference and zero external requests.
// Every message, reference, attachment, revision, outcome, work item, memory,
// and goal field is strictly filtered through `can(message)`.
import { currentGoal, extractMemberMentions } from './room.js'

const MAX_QUERY_CHARS = 512
const MAX_TERMS = 48
const MAX_SCAN = 5000
const MAX_MSG_CHARS = 4000
const MAX_LIMIT = 30
const DEFAULT_LIMIT = 6
const MAX_EXCERPT_CHARS = 220
const MAX_TOTAL_EXCERPT_CHARS = 2400
const MAX_CHAIN_DEPTH = 4
const MAX_KEY_SEQS = 12
const MAX_TODOS = 12
const FAR_SEQ_DISTANCE = 20

const EN_STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'to', 'in', 'for', 'on', 'with', 'is', 'are', 'was',
  'were', 'be', 'been', 'being', 'and', 'or', 'but', 'this', 'that', 'these',
  'those', 'it', 'its', 'as', 'at', 'by', 'from', 'can', 'could', 'please',
  'let', 'us', 'we', 'you', 'me', 'my', 'our', 'your', 'about', 'just', 'also',
  'how', 'what', 'when', 'where', 'why', 'who', 'if', 'then', 'not', 'no',
  'do', 'does', 'did', 'have', 'has', 'had', 'will', 'would', 'should', 'may',
  'might', 'into', 'out', 'up', 'down', 'more', 'some', 'any', 'all', 'very',
  'still', 'here', 'there', 'need', 'want', 'like', 'know', 'see', 'look',
])

const ZH_SPLIT_PARTICLES = /[的了和与及在是有就也都把被给让对为从到吗呢啊吧呀着过之其]/g
const ZH_FILLER_WORDS = new Set([
  '请', '帮', '一下', '一个', '怎么', '什么', '哪些', '是否', '可以', '需要',
  '继续', '刚才', '之前', '以前', '现在', '已经', '还是', '或者', '以及',
  '关于', '这个', '那个', '我们', '你们', '他们', '这里', '那里', '这样',
  '那样', '一下吧', '帮我', '请问', '说说', '看看', '聊聊', '回忆', '记得',
])

const ALIAS_GROUPS = [
  ['auth', 'authentication', 'authorization', 'permission', 'permissions', 'acl', 'rbac', '权限', '鉴权', '认证', '授权', '访问控制'],
  ['token', 'jwt', 'credential', 'secret', 'apikey', '令牌', '密钥', '凭证'],
  ['cache', 'caching', 'cached', '缓存', '预热'],
  ['api', 'endpoint', 'interface', 'contract', '接口', '协议', '契约', '端点'],
  ['db', 'database', 'sql', 'schema', 'migration', '数据库', '库表', '迁移', '表结构'],
  ['bug', 'error', 'issue', 'crash', 'exception', 'regression', 'fix', 'hotfix', '缺陷', '报错', '异常', '故障', '崩溃', '回归', '修复'],
  ['test', 'tests', 'testing', 'spec', 'verify', 'verification', '测试', '单测', '用例', '验证', '回归测试'],
  ['deploy', 'deployment', 'release', 'rollout', 'rollback', '部署', '上线', '发布', '回滚'],
  ['config', 'configuration', 'setting', 'settings', 'option', 'env', '配置', '设置', '参数', '环境变量'],
  ['memory', 'decision', 'preference', '记忆', '共同记忆', '决定', '决策', '偏好', '否决', '已否决'],
  ['goal', 'objective', 'target', 'milestone', '目标', '群目标', '里程碑', '验收'],
  ['notice', 'announcement', 'policy', 'rule', 'restriction', 'constraint', 'requirement', '公告', '群公告', '规则', '限制', '禁止', '要求', '约束'],
  ['revision', 'version', 'draft', 'candidate', 'adopt', 'adopted', '修订', '版本', '方案', '候选', '采纳'],
  ['outcome', 'deliverable', 'artifact', 'result', 'submit', 'submitted', '成果', '交付', '提交', '产出', '报告'],
  ['review', 'audit', 'check', 'rework', 'approve', '复查', '审查', '审阅', '返工', '通过'],
  ['delegate', 'delegation', 'task', 'assign', 'handoff', 'todo', '委派', '任务', '待办', '交接', '分工'],
  ['perf', 'performance', 'latency', 'timeout', 'slow', 'oom', 'ram', '性能', '耗时', '延迟', '超时', '卡顿', '内存'],
  ['security', 'leak', 'isolation', 'privacy', 'sandbox', '安全', '泄露', '泄漏', '隔离', '隐私', '沙箱'],
  ['file', 'attachment', 'upload', 'doc', 'document', '文件', '附件', '文档', '资料'],
  ['refactor', 'architecture', 'design', 'cleanup', '重构', '架构', '设计', '模块'],
  ['ui', 'ux', 'frontend', 'panel', 'modal', 'layout', '界面', '前端', '面板', '弹窗', '布局'],
  ['context', 'history', 'recall', 'briefing', 'summary', 'sync', '上下文', '历史', '检索', '简报', '摘要', '同步'],
  ['readonly', 'read-only', 'inspect', '只读', '仅查看', '不要修改', '禁止修改', '不许改'],
  ['search', 'lookup', 'query', 'index', '搜索', '查找', '查询', '索引'],
  ['conflict', 'claim', 'lock', 'concurrent', '冲突', '认领', '并发'],
  ['stale', 'outdated', 'expired', 'invalidated', '失效', '过期', '陈旧'],
]

const ALIAS_MAP = new Map()
for (const group of ALIAS_GROUPS) {
  const norm = group.map(t => t.toLowerCase())
  for (const term of norm) {
    let set = ALIAS_MAP.get(term)
    if (!set) ALIAS_MAP.set(term, (set = new Set()))
    for (const peer of norm) if (peer !== term) set.add(peer)
  }
}

const HUMAN_REQ_ZH_RE = /(?:必须|务必|不要|禁止|不得|不许|请勿|不能|不可|只能|只允许|仅限|只读|先别|别改|别动|别删|务必保留|约定|规定|要求|记得|确保|验收标准|截止|底线|暂不|不准|一律)/u
const HUMAN_REQ_EN_RE = /\b(?:must(?:\s+not)?|shall(?:\s+not)?|never|do\s+not|don't|forbid(?:den)?|prohibit(?:ed)?|only\s+allow|read[- ]?only|required?|requirement|ensure|make\s+sure|constraint|deadline|preserve|keep\b.{0,24}\b(?:intact|unchanged|compatible)|no\s+(?:edits?|changes?|modifications?|commits?))\b/i
const NOTICE_UPDATE_RE = /更新了(?:群公告|当前讨论主题|群描述)/u
const REQUIREMENT_QUERY_RE = /(?:要求|禁止|规定|限制|约束|必须|务必|底线|约定|只读|rule|rules|requirement|requirements|constraint|constraints|policy|forbid|must|readonly|read-only)/i
const CHAIN_QUERY_RE = /(?:版本|修订|采纳|候选|成果|交付|复查|返工|失效|过期|revision|version|draft|adopt|adopted|outcome|deliverable|review|rework|stale)/i

const REASON_LABELS = {
  seq_ref: '指定消息号',
  phrase: '精确词组',
  keyword: '关键词匹配',
  alias: '别名匹配',
  human_requirement: '远期人类要求',
  pinned: '置顶消息',
  memory: '共同记忆',
  goal_ref: '目标引用',
  goal: '群目标公告',
  revision: '版本修订',
  adopted: '已采纳版本',
  outcome: '成果交付',
  work: '任务/复查链',
  stale: '已失效',
  file: '含附件',
  linked: '关联引用',
  member: '指定成员',
}

function normText(s) {
  return typeof s === 'string' ? s.normalize('NFKC').toLowerCase() : ''
}

function isHumanRequirement(msg) {
  if (!msg || msg.author !== 'user' || typeof msg.text !== 'string') return false
  return HUMAN_REQ_ZH_RE.test(msg.text) || HUMAN_REQ_EN_RE.test(msg.text)
}

function isNoticeAnnouncement(msg) {
  return Boolean(msg && msg.author === 'system' && typeof msg.text === 'string' && NOTICE_UPDATE_RE.test(msg.text))
}

function safeCan(can, msg) {
  if (!msg || typeof can !== 'function') return false
  try { return Boolean(can(msg)) } catch { return false }
}

function makeRoomView(r, m, can, cut = Infinity) {
  const messages = Array.isArray(r?.messages) ? r.messages : []
  const cutLimit = Number.isFinite(cut) && cut >= 0 ? cut : Infinity
  let seqMap = null
  const getBySeq = seq => {
    if (!Number.isSafeInteger(seq) || seq < 1) return null
    const direct = messages[seq - 1]
    if (direct && direct.seq === seq) return direct
    if (!seqMap) {
      seqMap = new Map()
      for (const msg of messages) {
        if (msg && Number.isSafeInteger(msg.seq) && msg.seq >= 1) seqMap.set(msg.seq, msg)
      }
    }
    return seqMap.get(seq) || null
  }
  const visibleAt = seq => {
    const msg = getBySeq(seq)
    return msg && msg.seq <= cutLimit && safeCan(can, msg) ? msg : null
  }
  const canMsg = msg => Boolean(msg && Number.isSafeInteger(msg.seq) && msg.seq <= cutLimit && safeCan(can, msg))

  const pins = new Set((Array.isArray(r?.pins) ? r.pins : []).filter(seq => visibleAt(seq)))

  const visibleFiles = []
  const fileById = new Map()
  const filesBySeq = new Map()
  for (const f of Array.isArray(r?.files) ? r.files : []) {
    if (!f || !f.id || !visibleAt(f.seq)) continue
    visibleFiles.push(f)
    fileById.set(f.id, f)
    let list = filesBySeq.get(f.seq)
    if (!list) filesBySeq.set(f.seq, (list = []))
    list.push(f)
  }

  // Shared memory requires both the announcement seq and its source seq to be visible.
  const visibleMemory = []
  const memoryBySeq = new Map()
  const memoryBySource = new Map()
  for (const entry of Array.isArray(r?.memory) ? r.memory : []) {
    if (!entry || entry.retired || !visibleAt(entry.seq) || !visibleAt(entry.source)) continue
    visibleMemory.push(entry)
    memoryBySeq.set(entry.seq, entry)
    let srcs = memoryBySource.get(entry.source)
    if (!srcs) memoryBySource.set(entry.source, (srcs = []))
    srcs.push(entry)
  }

  // Revisions: strictly filter by visible seq before resolving base / superseded / adopted.
  const visibleRevisions = []
  const revById = new Map()
  const revBySeq = new Map()
  const supersededBy = new Map()
  for (const v of Array.isArray(r?.revisions) ? r.revisions : []) {
    if (!v || !v.id || !visibleAt(v.seq)) continue
    visibleRevisions.push(v)
    revById.set(v.id, v)
    revBySeq.set(v.seq, v)
  }
  for (const v of visibleRevisions) {
    if (v.base && revById.has(v.base)) {
      const prev = supersededBy.get(v.base)
      if (!prev || v.seq > prev) supersededBy.set(v.base, v.seq)
    }
  }
  const adoptedRev = r?.adopted && revById.has(r.adopted) ? revById.get(r.adopted) : null

  // Invites/work items: require seq, resultSeq (if set), and reviewSeq (if set) all visible.
  const visibleInvites = []
  const inviteById = new Map()
  const invitesBySeq = new Map()
  const invitesByResult = new Map()
  const invitesByReview = new Map()
  const addIdx = (map, seq, item) => {
    if (!seq) return
    let arr = map.get(seq)
    if (!arr) map.set(seq, (arr = []))
    arr.push(item)
  }
  for (const i of Array.isArray(r?.invites) ? r.invites : []) {
    if (!i || !i.id || !visibleAt(i.seq)) continue
    if (i.resultSeq && !visibleAt(i.resultSeq)) continue
    if (i.reviewSeq && !visibleAt(i.reviewSeq)) continue
    visibleInvites.push(i)
    inviteById.set(i.id, i)
    addIdx(invitesBySeq, i.seq, i)
    addIdx(invitesByResult, i.resultSeq, i)
    addIdx(invitesByReview, i.reviewSeq, i)
  }

  // Outcomes: visible seq only; link to workId only if invite is in visibleInvites.
  const visibleOutcomes = []
  const outcomeBySeq = new Map()
  for (const o of Array.isArray(r?.outcomes) ? r.outcomes : []) {
    if (!o || !visibleAt(o.seq)) continue
    visibleOutcomes.push(o)
    outcomeBySeq.set(o.seq, o)
  }

  // Goals: respect member.goalFrom and visible announcement/refs/files.
  const goalFrom = m?.goalFrom || 0
  const goalRefSeqs = new Set()
  const activeGoal = currentGoal(r, m)
  const visibleGoal = activeGoal && activeGoal.revision >= goalFrom && visibleAt(activeGoal.seq) ? activeGoal : null
  if (visibleGoal) {
    for (const seq of Array.isArray(visibleGoal.refs) ? visibleGoal.refs : []) {
      if (visibleAt(seq)) goalRefSeqs.add(seq)
    }
  }
  const allGoalSeqs = new Set()
  const checkGoal = g => {
    if (g && Number.isSafeInteger(g.revision) && g.revision >= goalFrom && visibleAt(g.seq)) allGoalSeqs.add(g.seq)
  }
  checkGoal(r?.goal)
  for (const g of Array.isArray(r?.goalHistory) ? r.goalHistory : []) checkGoal(g)

  // Member directory lookup (only for handle/name resolution and visible messaging metadata).
  const memberById = new Map()
  for (const mem of Array.isArray(r?.members) ? r.members : []) {
    if (mem && mem.id) memberById.set(mem.id, mem)
  }

  return {
    messages, cutLimit, getBySeq, visibleAt, canMsg, pins,
    visibleFiles, fileById, filesBySeq,
    visibleMemory, memoryBySeq, memoryBySource,
    visibleRevisions, revById, revBySeq, supersededBy, adoptedRev,
    visibleInvites, inviteById, invitesBySeq, invitesByResult, invitesByReview,
    visibleOutcomes, outcomeBySeq,
    goalFrom, visibleGoal, goalRefSeqs, allGoalSeqs,
    memberById,
  }
}

function addTerm(terms, seen, term, weight, kind, origin = term) {
  if (!term) return
  const key = term.toLowerCase()
  if (!key || (seen.size >= MAX_TERMS && !seen.has(key))) return
  const existing = terms.get(key)
  if (existing) {
    if (weight > existing.weight) {
      existing.weight = weight
      existing.kind = kind
      existing.origin = origin
    }
    return
  }
  if (terms.size >= MAX_TERMS) return
  seen.add(key)
  terms.set(key, { term: key, weight, kind, origin })
}

function parseQuery(rawQuery, r) {
  const raw = typeof rawQuery === 'string' ? rawQuery.slice(0, MAX_QUERY_CHARS) : ''
  const norm = normText(raw).trim()
  const terms = new Map()
  const seen = new Set()
  const seqRefs = new Set()
  const memberIds = new Set()

  if (!norm) return { norm, terms: [], seqRefs, memberIds, isReqQuery: false, isChainQuery: false }

  const isReqQuery = REQUIREMENT_QUERY_RE.test(raw)
  const isChainQuery = CHAIN_QUERY_RE.test(raw)

  // 1. Explicit message seq references (#12, 第12条)
  for (const m of norm.matchAll(/#(\d{1,7})\b|第\s*(\d{1,7})\s*条/g)) {
    const n = Number(m[1] || m[2])
    if (Number.isSafeInteger(n) && n >= 1) seqRefs.add(n)
  }

  // 2. Quoted phrases (high weight exact phrases)
  const strippedPhrases = norm.replace(/["“「『`]([^"”」』`]{2,48})["”」』`]/g, (_, p) => {
    const clean = p.trim()
    if (clean.length >= 2) addTerm(terms, seen, clean, 3.6, 'phrase', clean)
    return ' ' + clean + ' '
  })

  // 3. Explicit @member mentions
  const members = Array.isArray(r?.members) ? r.members : []
  for (const m of strippedPhrases.matchAll(/@([\p{L}\p{N}_-]{1,32})/gu)) {
    const token = m[1].toLowerCase()
    const hit = members.find(x => x && !x.removed && [x.handle, x.name].some(n => typeof n === 'string' && n.toLowerCase() === token))
    if (hit) memberIds.add(hit.id)
  }

  // 4. ASCII / identifier tokens (plus split snake/kebab/dot/slash/colon subtokens)
  const asciiMatches = strippedPhrases.match(/[a-z0-9][a-z0-9_./:-]*[a-z0-9]|[a-z0-9]{2,}/g) || []
  const primaryForAlias = []
  for (const tok of asciiMatches) {
    if (EN_STOPWORDS.has(tok)) continue
    if (/^\d+$/.test(tok) && seqRefs.has(Number(tok))) continue
    if (tok.length < 2) continue
    addTerm(terms, seen, tok, 2.2, 'keyword', tok)
    primaryForAlias.push(tok)
    const parts = tok.split(/[_./:-]+/).filter(p => p.length >= 2 && !EN_STOPWORDS.has(p))
    if (parts.length > 1) {
      for (const p of parts) {
        addTerm(terms, seen, p, 1.35, 'keyword', tok)
        primaryForAlias.push(p)
      }
    }
  }
  // Multi-word English adjacent pairs as soft phrases (up to 4)
  const cleanEnWords = asciiMatches.filter(t => !EN_STOPWORDS.has(t) && t.length >= 2 && !/^\d+$/.test(t))
  for (let i = 0; i < Math.min(cleanEnWords.length - 1, 4); i++) {
    const phrase = `${cleanEnWords[i]} ${cleanEnWords[i + 1]}`
    if (phrase.length <= 48) addTerm(terms, seen, phrase, 2.8, 'phrase', phrase)
  }

  // 5. CJK segmentation (no external dict): split on strong particles, preserve phrases, bigrams & trigrams
  const cjkRuns = strippedPhrases.match(/[\u4e00-\u9fff]+/g) || []
  for (const run of cjkRuns) {
    const pieces = run.split(ZH_SPLIT_PARTICLES).filter(Boolean)
    for (const piece of pieces) {
      if (piece.length < 2 || ZH_FILLER_WORDS.has(piece)) continue
      if (piece.length <= 4) {
        addTerm(terms, seen, piece, piece.length === 2 ? 2.2 : 2.6, piece.length >= 3 ? 'phrase' : 'keyword', piece)
        primaryForAlias.push(piece)
      } else if (piece.length <= 12) {
        addTerm(terms, seen, piece, 3.0, 'phrase', piece)
        primaryForAlias.push(piece)
      }
      if (piece.length >= 3) {
        // Trigrams & bigrams for compound words (capped inside addTerm)
        const maxN = Math.min(piece.length - 1, 8)
        for (let i = 0; i < maxN; i++) {
          const bi = piece.slice(i, i + 2)
          if (bi.length === 2 && !ZH_FILLER_WORDS.has(bi)) {
            addTerm(terms, seen, bi, ALIAS_MAP.has(bi) ? 1.65 : 1.05, 'keyword', bi)
            if (ALIAS_MAP.has(bi)) primaryForAlias.push(bi)
          }
          if (i + 3 <= piece.length && i < 6) {
            const tri = piece.slice(i, i + 3)
            if (!ZH_FILLER_WORDS.has(tri)) {
              addTerm(terms, seen, tri, 1.5, 'phrase', tri)
              if (ALIAS_MAP.has(tri)) primaryForAlias.push(tri)
            }
          }
        }
      }
    }
  }

  // Fallback for single-char CJK query (e.g. "锁") when nothing else matched
  if (!terms.size && !seqRefs.size && !memberIds.size) {
    for (const run of cjkRuns) {
      if (run.length === 1 && !ZH_FILLER_WORDS.has(run)) addTerm(terms, seen, run, 1.0, 'keyword', run)
    }
  }

  // 6. Bilingual alias expansion (bounded, lower weight than exact query terms)
  const seenAlias = new Set()
  for (const base of primaryForAlias) {
    const peers = ALIAS_MAP.get(base)
    if (!peers) continue
    for (const peer of peers) {
      if (terms.has(peer) || seenAlias.has(peer)) continue
      seenAlias.add(peer)
      addTerm(terms, seen, peer, 1.15, 'alias', base)
      if (terms.size >= MAX_TERMS) break
    }
    if (terms.size >= MAX_TERMS) break
  }

  return { norm, terms: [...terms.values()], seqRefs, memberIds, isReqQuery, isChainQuery }
}

function buildSearchableText(msg, view) {
  const parts = [typeof msg.text === 'string' ? msg.text.slice(0, MAX_MSG_CHARS) : '']
  const rev = view.revBySeq.get(msg.seq)
  if (rev?.title) parts.push(rev.title)
  const outcome = view.outcomeBySeq.get(msg.seq)
  if (outcome?.label) parts.push(outcome.label)
  const mem = view.memoryBySeq.get(msg.seq)
  if (mem?.text) parts.push(mem.text)
  const fileIds = Array.isArray(msg.fileIds) ? msg.fileIds : []
  for (const id of fileIds) {
    const f = view.fileById.get(id)
    if (f?.name) parts.push(f.name)
  }
  const filesHere = view.filesBySeq.get(msg.seq)
  if (filesHere) for (const f of filesHere) if (f.name) parts.push(f.name)
  const presented = Array.isArray(msg.output?.files) ? msg.output.files : []
  for (const pf of presented) if (pf?.path) parts.push(pf.path.split(/[\\/]/).pop())
  return parts.join('\n')
}

function termHits(text, term) {
  if (!term || !text) return false
  // Short ASCII tokens use word-boundary-like check to avoid matching "api" inside "capital".
  if (/^[a-z0-9]{2,4}$/.test(term)) {
    let idx = text.indexOf(term)
    while (idx >= 0) {
      const prev = idx > 0 ? text.charCodeAt(idx - 1) : 0
      const next = idx + term.length < text.length ? text.charCodeAt(idx + term.length) : 0
      const isAlnum = c => (c >= 48 && c <= 57) || (c >= 97 && c <= 122)
      if (!isAlnum(prev) && !isAlnum(next)) return true
      idx = text.indexOf(term, idx + 1)
    }
    return false
  }
  return text.includes(term)
}

function bestExcerpt(rawText, matchedTerms, maxLen = MAX_EXCERPT_CHARS) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim()
  if (text.length <= maxLen) return text
  const lower = normText(text)
  let bestPos = -1
  let bestWeight = -1
  for (const t of matchedTerms) {
    const idx = lower.indexOf(t.term)
    if (idx < 0) continue
    const w = t.kind === 'phrase' ? 3 : t.kind === 'keyword' ? 2 : 1
    if (w > bestWeight || (w === bestWeight && (bestPos < 0 || idx < bestPos))) {
      bestWeight = w
      bestPos = idx
    }
  }
  if (bestPos < 0) return text.slice(0, maxLen - 1).trimEnd() + '…'
  const lead = Math.floor(maxLen * 0.35)
  let start = Math.max(0, bestPos - lead)
  let end = Math.min(text.length, start + maxLen)
  if (end === text.length) start = Math.max(0, end - maxLen)
  let out = text.slice(start, end)
  if (start > 0) out = '…' + out.slice(1)
  if (end < text.length) out = out.slice(0, -1) + '…'
  return out
}

function dupSignature(msg) {
  const t = normText(msg.text || '')
    .replace(/^(?:目标\s*v\d+\s*·\s*[^\s：:]+[：:]|候选版本[：:]|复查\s*#\d+\s*·\s*[^\s：:]+[：:])/u, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
  return t.slice(0, 160)
}

function bigramSet(sig) {
  const s = new Set()
  if (sig.length < 2) { if (sig) s.add(sig); return s }
  const cap = Math.min(sig.length - 1, 80)
  for (let i = 0; i < cap; i++) s.add(sig.slice(i, i + 2))
  return s
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0
  let inter = 0
  for (const x of a) if (b.has(x)) inter++
  return inter / (a.size + b.size - inter)
}

function collectEvidence(msg, view, extra = {}) {
  const ev = {}
  const replyMsg = msg.replyTo ? view.visibleAt(msg.replyTo) : null
  if (replyMsg) ev.replyTo = replyMsg.seq
  const srcMsg = msg.sourceSeq ? view.visibleAt(msg.sourceSeq) : null
  if (srcMsg) ev.sourceSeq = srcMsg.seq
  if (view.pins.has(msg.seq)) ev.pinned = true
  const mem = view.memoryBySeq.get(msg.seq)
  if (mem) ev.memoryKind = mem.kind
  if (Number.isSafeInteger(msg.goalRevision) && msg.goalRevision >= view.goalFrom && view.allGoalSeqs.has(msg.seq)) {
    ev.goalRevision = msg.goalRevision
  }
  const rev = view.revBySeq.get(msg.seq)
  if (rev) {
    const baseRev = rev.base && view.revById.has(rev.base) ? view.revById.get(rev.base) : null
    const supSeq = view.supersededBy.get(rev.id)
    ev.revision = {
      id: rev.id,
      title: rev.title,
      adopted: view.adoptedRev?.id === rev.id,
      ...(baseRev ? { baseSeq: baseRev.seq } : {}),
      ...(supSeq ? { supersededBySeq: supSeq } : {}),
    }
  }
  const out = view.outcomeBySeq.get(msg.seq)
  if (out) {
    const inv = out.workId && view.inviteById.has(out.workId) ? view.inviteById.get(out.workId) : null
    ev.outcome = {
      id: out.id,
      label: out.label,
      ...(inv ? { workId: inv.id, status: inv.work, stale: Boolean(inv.stale) } : {}),
    }
  }
  const workList = view.invitesByResult.get(msg.seq) || view.invitesByReview.get(msg.seq) || view.invitesBySeq.get(msg.seq)
  if (workList?.length) {
    const w = workList[0]
    const parent = w.parentId && view.inviteById.has(w.parentId) ? view.inviteById.get(w.parentId) : null
    ev.work = {
      id: w.id,
      status: w.work || w.status,
      ...(w.stale ? { stale: true } : {}),
      ...(w.resultSeq ? { resultSeq: w.resultSeq } : {}),
      ...(w.reviewSeq ? { reviewSeq: w.reviewSeq } : {}),
      ...(parent ? { parentSeq: parent.seq } : {}),
    }
  }
  const fileEntries = []
  const seenFiles = new Set()
  for (const id of Array.isArray(msg.fileIds) ? msg.fileIds : []) {
    const f = view.fileById.get(id)
    if (f && !seenFiles.has(f.id)) { seenFiles.add(f.id); fileEntries.push({ id: f.id, name: f.name, sha256: f.sha256 }) }
  }
  for (const f of view.filesBySeq.get(msg.seq) || []) {
    if (!seenFiles.has(f.id)) { seenFiles.add(f.id); fileEntries.push({ id: f.id, name: f.name, sha256: f.sha256 }) }
  }
  if (fileEntries.length) ev.files = fileEntries
  if (Array.isArray(msg.output?.files) && msg.output.files.length) {
    ev.presented = msg.output.files.map(f => String(f.path || '').split(/[\\/]/).pop()).filter(Boolean)
  }
  if (extra.humanRequirement) ev.humanRequirement = true
  if (extra.linkedFrom?.length) ev.linkedFrom = [...new Set(extra.linkedFrom)].sort((a, b) => a - b)
  return ev
}

function sourceDescriptor(msg, view) {
  if (view.revBySeq.has(msg.seq)) return { type: 'revision', id: view.revBySeq.get(msg.seq).id }
  if (view.outcomeBySeq.has(msg.seq)) return { type: 'outcome', id: view.outcomeBySeq.get(msg.seq).id }
  if (view.memoryBySeq.has(msg.seq)) return { type: 'memory', sourceSeq: view.memoryBySeq.get(msg.seq).source }
  if (view.allGoalSeqs.has(msg.seq)) return { type: 'goal', revision: msg.goalRevision }
  if (view.invitesByResult.has(msg.seq) || view.invitesByReview.has(msg.seq)) return { type: 'work' }
  if (msg.author === 'user') return { type: 'human' }
  if (msg.author === 'system') return { type: 'system' }
  return { type: 'member', id: msg.author }
}

function selectCandidates(view, excludeSet, seqRefs) {
  const messages = view.messages
  if (messages.length <= MAX_SCAN) {
    const list = []
    for (const msg of messages) {
      if (msg && !excludeSet.has(msg.seq) && view.canMsg(msg)) list.push(msg)
    }
    return list
  }
  // For very large histories, keep structured/high-value anchors + newest MAX_SCAN visible messages.
  const picked = new Set()
  const addAnchor = seq => {
    const msg = view.visibleAt(seq)
    if (msg && !excludeSet.has(msg.seq)) picked.add(msg)
  }
  for (const seq of seqRefs) addAnchor(seq)
  for (const seq of view.pins) addAnchor(seq)
  for (const seq of view.allGoalSeqs) addAnchor(seq)
  for (const seq of view.goalRefSeqs) addAnchor(seq)
  for (const mem of view.visibleMemory) { addAnchor(mem.seq); addAnchor(mem.source) }
  for (const rev of view.visibleRevisions) addAnchor(rev.seq)
  for (const out of view.visibleOutcomes) addAnchor(out.seq)
  for (const inv of view.visibleInvites) { addAnchor(inv.seq); addAnchor(inv.resultSeq); addAnchor(inv.reviewSeq) }
  for (const f of view.visibleFiles) addAnchor(f.seq)

  let recentCount = 0
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (!msg || excludeSet.has(msg.seq) || !view.canMsg(msg)) continue
    if (picked.has(msg)) continue
    if (recentCount < MAX_SCAN || isHumanRequirement(msg)) {
      picked.add(msg)
      if (recentCount < MAX_SCAN) recentCount++
    }
  }
  return [...picked].sort((a, b) => a.seq - b.seq)
}

function linkedNeighbors(msg, view) {
  const out = []
  const push = (seq, kind) => {
    const target = view.visibleAt(seq)
    if (target && target.seq !== msg.seq) out.push({ seq: target.seq, kind })
  }
  if (msg.replyTo) push(msg.replyTo, 'replyTo')
  if (msg.sourceSeq) push(msg.sourceSeq, 'sourceSeq')
  const mem = view.memoryBySeq.get(msg.seq)
  if (mem) push(mem.source, 'memorySource')
  for (const m2 of view.memoryBySource.get(msg.seq) || []) push(m2.seq, 'memoryEntry')
  const rev = view.revBySeq.get(msg.seq)
  if (rev) {
    if (rev.base && view.revById.has(rev.base)) push(view.revById.get(rev.base).seq, 'revisionBase')
    const sup = view.supersededBy.get(rev.id)
    if (sup) push(sup, 'revisionNext')
  }
  const outItem = view.outcomeBySeq.get(msg.seq)
  if (outItem?.workId && view.inviteById.has(outItem.workId)) {
    const inv = view.inviteById.get(outItem.workId)
    push(inv.seq, 'workTask')
    if (inv.reviewSeq) push(inv.reviewSeq, 'workReview')
  }
  for (const inv of view.invitesBySeq.get(msg.seq) || []) {
    if (inv.resultSeq) push(inv.resultSeq, 'workResult')
    if (inv.reviewSeq) push(inv.reviewSeq, 'workReview')
  }
  for (const inv of view.invitesByResult.get(msg.seq) || []) {
    push(inv.seq, 'workTask')
    if (inv.reviewSeq) push(inv.reviewSeq, 'workReview')
  }
  return out
}

export function recall(r, m, can, query, { limit = DEFAULT_LIMIT, exclude = [] } = {}) {
  const maxItems = Number.isSafeInteger(limit) ? Math.max(0, Math.min(MAX_LIMIT, limit)) : DEFAULT_LIMIT
  if (!r || !Array.isArray(r.messages) || !r.messages.length || maxItems === 0) return []
  if (typeof can !== 'function') return []

  const excludeSet = new Set()
  if (exclude && typeof exclude[Symbol.iterator] === 'function') {
    for (const n of exclude) if (Number.isSafeInteger(n) && n >= 1) excludeSet.add(n)
  }

  const parsed = parseQuery(query, r)
  if (!parsed.terms.length && !parsed.seqRefs.size && !parsed.memberIds.size) return []

  const view = makeRoomView(r, m, can, Infinity)
  const candidates = selectCandidates(view, excludeSet, parsed.seqRefs)
  if (!candidates.length) return []

  const latestSeq = candidates.at(-1).seq
  // Pass 1: normalize searchable text and compute document frequencies for IDF.
  const docs = new Array(candidates.length)
  const df = new Map()
  for (let i = 0; i < candidates.length; i++) {
    const msg = candidates[i]
    const raw = buildSearchableText(msg, view)
    const lower = normText(raw)
    const hits = []
    for (const t of parsed.terms) {
      if (termHits(lower, t.term)) {
        hits.push(t)
        df.set(t.term, (df.get(t.term) || 0) + 1)
      }
    }
    docs[i] = { msg, raw, lower, hits }
  }

  const N = candidates.length
  const scored = new Map()

  // Pass 2: score each matching candidate.
  for (const doc of docs) {
    const { msg, hits } = doc
    const seqHit = parsed.seqRefs.has(msg.seq)
    const memberHit = parsed.memberIds.has(msg.author)
    const isHumanReq = isHumanRequirement(msg)
    const isFar = latestSeq - msg.seq >= FAR_SEQ_DISTANCE
    const pinned = view.pins.has(msg.seq)
    const mem = view.memoryBySeq.get(msg.seq)
    const isGoalRef = view.goalRefSeqs.has(msg.seq)
    const isGoalMsg = view.allGoalSeqs.has(msg.seq)
    const rev = view.revBySeq.get(msg.seq)
    const isAdopted = Boolean(rev && view.adoptedRev?.id === rev.id)
    const isSuperseded = Boolean(rev && view.supersededBy.has(rev.id))
    const outItem = view.outcomeBySeq.get(msg.seq)
    const workHit = view.invitesByResult.has(msg.seq) || view.invitesByReview.has(msg.seq) || view.invitesBySeq.has(msg.seq)
    const hasFile = Boolean(view.filesBySeq.get(msg.seq)?.length || (msg.fileIds || []).some(id => view.fileById.has(id)))

    if (!seqHit && !hits.length && !(memberHit && parsed.terms.length === 0)) continue

    let score = 0
    const reasons = new Set()
    const matches = []
    const seenOrigin = new Set()

    if (seqHit) { score += 12; reasons.add('seq_ref') }
    if (memberHit) { score += 2.2; reasons.add('member') }

    let primaryHitCount = 0
    for (const t of hits) {
      const freq = df.get(t.term) || 1
      const idf = Math.log(1 + (N - freq + 0.5) / (freq + 0.5))
      score += t.weight * Math.max(0.45, idf)
      if (t.kind === 'phrase') { reasons.add('phrase'); primaryHitCount++ }
      else if (t.kind === 'keyword') { reasons.add('keyword'); primaryHitCount++ }
      else if (t.kind === 'alias') reasons.add('alias')
      const label = t.kind === 'alias' ? `${t.origin}≈${t.term}` : t.term
      if (!seenOrigin.has(label) && matches.length < 8) { seenOrigin.add(label); matches.push(label) }
    }

    // Coverage bonus when multiple distinct terms match.
    if (hits.length >= 2) score += Math.min(3.5, (hits.length - 1) * 0.75)
    if (primaryHitCount >= 2) score += 1.2

    // High-value structural & provenance boosts.
    if (isHumanReq) {
      score += parsed.isReqQuery ? 4.5 : (isFar ? 3.2 : 2.2)
      reasons.add('human_requirement')
    } else if (msg.author === 'user' && (hits.length || seqHit)) {
      score += 0.9
    }
    if (pinned) { score += 2.0; reasons.add('pinned') }
    if (mem) { score += 2.6; reasons.add('memory') }
    if (isGoalRef) { score += 2.4; reasons.add('goal_ref') }
    if (isGoalMsg) { score += 1.8; reasons.add('goal') }
    if (rev) {
      score += parsed.isChainQuery ? 2.6 : 1.6
      reasons.add('revision')
      if (isAdopted) { score += 2.2; reasons.add('adopted') }
      else if (isSuperseded) score -= 0.7
    }
    if (outItem) {
      score += parsed.isChainQuery ? 2.4 : 1.4
      reasons.add('outcome')
    }
    if (workHit) {
      const wList = view.invitesByResult.get(msg.seq) || view.invitesByReview.get(msg.seq) || view.invitesBySeq.get(msg.seq)
      if (wList.some(i => i.stale)) reasons.add('stale')
      score += parsed.isChainQuery ? 1.5 : 0.7
      reasons.add('work')
    }
    if (hasFile) { score += 0.5; reasons.add('file') }

    // Mild recency boost — disabled for human requirements, pins, memories, adopted revisions, and seq refs
    // so crucial far-away requirements are never buried by newer chatter.
    if (!isHumanReq && !pinned && !mem && !isAdopted && !seqHit && latestSeq > 0) {
      const dist = latestSeq - msg.seq
      score += 0.6 / (1 + dist / 40)
    }

    scored.set(msg.seq, { msg, raw: doc.raw, score, reasons, matches, hits, humanRequirement: isHumanReq, linkedFrom: [] })
  }

  // Pass 3: bounded linked reference & version/outcome chain expansion from top seeds.
  const seeds = [...scored.values()].sort((a, b) => b.score - a.score || b.msg.seq - a.msg.seq).slice(0, Math.min(maxItems, 6))
  const visited = new Set(seeds.map(s => s.msg.seq))
  const frontier = seeds.map(s => ({ entry: s, depth: 0 }))
  while (frontier.length && scored.size < maxItems * 6) {
    const { entry, depth } = frontier.shift()
    if (depth >= MAX_CHAIN_DEPTH) continue
    for (const nb of linkedNeighbors(entry.msg, view)) {
      if (excludeSet.has(nb.seq)) continue
      const target = view.visibleAt(nb.seq)
      if (!target) continue
      const existing = scored.get(nb.seq)
      if (existing) {
        if (!existing.linkedFrom.includes(entry.msg.seq)) {
          existing.linkedFrom.push(entry.msg.seq)
          existing.reasons.add('linked')
          existing.score += 0.55
        }
        continue
      }
      // Pull in direct 1-hop visible references/chains (e.g. replyTo human req, revision base, outcome task).
      if (depth === 0 && (entry.score >= 3.0 || parsed.seqRefs.has(entry.msg.seq))) {
        const isHumanReq = isHumanRequirement(target)
        const rev = view.revBySeq.get(target.seq)
        const outItem = view.outcomeBySeq.get(target.seq)
        const reasons = new Set(['linked'])
        if (isHumanReq) reasons.add('human_requirement')
        if (rev) { reasons.add('revision'); if (view.adoptedRev?.id === rev.id) reasons.add('adopted') }
        if (outItem) reasons.add('outcome')
        if (view.memoryBySeq.has(target.seq)) reasons.add('memory')
        if (view.pins.has(target.seq)) reasons.add('pinned')
        const raw = buildSearchableText(target, view)
        const linkedScore = Math.max(1.2, entry.score * (nb.kind === 'memorySource' || nb.kind === 'replyTo' ? 0.52 : 0.42)) + (isHumanReq ? 1.2 : 0)
        const added = { msg: target, raw, score: linkedScore, reasons, matches: [], hits: [], humanRequirement: isHumanReq, linkedFrom: [entry.msg.seq] }
        scored.set(target.seq, added)
        if (!visited.has(target.seq)) { visited.add(target.seq); frontier.push({ entry: added, depth: depth + 1 }) }
      }
    }
  }

  // Pass 4: sort and deduplicate exact / near-duplicate visible messages.
  const ranked = [...scored.values()].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    const aAdopted = a.reasons.has('adopted') ? 1 : 0
    const bAdopted = b.reasons.has('adopted') ? 1 : 0
    if (bAdopted !== aAdopted) return bAdopted - aAdopted
    const aReq = a.humanRequirement ? 1 : 0
    const bReq = b.humanRequirement ? 1 : 0
    if (bReq !== aReq) return bReq - aReq
    return b.msg.seq - a.msg.seq
  })

  const chosen = []
  const sigIndex = []
  for (const item of ranked) {
    const sig = dupSignature(item.msg)
    const bigrams = sig.length >= 16 ? bigramSet(sig) : null
    let dupTarget = null
    if (sig.length >= 8) {
      for (const prev of sigIndex) {
        if (prev.sig === sig || (bigrams && prev.bigrams && Math.abs(prev.sig.length - sig.length) <= 40 && jaccard(bigrams, prev.bigrams) >= 0.85)) {
          dupTarget = prev.item
          break
        }
      }
    }
    if (dupTarget && !item.reasons.has('seq_ref')) {
      dupTarget.duplicateCount = (dupTarget.duplicateCount || 0) + 1
      for (const tag of item.reasons) if (tag !== 'linked') dupTarget.reasons.add(tag)
      continue
    }
    if (chosen.length < maxItems) {
      chosen.push(item)
      if (sig.length >= 8) sigIndex.push({ sig, bigrams, item })
    }
  }

  // Pass 5: format output under total excerpt budget.
  let remainingChars = MAX_TOTAL_EXCERPT_CHARS
  const results = []
  for (let i = 0; i < chosen.length; i++) {
    const item = chosen[i]
    const leftCount = chosen.length - i
    const budget = Math.max(60, Math.min(MAX_EXCERPT_CHARS, remainingChars - Math.max(0, leftCount - 1) * 60))
    const excerpt = bestExcerpt(item.msg.text || item.raw, item.hits, budget)
    remainingChars = Math.max(0, remainingChars - excerpt.length)
    const reasonList = [...item.reasons]
    const reasonText = reasonList.map(k => REASON_LABELS[k] || k).join('、')
    const evidence = collectEvidence(item.msg, view, { humanRequirement: item.humanRequirement, linkedFrom: item.linkedFrom })
    results.push({
      seq: item.msg.seq,
      name: item.msg.name || item.msg.author || '',
      author: item.msg.author,
      ...(item.msg.at != null ? { at: item.msg.at } : {}),
      excerpt,
      reason: reasonText,
      reasons: reasonList,
      score: Math.round(item.score * 100) / 100,
      source: sourceDescriptor(item.msg, view),
      ...(Object.keys(evidence).length ? { evidence } : {}),
      ...(item.matches.length ? { matches: item.matches } : {}),
      ...(item.duplicateCount ? { duplicateCount: item.duplicateCount } : {}),
    })
  }
  return results
}

function pushSeq(list, seen, seq) {
  if (!Number.isSafeInteger(seq) || seq < 1 || seen.has(seq)) return
  seen.add(seq)
  list.push(seq)
}

function capSeqs(list, max = MAX_KEY_SEQS) {
  const sorted = [...list].sort((a, b) => a - b)
  return sorted.length > max ? sorted.slice(-max) : sorted
}

export function briefing(r, m, can, after, cut) {
  const messages = Array.isArray(r?.messages) ? r.messages : []
  const effectiveAfter = Number.isSafeInteger(after) && after >= 0 ? after : (Number.isSafeInteger(m?.cursor) && m.cursor >= 0 ? m.cursor : 0)
  const effectiveCut = Number.isSafeInteger(cut) && cut >= 0 ? cut : messages.length

  const empty = {
    after: effectiveAfter,
    cut: effectiveCut,
    hasUpdates: false,
    counts: {
      total: 0, human: 0, humanRequirements: 0, goals: 0, notices: 0, memory: 0,
      revisions: 0, outcomes: 0, completed: 0, stale: 0, needsResponse: 0, files: 0, pinned: 0,
    },
    keySeqs: {
      human: [], humanRequirements: [], goals: [], notices: [], memory: [],
      revisions: [], adopted: [], outcomes: [], completed: [], stale: [], needsResponse: [], files: [], pinned: [],
    },
    todos: [],
    goal: null,
    adopted: null,
    summary: '无新增可见消息',
  }
  if (!r || typeof can !== 'function' || m?.removed) return empty

  const view = makeRoomView(r, m, can, effectiveCut)
  const seqBuckets = {
    human: [], humanRequirements: [], goals: [], notices: [], memory: [],
    revisions: [], adopted: [], outcomes: [], completed: [], stale: [], needsResponse: [], files: [], pinned: [],
  }
  const seen = Object.fromEntries(Object.keys(seqBuckets).map(k => [k, new Set()]))
  let total = 0

  const isNew = seq => seq > effectiveAfter && seq <= effectiveCut
  const meId = m?.id

  // Scan visible messages strictly in (after, cut].
  for (const msg of messages) {
    if (!msg || !isNew(msg.seq) || !view.canMsg(msg)) continue
    total++
    if (msg.author === 'user') {
      pushSeq(seqBuckets.human, seen.human, msg.seq)
      if (isHumanRequirement(msg)) pushSeq(seqBuckets.humanRequirements, seen.humanRequirements, msg.seq)
    }
    if (view.allGoalSeqs.has(msg.seq)) pushSeq(seqBuckets.goals, seen.goals, msg.seq)
    if (isNoticeAnnouncement(msg)) pushSeq(seqBuckets.notices, seen.notices, msg.seq)
    if (view.memoryBySeq.has(msg.seq)) pushSeq(seqBuckets.memory, seen.memory, msg.seq)
    if (view.revBySeq.has(msg.seq)) pushSeq(seqBuckets.revisions, seen.revisions, msg.seq)
    if (view.outcomeBySeq.has(msg.seq)) {
      pushSeq(seqBuckets.outcomes, seen.outcomes, msg.seq)
      pushSeq(seqBuckets.completed, seen.completed, msg.seq)
    }
    if (view.filesBySeq.get(msg.seq)?.length) pushSeq(seqBuckets.files, seen.files, msg.seq)
    if (view.pins.has(msg.seq)) pushSeq(seqBuckets.pinned, seen.pinned, msg.seq)
  }

  // Adopted revision (visible & <= cut).
  const adopted = view.adoptedRev ? { id: view.adoptedRev.id, seq: view.adoptedRev.seq, title: view.adoptedRev.title } : null
  if (adopted) pushSeq(seqBuckets.adopted, seen.adopted, adopted.seq)

  // Work items: completed (passed reviews / new outcomes), stale, and member-specific todos.
  const todos = []
  const todoSeen = new Set()
  const addTodo = item => {
    const key = `${item.kind}:${item.id || item.seq || item.label || ''}`
    if (todoSeen.has(key)) return
    todoSeen.add(key)
    todos.push(item)
  }

  for (const inv of view.visibleInvites) {
    const fromName = view.memberById.get(inv.from)?.handle || inv.from
    const refSeq = inv.resultSeq || inv.seq
    if (inv.work === 'pass' && (isNew(inv.reviewSeq) || isNew(inv.resultSeq))) {
      pushSeq(seqBuckets.completed, seen.completed, inv.reviewSeq || inv.resultSeq)
    }
    if (inv.stale && inv.work !== 'cancelled') {
      pushSeq(seqBuckets.stale, seen.stale, refSeq)
      if (inv.to === meId || inv.from === meId) {
        pushSeq(seqBuckets.needsResponse, seen.needsResponse, refSeq)
        addTodo({
          kind: 'stale',
          seq: refSeq,
          id: inv.id,
          from: fromName,
          status: inv.work,
          stale: true,
          isNew: isNew(refSeq),
          summary: String(inv.question || '').slice(0, 80),
        })
      }
    }
    if (!meId) continue
    if (inv.to === meId && ['assigned', 'rework'].includes(inv.work)) {
      pushSeq(seqBuckets.needsResponse, seen.needsResponse, inv.reviewSeq || inv.seq)
      if (!inv.stale) {
        addTodo({
          kind: inv.work === 'rework' ? 'rework' : 'delegate',
          seq: inv.reviewSeq || inv.seq,
          id: inv.id,
          from: fromName,
          status: inv.work,
          isNew: isNew(inv.seq) || isNew(inv.reviewSeq),
          summary: String(inv.question || '').slice(0, 80),
        })
      }
    } else if (inv.from === meId && ['submitted', 'unconfirmed'].includes(inv.work)) {
      pushSeq(seqBuckets.needsResponse, seen.needsResponse, inv.resultSeq || inv.seq)
      if (!inv.stale) {
        addTodo({
          kind: 'review',
          seq: inv.resultSeq || inv.seq,
          id: inv.id,
          from: view.memberById.get(inv.to)?.handle || inv.to,
          status: inv.work,
          isNew: isNew(inv.resultSeq || inv.seq),
          summary: String(inv.question || '').slice(0, 80),
        })
      }
    } else if (inv.to === meId && inv.status === 'pending' && !inv.work) {
      pushSeq(seqBuckets.needsResponse, seen.needsResponse, inv.seq)
      addTodo({
        kind: 'invite',
        seq: inv.seq,
        id: inv.id,
        from: fromName,
        status: 'pending',
        isNew: isNew(inv.seq),
        summary: String(inv.question || '').slice(0, 80),
      })
    }
  }

  // Direct @mentions and replies to `m` in (after, cut].
  if (meId) {
    const meHandle = typeof m?.handle === 'string' ? m.handle.toLowerCase() : ''
    for (const msg of messages) {
      if (!msg || !isNew(msg.seq) || !view.canMsg(msg) || msg.author === meId || msg.author === 'system') continue
      const mentionedIds = extractMemberMentions(r, msg.text, msg.author)
      const isAllHuman = msg.author === 'user' && meHandle && /(?:^|[\s,，:：])[@＠]all\b/i.test(msg.text || '')
      if (mentionedIds.includes(meId) || isAllHuman) {
        pushSeq(seqBuckets.needsResponse, seen.needsResponse, msg.seq)
        addTodo({
          kind: 'mention',
          seq: msg.seq,
          from: msg.name || msg.author,
          isNew: true,
          summary: String(msg.text || '').replace(/\s+/g, ' ').slice(0, 80),
        })
        continue
      }
      if (msg.replyTo) {
        const parent = view.visibleAt(msg.replyTo)
        if (parent && parent.author === meId) {
          pushSeq(seqBuckets.needsResponse, seen.needsResponse, msg.seq)
          addTodo({
            kind: 'reply',
            seq: msg.seq,
            from: msg.name || msg.author,
            replyTo: parent.seq,
            isNew: true,
            summary: String(msg.text || '').replace(/\s+/g, ' ').slice(0, 80),
          })
        }
      }
    }

    // Active waits targeting `m` (never leak invisible waiter cursors or messages).
    for (const w of Array.isArray(r?.waits) ? r.waits : []) {
      if (!w || w.status !== 'waiting' || w.target !== meId) continue
      const waiter = view.memberById.get(w.memberId)
      if (!waiter || waiter.removed) continue
      addTodo({
        kind: 'wait_target',
        id: w.id,
        from: waiter.handle || w.memberId,
        label: w.label,
        summary: `等待你提交「${w.label}」`,
      })
    }

    // Pending inbox entries for `m`, strictly filtered by visible seq.
    const inbox = r?.inboxes?.[meId]
    if (Array.isArray(inbox)) {
      for (const item of inbox) {
        if (!item || !item.seq) continue
        const msg = view.visibleAt(item.seq)
        if (!msg) continue
        const normKind = item.kind === 'member_mention' ? 'mention' : (item.kind || 'inbox')
        if ((normKind === 'mention' || normKind === 'reply') && todos.some(t => t.seq === msg.seq && (t.kind === 'mention' || t.kind === 'reply'))) continue
        pushSeq(seqBuckets.needsResponse, seen.needsResponse, msg.seq)
        addTodo({
          kind: normKind,
          seq: msg.seq,
          from: msg.name || msg.author,
          isNew: isNew(msg.seq),
          summary: String(msg.text || '').replace(/\s+/g, ' ').slice(0, 80),
        })
      }
    }
  }

  // Sort todos: stale/delegate/rework/review first, then newest.
  const priority = { stale: 0, rework: 1, delegate: 2, review: 3, wait_target: 4, invite: 5, mention: 6, reply: 7 }
  todos.sort((a, b) => (priority[a.kind] ?? 8) - (priority[b.kind] ?? 8) || (b.seq || 0) - (a.seq || 0))
  const finalTodos = todos.slice(0, MAX_TODOS)

  // Current visible goal metadata (never leak invisible refs/files/reports).
  const goal = view.visibleGoal
    ? {
        revision: view.visibleGoal.revision,
        seq: view.visibleGoal.seq,
        status: view.visibleGoal.status,
        strategy: view.visibleGoal.strategy,
        changed: isNew(view.visibleGoal.seq),
      }
    : null

  const counts = {
    total,
    human: seqBuckets.human.length,
    humanRequirements: seqBuckets.humanRequirements.length,
    goals: seqBuckets.goals.length,
    notices: seqBuckets.notices.length,
    memory: seqBuckets.memory.length,
    revisions: seqBuckets.revisions.length,
    outcomes: seqBuckets.outcomes.length,
    completed: seqBuckets.completed.length,
    stale: seqBuckets.stale.length,
    needsResponse: seqBuckets.needsResponse.length,
    files: seqBuckets.files.length,
    pinned: seqBuckets.pinned.length,
  }

  const keySeqs = Object.fromEntries(Object.entries(seqBuckets).map(([k, v]) => [k, capSeqs(v)]))

  const parts = []
  if (counts.human) parts.push(`人类 ${counts.human}`)
  if (counts.humanRequirements) parts.push(`要求 ${counts.humanRequirements}`)
  if (counts.goals) parts.push(`目标 ${counts.goals}`)
  if (counts.notices) parts.push(`公告 ${counts.notices}`)
  if (counts.memory) parts.push(`记忆 ${counts.memory}`)
  if (counts.revisions) parts.push(`修订 ${counts.revisions}`)
  if (counts.outcomes) parts.push(`成果 ${counts.outcomes}`)
  if (counts.completed) parts.push(`完成 ${counts.completed}`)
  if (counts.stale) parts.push(`失效 ${counts.stale}`)
  if (counts.files) parts.push(`文件 ${counts.files}`)
  if (counts.needsResponse) parts.push(`需回应 ${counts.needsResponse}`)
  if (!counts.needsResponse && finalTodos.length) parts.push(`待办 ${finalTodos.length}`)

  const summary = total > 0
    ? `新增 ${total} 条${parts.length ? `（${parts.join('，')}）` : ''}`
    : (finalTodos.length ? `无新增消息，有 ${finalTodos.length} 项待本人关注` : '无新增可见消息')

  return {
    after: effectiveAfter,
    cut: effectiveCut,
    hasUpdates: total > 0 || finalTodos.length > 0,
    counts,
    keySeqs,
    todos: finalTodos,
    goal,
    adopted,
    summary,
  }
}
