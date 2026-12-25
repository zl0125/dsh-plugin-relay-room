import { number, str } from './room.js'

export const KNOWLEDGE_KINDS = [
  '要求', '偏好', '决定', '已否决', '目标', '方案', '问题', '修复', '经验', '验证', '待核对',
]

export const KNOWLEDGE_STATUSES = ['active', 'superseded', 'conflict', 'pending', 'retired']

export const CONFIDENCE_LEVELS = [
  'unverified', 'member_report', 'structured_record', 'human_stated', 'human_confirmed', 'verified',
]

const CONFIDENCE_RANK = Object.fromEntries(CONFIDENCE_LEVELS.map((k, i) => [k, i]))

const KIND_ALIASES = {
  要求: '要求', requirement: '要求', constraint: '要求', rule: '要求',
  偏好: '偏好', preference: '偏好',
  决定: '决定', decision: '决定',
  已否决: '已否决', rejected: '已否决', veto: '已否决',
  目标: '目标', goal: '目标',
  方案: '方案', plan: '方案', proposal: '方案', revision: '方案',
  问题: '问题', issue: '问题', problem: '问题', bug: '问题',
  修复: '修复', fix: '修复', patch: '修复',
  经验: '经验', lesson: '经验', experience: '经验',
  验证: '验证', verification: '验证', verify: '验证', test: '验证', evidence: '验证',
  待核对: '待核对', open: '待核对', pending: '待核对',
}

const VALID_REVIEW_STATUS = new Set(['confirmed', 'retired', 'pending'])

// Fast pre-filter for obvious noise before running extraction rules.
const NOISE_EXACT_RE = /^(?:你好|您好|嗨|哈喽|早安|晚安|谢谢|感谢|多谢|辛苦了?|收到|好的|好哒|行|可以|没问题|同意|赞同|附议|支持|明白|了解|知道了?|嗯+|哦+|啊+|哈哈+|呵呵+|是的|对的?|ok(?:ay)?|yes|no|yep|nope|thanks?|thx|ty|got\s+it|lgtm|done|nice|cool|hi|hello|hey|\+1|👍|👌|🙏|✅|\[(?:silent|pass)\])[\s!！。.~～]*$/i
const SYSTEM_NOISE_RE = /^(?:已移出群聊|.+ 已移出群聊|已停用群记忆 #\d+|群管理请求未生效|群目标已更新 · 第 \d+ 版|群目标 V\d+ (?:已恢复共享|已暂停推进|已确认完成|已结束)|共享文件[：:]|已采纳 #\d+ 的候选方案)/
const STRUCTURED_BROADCAST_RE = /^(?:群记忆（|候选版本[：:]|提交「|复查 #\d+ · )/
const SCAN_CHAR_LIMIT = 8000
const MAX_SNIPPET = 240
const MAX_EVIDENCE_ITEMS = 8
const MAX_EVIDENCE_LEN = 180

// Domain slot patterns (ordered most specific first).
const FILE_PATH_RE = /(?:^|[\s"'`（(，,：:])((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_-]+\.(?:[mc]?js|jsx|tsx?|py|go|rs|java|kt|json|ya?ml|toml|sql|md|sh|ps1|css|html|vue|svelte))(?=$|[\s"'`）)，,。；;：:])/i
const SCHEME_RE = /方案\s*([A-Za-z0-9一二三四五六七八九十]{1,6})/i
const LANG_VALUE_RE = /(中文|简体中文|繁体中文|英文|英语|english|chinese|日文|日语|japanese)/i
const DB_VALUE_RE = /\b(sqlite|postgresql|postgres|mysql|mariadb|mongodb|redis|duckdb|clickhouse)\b/i
const STYLE_CONCISE_RE = /(简洁|简短|精简|言简意赅|不要啰嗦|concise|brief)/i
const STYLE_DETAIL_RE = /(详细|详尽|展开说明|完整说明|detailed|verbose)/i
const BACKTICK_RE = /`([^`\r\n]{2,48})`/
const IDENT_STOP_WORDS = new Set([
  'ok', 'okay', 'id', 'pr', 'ui', 'ux', 'ai', 'api', 'url', 'uri', 'cli', 'sdk', 'bug', 'fix',
  'the', 'and', 'for', 'not', 'use', 'all', 'new', 'old', 'run', 'get', 'set', 'has', 'are',
  'was', 'can', 'will', 'true', 'false', 'null', 'none', 'pass', 'fail', 'test', 'todo',
  'http', 'https', 'html', 'json', 'yaml', 'yml', 'utf8', 'node', 'seq', 'rev', 'msg',
])
const ASCII_IDENT_RE = /\b([A-Za-z][A-Za-z0-9_.-]{2,31})\b/g

// Extraction regexes (linear, no nested quantifiers).
const HUMAN_NOISE_HINT_RE = /(?:不用谢|不用客气|不用管|不用担心|不用着急|不用慌|别客气|别担心|没必要谢)/
const HEDGE_RE = /(?:也许|可能|或许|暂时不确定|还没决定|未决定|待决定|再决定|不确定|暂未确定|不好决定|要不要|是否|怎么|为什么|如何|能否|可不可以|觉得.+怎么样)/
const OVERRIDE_CUE_RE = /(?:改为|改用|改成|换成|替换为|取代|替代|不再|撤回|推翻|重新决定|重新采用|重新启用|解除|恢复使用)/

const HUMAN_REQ_RE = /(?:以后|后续|从现在起|长期|一律|始终|默认|必须|务必|严禁|禁止|不得|不许|不允许|不要再|别再|请始终|请务必|统一使用|统一采用|规范[：:]|规则[：:]|要求[：:]|约束[：:])/
const HUMAN_PREF_RE = /(?:我(?:个人)?(?:更)?(?:偏好|喜欢|习惯|倾向于?)|偏好[：:]|(?:回复|回答|输出|代码|文档|注释|命名|格式|日志)(?:请|要|尽量|一律)?(?:用|保持|使用|采用|简洁|简短|详细|中文|英文|精简)|尽量(?:用|采用|保持)(?:中文|英文|简洁|简短|精简|详细))/
const HUMAN_VETO_RE = /(?:否决|不采纳|放弃|废弃|禁用|停用|淘汰|取消(?:使用|采用)?|不要(?:再)?用|别(?:再)?用|不再(?:使用|采用)|不用)(?:了|掉)?\s*(?:这个|该|原|旧)?(?:方案|做法|思路|策略|方式|版本|依赖|库|框架|接口|功能|选项|[A-Za-z0-9_.-]{1,24}|[\u4e00-\u9fa5]{1,16})/
const HUMAN_DECISION_RE = /(?:决定|拍板|敲定|确定(?:采用|使用|选用|用|方案|改用|改为|改成)|就(?:按|用|选|定)|确认(?:采用|使用|选用|方案)|最终(?:选择|采用|确定|方案)|采纳(?:方案|建议)?|同意(?:采用|使用|方案)|改用|改为|改成)/
const HUMAN_GOAL_RE = /(?:(?:我们的|本群|项目|最终|长期|本期|阶段)?目标(?:是|为|[：:]))/
const HUMAN_FIX_RE = /(?:已修复|修复了|修好了|问题已解决|bug\s*已修|确认修复|已解决)/i
const HUMAN_VERIFY_POS_RE = /(?:实测|验证|测试|复测)(?:全部)?(?:通过|成功|无误|正常|ok)|已验证|已实测|测试(?:全部)?通过|all\s+tests?\s+pass(?:ed)?/i
const HUMAN_VERIFY_NEG_RE = /(?:实测|验证|测试|复测)(?:失败|未通过|报错|不通过)|测试失败|断言失败|未通过|\d+\s+failed/i
const ISSUE_RE = /(?:遇到|发现|出现|存在|复现|报错|异常|崩溃|故障|缺陷|问题[：:]|bug[：:\s]|回归问题|阻塞|超时|泄漏|error[：:\s]|exception)/i

const MEMBER_FIX_RE = /(?:已修复|修复了|修好了|已解决|完成修复|\bfixed\b|\bpatched\b)/i
const MEMBER_VERIFY_POS_RE = /(?:(?:验证|测试|复测|实测|检查)(?:全部)?(?:通过|无误|成功|正常)|所有测试(?:均已|全部)?通过|全部通过|\btests?\s+pass(?:ed)?\b|\bpassed\s+\d+\b|\ball\s+pass(?:ed)?\b)/i
const MEMBER_VERIFY_NEG_RE = /(?:(?:验证|测试|复测|实测)(?:失败|未通过|不通过|报错)|断言失败|\b\d+\s+failed\b|\btests?\s+failed?\b)/i
const MEMBER_LESSON_RE = /(?:经验[：:]|教训[：:]|踩坑|根因[：:]|根本原因|原因在于|注意事项?[：:]|排查发现|经排查|最佳实践|建议避免|陷阱|误区|需要注意)/
const MEMBER_PLAN_RE = /(?:^(?:方案|建议)[：:]|(?:修改|实现|设计|替代|解决)方案[：:]|建议(?:采用|使用|改为|改用|先)|设计如下)/

const POSITIVE_POLARITY_RE = /(?:采用|使用|选用|用|启用|开启|保留|确定|决定|就按|采纳|通过|成功|正常|无误|修复|解决|允许|同意|支持|恢复)/i
const NEGATIVE_POLARITY_RE = /(?:否决|放弃|废弃|禁用|停用|淘汰|禁止|严禁|不得|不许|不允许|不要|别用|不用|不采用|不采纳|移除|删除|关闭|失败|未通过|不通过|报错|异常|崩溃|阻塞|返工|缺陷|故障|问题)/i

const EXEC_TOOL_RE = /(?:pwsh|powershell|bash|shell|exec|run_command|run_code|terminal|pytest|vitest|jest|mocha|node|npm|pnpm|python|cargo|go\s+test)/i
const WRITE_TOOL_RE = /(?:写入后版本|write|edit|patch|apply_patch|create_file|update_file)/i
const ERROR_TOOL_RE = /(?:工具报错|已按工具上限拦截|permission denied|sandbox.*denied)/i

// WeakMap cache per room object so repeat queries and appends stay fast without mutating r.
const roomCaches = new WeakMap()

function clip(text, max = MAX_SNIPPET) {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  return s.length <= max ? s : s.slice(0, max - 1) + '…'
}

function normText(text) {
  return String(text || '').toLowerCase().replace(/[\s，,。；;：:！!？?、"'`（）()\[\]{}·\-—]+/g, '')
}

function stripNonClaimBlocks(raw) {
  if (!raw || typeof raw !== 'string') return ''
  let text = raw.slice(0, SCAN_CHAR_LIMIT)
  // Strip fenced code blocks and markdown blockquotes before extracting claims.
  text = text.replace(/```[\s\S]*?```/g, '\n').replace(/~~~[\s\S]*?~~~/g, '\n')
  const lines = text.split(/\r?\n/)
  const kept = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('>')) continue
    kept.push(trimmed)
  }
  return kept.join('\n')
}

function splitSentences(text) {
  if (!text) return []
  const parts = text.split(/[\n。！？!?；;]+/)
  const out = []
  for (const p of parts) {
    const s = p.replace(/^(?:[-*+•]\s+|\d+[.)、]\s+)/, '').trim()
    if (s.length < 4) continue
    if (NOISE_EXACT_RE.test(s)) continue
    out.push(s)
    if (out.length >= 24) break
  }
  return out
}

function isReadableMessage(r, msg, can) {
  if (!msg || msg.channel !== 'public') return false
  if (msg.delivery && msg.delivery.state !== 'applied') return false
  return Boolean(can(msg))
}

function getMsgAt(r, seq, bySeq) {
  if (!Number.isSafeInteger(seq) || seq < 1) return null
  const messages = r.messages || []
  const direct = messages[seq - 1]
  if (direct && direct.seq === seq) return direct
  return bySeq ? bySeq.get(seq) || null : null
}

function inspectEvidence(msg) {
  const rawTools = Array.isArray(msg?.tools) ? msg.tools : []
  const versions = Array.isArray(msg?.versions) ? msg.versions : []
  const outputs = Array.isArray(msg?.output?.files) ? msg.output.files : []
  const failEvidence = Array.isArray(msg?.failure?.evidence) ? msg.failure.evidence : []

  const items = []
  let hasToolError = Boolean(msg?.status === 'error' || msg?.failure)
  let hasWriteEvidence = versions.length > 0
  let hasExecEvidence = false
  let hasAnyTool = rawTools.length > 0 || failEvidence.length > 0

  for (const line of [...rawTools, ...failEvidence]) {
    if (typeof line !== 'string' || !line.trim()) continue
    const clean = clip(line, MAX_EVIDENCE_LEN)
    if (items.length < MAX_EVIDENCE_ITEMS && !items.includes(clean)) items.push(clean)
    if (ERROR_TOOL_RE.test(clean)) hasToolError = true
    else if (/已返回/.test(clean)) {
      if (WRITE_TOOL_RE.test(clean)) hasWriteEvidence = true
      if (EXEC_TOOL_RE.test(clean)) hasExecEvidence = true
    } else if (/^写入后版本/.test(clean)) {
      hasWriteEvidence = true
    }
  }
  for (const v of versions) {
    if (!v?.path) continue
    const label = v.sha256 ? `版本 · ${v.path} · ${String(v.sha256).slice(0, 12)}` : `版本 · ${v.path}`
    if (items.length < MAX_EVIDENCE_ITEMS) items.push(clip(label, MAX_EVIDENCE_LEN))
  }
  for (const f of outputs) {
    if (!f?.path) continue
    const name = String(f.path).split(/[\\/]/).pop()
    if (items.length < MAX_EVIDENCE_ITEMS) items.push(clip(`交付 · ${name}`, MAX_EVIDENCE_LEN))
  }
  return { hasToolError, hasWriteEvidence, hasExecEvidence, hasAnyTool, items }
}

function extractSlotAndTopic(kind, text) {
  const s = String(text || '')
  const scheme = SCHEME_RE.exec(s)
  if (scheme) {
    const val = scheme[1].toLowerCase()
    return { topic: `方案${val}`, slot: 'choice:scheme', value: val }
  }
  const db = DB_VALUE_RE.exec(s)
  if (db) {
    const val = db[1].toLowerCase().replace('postgresql', 'postgres')
    return { topic: val, slot: 'choice:db', value: val }
  }
  if (/(?:回复|回答|输出|注释|文档|语言)/.test(s)) {
    const lang = LANG_VALUE_RE.exec(s)
    if (lang) {
      const raw = lang[1].toLowerCase()
      const val = raw.includes('英') || raw === 'english' ? 'en'
        : raw.includes('日') || raw === 'japanese' ? 'ja' : 'zh'
      return { topic: `语言:${val}`, slot: 'pref:lang', value: val }
    }
    if (STYLE_CONCISE_RE.test(s)) return { topic: '风格:简洁', slot: 'pref:style', value: 'concise' }
    if (STYLE_DETAIL_RE.test(s)) return { topic: '风格:详细', slot: 'pref:style', value: 'detailed' }
  }
  if (kind === '偏好') {
    if (STYLE_CONCISE_RE.test(s)) return { topic: '风格:简洁', slot: 'pref:style', value: 'concise' }
    if (STYLE_DETAIL_RE.test(s)) return { topic: '风格:详细', slot: 'pref:style', value: 'detailed' }
  }
  const file = FILE_PATH_RE.exec(s)
  if (file) {
    const p = file[1].toLowerCase().replace(/\\/g, '/')
    return { topic: p, slot: `file:${p}`, value: p }
  }
  const bt = BACKTICK_RE.exec(s)
  if (bt) {
    const tok = bt[1].trim().toLowerCase()
    if (!IDENT_STOP_WORDS.has(tok) && tok.length >= 2) {
      return { topic: tok, slot: `ident:${tok}`, value: tok }
    }
  }
  ASCII_IDENT_RE.lastIndex = 0
  let m
  while ((m = ASCII_IDENT_RE.exec(s)) !== null) {
    const tok = m[1].toLowerCase()
    if (IDENT_STOP_WORDS.has(tok) || /^\d+$/.test(tok)) continue
    return { topic: tok, slot: `ident:${tok}`, value: tok }
  }
  // Fallback: compact Chinese noun anchor if present.
  const stripped = s
    .replace(/^(?:以后|后续|长期|一律|始终|默认|必须|务必|严禁|禁止|不得|不要再|别再|不要用|别用|不再|决定|拍板|确定|采用|使用|否决|放弃|废弃|偏好|已修复|修复了|修好了|已解决|验证通过|测试通过|测试失败|遇到|发现|出现|存在|建议|方案|目标|问题|经验|教训|踩坑|根因|注意|群记忆|改用|改为|改成)[：:\s]*/g, '')
    .replace(/[\s，,。；;：:！!？?、"'`（）()]/g, '')
  const topic = stripped.slice(0, 12).toLowerCase()
  return { topic, slot: '', value: '' }
}

function detectPolarity(kind, text) {
  if (kind === '已否决') return 'negative'
  if (kind === '问题') return 'negative'
  if (kind === '修复') return 'positive'
  const neg = NEGATIVE_POLARITY_RE.test(text)
  const pos = POSITIVE_POLARITY_RE.test(text)
  if (neg && !pos) return 'negative'
  if (pos && !neg) return 'positive'
  // If both appear, look at the first strong directive word.
  if (neg && pos) {
    const ni = text.search(NEGATIVE_POLARITY_RE)
    const pi = text.search(POSITIVE_POLARITY_RE)
    return ni < pi ? 'negative' : 'positive'
  }
  return 'neutral'
}

function makeRawEntry({
  seq, at, author, name, origin, kind, text, confidence,
  initialStatus = 'active', reason = '', evidence = [],
  reqSourceSeq = null, msgSourceSeq = null, replyTo = null,
  workId = null, resultSeq = null, goalRevision = null,
  revisionId = null, revisionBase = null, isAdopted = false,
  memoryRetired = false, stale = false, reviewVerdict = null,
  goalStatus = null, slotOverride = '', topicOverride = '',
  valueOverride = '', polarityOverride = '', overrideCue = false,
  memberSelfClaim = false,
}) {
  const cleanText = clip(text)
  const extracted = extractSlotAndTopic(kind, cleanText)
  const slot = slotOverride || extracted.slot
  const topic = topicOverride || extracted.topic
  const value = valueOverride || extracted.value
  const polarity = polarityOverride || detectPolarity(kind, cleanText)
  return {
    seq,
    at: Number.isFinite(at) ? at : 0,
    author: author || 'system',
    name: name || author || '系统',
    origin,
    kind,
    text: cleanText,
    norm: normText(cleanText),
    confidence,
    initialStatus,
    reason,
    evidence: evidence.slice(0, MAX_EVIDENCE_ITEMS),
    reqSourceSeq,
    msgSourceSeq,
    replyTo,
    workId,
    resultSeq,
    goalRevision,
    revisionId,
    revisionBase,
    isAdopted,
    memoryRetired,
    stale,
    reviewVerdict,
    goalStatus,
    slot,
    topic,
    value,
    polarity,
    overrideCue: Boolean(overrideCue || OVERRIDE_CUE_RE.test(cleanText)),
    memberSelfClaim,
  }
}

function extractMessageTextEntries(msg, ev) {
  const text = msg.text
  if (!text || typeof text !== 'string') return []
  if (SYSTEM_NOISE_RE.test(text) || STRUCTURED_BROADCAST_RE.test(text)) return []
  if (NOISE_EXACT_RE.test(text.trim())) return []

  const isUser = msg.author === 'user'
  const isSystem = msg.author === 'system'
  if (isSystem) return []

  const cleaned = stripNonClaimBlocks(text)
  const sentences = splitSentences(cleaned)
  if (!sentences.length) return []

  const entries = []
  const seenKey = new Set()
  const push = (kind, sentence, opts = {}) => {
    const k = `${kind}:${normText(sentence).slice(0, 32)}`
    if (seenKey.has(k)) return
    seenKey.add(k)
    entries.push(makeRawEntry({
      seq: msg.seq,
      at: msg.at,
      author: msg.author,
      name: msg.name,
      origin: isUser ? 'human' : 'member',
      kind,
      text: sentence,
      msgSourceSeq: msg.sourceSeq || null,
      replyTo: msg.replyTo || null,
      evidence: ev.items,
      ...opts,
    }))
  }

  if (isUser) {
    for (const s of sentences) {
      if (HUMAN_NOISE_HINT_RE.test(s) && s.length <= 16) continue
      const isQuestion = /[？?]$/.test(s) || HEDGE_RE.test(s)
      if (HUMAN_VETO_RE.test(s) && !HUMAN_NOISE_HINT_RE.test(s) && !isQuestion) {
        push('已否决', s, { confidence: 'human_stated' })
      } else if (HUMAN_GOAL_RE.test(s) && !isQuestion) {
        push('目标', s, { confidence: 'human_stated', slotOverride: 'human:goal' })
      } else if (HUMAN_REQ_RE.test(s) && !isQuestion) {
        push('要求', s, { confidence: 'human_stated' })
      } else if (HUMAN_PREF_RE.test(s) && !isQuestion) {
        push('偏好', s, { confidence: 'human_stated' })
      } else if (HUMAN_DECISION_RE.test(s) && !isQuestion) {
        push('决定', s, { confidence: 'human_stated' })
      } else if (HUMAN_VERIFY_NEG_RE.test(s)) {
        push('验证', s, { confidence: 'human_stated', polarityOverride: 'negative' })
      } else if (HUMAN_VERIFY_POS_RE.test(s) && !isQuestion) {
        push('验证', s, { confidence: 'human_stated', polarityOverride: 'positive' })
      } else if (HUMAN_FIX_RE.test(s) && !isQuestion) {
        push('修复', s, { confidence: 'human_stated' })
      } else if (ISSUE_RE.test(s) && !isQuestion) {
        push('问题', s, { confidence: 'human_stated' })
      }
    }
    return entries
  }

  // Member messages: strictly prevent self-claims from masquerading as human directives or verified facts.
  // Tool return summaries (e.g. pwsh/edit 已返回) never prove tests passed or a fix is verified.
  for (const s of sentences) {
    const isQuestion = /[？?]$/.test(s)
    if (MEMBER_VERIFY_NEG_RE.test(s)) {
      push('验证', s, {
        confidence: ev.hasToolError ? 'structured_record' : 'member_report',
        initialStatus: 'active',
        polarityOverride: 'negative',
        memberSelfClaim: !ev.hasToolError,
      })
    } else if (MEMBER_VERIFY_POS_RE.test(s) && !isQuestion) {
      if (ev.hasToolError) {
        push('验证', s, {
          confidence: 'unverified',
          initialStatus: 'conflict',
          reason: '正文声称验证通过，但同轮工具记录含报错',
          polarityOverride: 'positive',
          memberSelfClaim: true,
        })
      } else if (ev.hasExecEvidence) {
        push('验证', s, {
          confidence: 'member_report',
          initialStatus: 'pending',
          reason: '工具已返回仅表明调用完成，不代表验证通过；缺少独立结构化验证证据',
          polarityOverride: 'positive',
          memberSelfClaim: true,
        })
      } else {
        push('验证', s, {
          confidence: 'member_report',
          initialStatus: 'pending',
          reason: '成员自述验证通过，缺少独立结构化验证证据',
          polarityOverride: 'positive',
          memberSelfClaim: true,
        })
      }
    } else if (MEMBER_FIX_RE.test(s) && !isQuestion) {
      if (ev.hasToolError) {
        push('修复', s, {
          confidence: 'unverified',
          initialStatus: 'conflict',
          reason: '正文声称已修复，但同轮工具记录含报错',
          polarityOverride: 'positive',
          memberSelfClaim: true,
        })
      } else if (ev.hasWriteEvidence || ev.hasExecEvidence) {
        push('修复', s, {
          confidence: 'structured_record',
          initialStatus: 'pending',
          reason: '仅记录文件变更或工具已返回，不代表修复已验证；缺少独立结构化验证证据或人工确认',
          polarityOverride: 'positive',
          memberSelfClaim: true,
        })
      } else {
        push('修复', s, {
          confidence: 'member_report',
          initialStatus: 'pending',
          reason: '成员自述修复，缺少独立结构化验证证据或人工确认',
          polarityOverride: 'positive',
          memberSelfClaim: true,
        })
      }
    } else if (MEMBER_LESSON_RE.test(s) && !isQuestion) {
      push('经验', s, { confidence: 'member_report', initialStatus: 'active', memberSelfClaim: true })
    } else if (ISSUE_RE.test(s) && !isQuestion) {
      push('问题', s, {
        confidence: ev.hasToolError ? 'structured_record' : 'member_report',
        initialStatus: 'active',
        memberSelfClaim: !ev.hasToolError,
      })
    } else if (MEMBER_PLAN_RE.test(s) && !isQuestion) {
      push('方案', s, { confidence: 'member_report', initialStatus: 'active', memberSelfClaim: true })
    }
  }
  return entries
}

function extractSingleMessage(msg) {
  if (!msg || typeof msg !== 'object' || msg.channel !== 'public') return []
  if (msg.delivery && msg.delivery.state !== 'applied') return []

  const ev = inspectEvidence(msg)
  // Objective runtime/member failure broadcasts.
  if (msg.status === 'error' || msg.failure) {
    const summary = msg.failure?.summary || msg.text || '执行错误'
    return [makeRawEntry({
      seq: msg.seq,
      at: msg.at,
      author: msg.author,
      name: msg.name,
      origin: 'tool',
      kind: '问题',
      text: summary,
      confidence: 'structured_record',
      initialStatus: 'active',
      evidence: ev.items,
      msgSourceSeq: msg.sourceSeq || null,
      replyTo: msg.replyTo || null,
      polarityOverride: 'negative',
    })]
  }

  const textEntries = extractMessageTextEntries(msg, ev)
  if (textEntries.length) return textEntries

  // If no textual knowledge was extracted, keep only tool-error or invocation/change records (never as verified).
  if (msg.author !== 'user' && msg.author !== 'system' && !SYSTEM_NOISE_RE.test(msg.text || '')) {
    if (ev.hasToolError) {
      return [makeRawEntry({
        seq: msg.seq,
        at: msg.at,
        author: msg.author,
        name: msg.name,
        origin: 'tool',
        kind: '问题',
        text: `工具执行报错：${ev.items.find(x => ERROR_TOOL_RE.test(x)) || clip(msg.text, 120)}`,
        confidence: 'structured_record',
        initialStatus: 'active',
        evidence: ev.items,
        msgSourceSeq: msg.sourceSeq || null,
        replyTo: msg.replyTo || null,
        polarityOverride: 'negative',
      })]
    }
    if (ev.hasExecEvidence || ev.hasWriteEvidence) {
      return [makeRawEntry({
        seq: msg.seq,
        at: msg.at,
        author: msg.author,
        name: msg.name,
        origin: 'tool',
        kind: '验证',
        text: `工具调用记录（非验证结论）：${ev.items.slice(0, 2).join('；') || clip(msg.text, 120)}`,
        confidence: 'structured_record',
        initialStatus: 'pending',
        reason: '仅记录工具调用已返回或文件变更，不代表测试成功或修复已验证',
        evidence: ev.items,
        msgSourceSeq: msg.sourceSeq || null,
        replyTo: msg.replyTo || null,
        polarityOverride: 'neutral',
      })]
    }
  }
  return []
}

function getMessageCache(r) {
  const messages = Array.isArray(r.messages) ? r.messages : []
  const len = messages.length
  const first = len ? messages[0] : null
  const prev = roomCaches.get(r)

  let cache = prev
  const canAppend = cache &&
    cache.messagesRef === messages &&
    len >= cache.len &&
    (cache.len === 0 || (messages[0] === cache.first && messages[cache.len - 1] === cache.last))

  if (!canAppend) {
    cache = {
      messagesRef: messages,
      len: 0,
      first,
      last: null,
      entries: [],
      bySeq: new Map(),
      hasSeqGaps: false,
    }
    roomCaches.set(r, cache)
  }

  for (let i = cache.len; i < len; i++) {
    const msg = messages[i]
    if (!msg) continue
    if (msg.seq !== i + 1) cache.hasSeqGaps = true
    if (cache.hasSeqGaps && Number.isSafeInteger(msg.seq)) cache.bySeq.set(msg.seq, msg)
    const extracted = extractSingleMessage(msg)
    for (const e of extracted) cache.entries.push(e)
  }
  // Ensure lookup map covers earlier messages if a gap appeared mid-array.
  if (cache.hasSeqGaps && cache.bySeq.size < len) {
    cache.bySeq.clear()
    for (const msg of messages) if (msg && Number.isSafeInteger(msg.seq)) cache.bySeq.set(msg.seq, msg)
  }
  cache.len = len
  cache.first = first
  cache.last = len ? messages[len - 1] : null
  return cache
}

function collectStructuredEntries(r, isAllowed, bySeq) {
  const entries = []
  const coveredSeqs = new Set()

  // 1. Explicit r.memory (strictly match sharedMemory visibility: both seq and source must be visible).
  for (const mem of r.memory || []) {
    if (!mem || !isAllowed(mem.seq)) continue
    if (!isAllowed(mem.source)) continue
    const msg = getMsgAt(r, mem.seq, bySeq)
    const srcMsg = getMsgAt(r, mem.source, bySeq)
    coveredSeqs.add(mem.seq)
    const kind = KIND_ALIASES[mem.kind] || '决定'
    const byMember = /^群记忆（[^，]+，来源 #\d+，由 .+ 记入）：/.test(msg?.text || '')
    const srcIsHuman = srcMsg?.author === 'user'
    let confidence = 'human_confirmed'
    let initialStatus = mem.retired ? 'retired' : (kind === '待核对' ? 'pending' : 'active')
    let reason = mem.retired ? '群记忆已停用' : ''
    if (byMember) {
      if (srcIsHuman) {
        confidence = 'human_stated'
      } else {
        confidence = 'member_report'
        if (!mem.retired) {
          initialStatus = 'pending'
          reason = '由成员记入且引用非人类来源，待人类确认'
        }
      }
    }
    entries.push(makeRawEntry({
      seq: mem.seq,
      at: mem.at ?? msg?.at ?? 0,
      author: srcMsg?.author || msg?.author || 'system',
      name: srcMsg?.name || msg?.name || '系统',
      origin: 'memory',
      kind,
      text: mem.text || '',
      confidence,
      initialStatus,
      reason,
      reqSourceSeq: mem.source,
      msgSourceSeq: mem.source,
      memoryRetired: Boolean(mem.retired),
    }))
  }

  // 2. Room goals (current + history).
  const allGoals = [...(r.goalHistory || []), ...(r.goal ? [r.goal] : [])]
  for (const g of allGoals) {
    if (!g || !isAllowed(g.seq)) continue
    const msg = getMsgAt(r, g.seq, bySeq)
    coveredSeqs.add(g.seq)
    const reqPart = g.requirements ? `（要求：${clip(g.requirements, 80)}）` : ''
    const isEnded = g.status === 'ended'
    entries.push(makeRawEntry({
      seq: g.seq,
      at: g.at ?? msg?.at ?? 0,
      author: 'user',
      name: '群目标',
      origin: 'goal',
      kind: '目标',
      text: `V${g.revision} ${clip(g.objective, 150)}${reqPart}`,
      confidence: 'human_confirmed',
      initialStatus: isEnded ? 'retired' : 'active',
      reason: isEnded ? '群目标已结束' : '',
      goalRevision: g.revision,
      goalStatus: g.status || 'active',
      slotOverride: 'room:goal',
      topicOverride: '群目标',
      valueOverride: `v${g.revision}`,
      polarityOverride: 'positive',
      overrideCue: true,
    }))
  }

  // 3. Candidate & adopted revisions.
  const visibleRevs = new Map()
  for (const v of r.revisions || []) {
    if (!v || !isAllowed(v.seq)) continue
    visibleRevs.set(v.id, v)
  }
  for (const v of visibleRevs.values()) {
    const msg = getMsgAt(r, v.seq, bySeq)
    coveredSeqs.add(v.seq)
    const isAdopted = Boolean(r.adopted && r.adopted === v.id)
    const baseVisible = v.base && visibleRevs.has(v.base) ? v.base : null
    const body = v.text ? `${v.title}：${clip(v.text, 160)}` : v.title
    entries.push(makeRawEntry({
      seq: v.seq,
      at: msg?.at ?? 0,
      author: v.author || msg?.author || 'member',
      name: msg?.name || v.author || '成员',
      origin: 'revision',
      kind: '方案',
      text: body,
      confidence: isAdopted ? 'human_confirmed' : 'structured_record',
      initialStatus: 'active',
      reason: isAdopted ? '人类已采纳方案' : '',
      revisionId: v.id,
      revisionBase: baseVisible,
      isAdopted,
      topicOverride: normText(v.title).slice(0, 24) || `rev-${v.seq}`,
      evidence: inspectEvidence(msg).items,
    }))
  }

  // 4. Work outcomes.
  for (const out of r.outcomes || []) {
    if (!out || !isAllowed(out.seq)) continue
    const msg = getMsgAt(r, out.seq, bySeq)
    coveredSeqs.add(out.seq)
    const srcSeq = msg?.sourceSeq && isAllowed(msg.sourceSeq) ? msg.sourceSeq : null
    const srcMsg = srcSeq ? getMsgAt(r, srcSeq, bySeq) : null
    const ev = inspectEvidence(srcMsg || msg)
    const isVerifyClaim = /(?:验证|测试|复测|实测|检查|fix|修复)/i.test(`${out.label || ''} ${out.text || ''}`)
    let confidence = 'structured_record'
    let initialStatus = 'active'
    let reason = ''
    if (ev.hasToolError) {
      confidence = 'unverified'
      initialStatus = 'conflict'
      reason = '关联执行记录含报错'
    } else if (isVerifyClaim && /(?:通过|无误|成功|正常|已修复|修好了|\bpass(?:ed)?\b|\bfixed\b)/i.test(out.text || '') &&
        !/(?:未通过|不通过|失败|报错|\bfail(?:ed)?\b)/i.test(out.text || '')) {
      confidence = 'structured_record'
      initialStatus = 'pending'
      reason = ev.hasExecEvidence || ev.hasWriteEvidence
        ? '工具已返回仅表明调用完成，不代表测试成功或验证通过；缺少独立结构化验证证据'
        : '成果声称通过，缺少独立结构化验证证据'
    }
    entries.push(makeRawEntry({
      seq: out.seq,
      at: msg?.at ?? 0,
      author: out.author || msg?.author || 'member',
      name: msg?.name || out.author || '成员',
      origin: 'outcome',
      kind: isVerifyClaim ? '验证' : '方案',
      text: out.label ? `提交「${out.label}」：${clip(out.text, 160)}` : clip(out.text, 180),
      confidence,
      initialStatus,
      reason,
      evidence: ev.items,
      msgSourceSeq: srcSeq,
      workId: out.workId || null,
    }))
  }

  // 5. Peer reviews (require both reviewSeq and resultSeq visible to prevent leakage).
  for (const inv of r.invites || []) {
    if (!inv || !inv.reviewSeq || !isAllowed(inv.reviewSeq)) continue
    if (inv.resultSeq && !isAllowed(inv.resultSeq)) continue
    const msg = getMsgAt(r, inv.reviewSeq, bySeq)
    coveredSeqs.add(inv.reviewSeq)
    const resultMsg = inv.resultSeq ? getMsgAt(r, inv.resultSeq, bySeq) : null
    const srcSeq = resultMsg?.sourceSeq && isAllowed(resultMsg.sourceSeq) ? resultMsg.sourceSeq : null
    const ev = inspectEvidence(srcSeq ? getMsgAt(r, srcSeq, bySeq) : resultMsg || msg)
    const verdict = inv.work || 'pass'
    const verdictLabel = verdict === 'pass' ? '成员认可' : verdict === 'rework' ? '要求返工' : verdict === 'blocked' ? '等待人类决定' : verdict
    let confidence = 'structured_record'
    let initialStatus = 'active'
    let reason = ''
    if (inv.stale) {
      initialStatus = 'conflict'
      reason = '复查涉及的文件在复查后已变更，原结论不代表当前版本'
    } else if (verdict === 'blocked') {
      initialStatus = 'pending'
      reason = '复查阻塞，等待人类决定'
    } else if (verdict === 'pass') {
      reason = '仅成员复查认可，未经独立结构化验证证据或人工确认'
    }
    const textBody = msg?.text ? msg.text.replace(/^复查 #\d+ · [^：:]+[：:]\s*/, '') : ''
    entries.push(makeRawEntry({
      seq: inv.reviewSeq,
      at: msg?.at ?? 0,
      author: msg?.author || inv.from || 'member',
      name: msg?.name || '成员',
      origin: 'review',
      kind: '验证',
      text: `复查${inv.resultSeq ? ` #${inv.resultSeq}` : ''}（${verdictLabel}）：${clip(textBody || verdictLabel, 160)}`,
      confidence,
      initialStatus,
      reason,
      evidence: ev.items,
      workId: inv.id || null,
      resultSeq: inv.resultSeq || null,
      stale: Boolean(inv.stale),
      reviewVerdict: verdict,
      polarityOverride: verdict === 'rework' || verdict === 'blocked' ? 'negative' : 'positive',
    }))
  }

  return { entries, coveredSeqs }
}

function getReviewStatus(r, seq) {
  const table = r?.knowledgeReview
  if (!table || typeof table !== 'object') return null
  if (!Object.prototype.hasOwnProperty.call(table, seq)) return null
  const entry = table[seq]
  const s = entry && typeof entry === 'object' ? entry.status : null
  return VALID_REVIEW_STATUS.has(s) ? s : null
}

function resolveStatuses(entries, r) {
  // Clone lightweight state wrappers so cached raw entries are never mutated.
  const rows = entries.map(e => {
    const review = getReviewStatus(r, e.seq)
    let confidence = e.confidence
    let status = e.initialStatus
    let reason = e.reason
    let memberSelfClaim = e.memberSelfClaim

    if (review === 'retired') {
      status = 'retired'
      reason = reason || '人类已废弃'
    } else if (review === 'pending') {
      status = 'pending'
      reason = reason || '人类标记待核实'
    } else if (review === 'confirmed') {
      if (CONFIDENCE_RANK[confidence] < CONFIDENCE_RANK.human_confirmed) {
        confidence = 'human_confirmed'
      }
      status = 'active'
      memberSelfClaim = false
      if (reason && /成员自述|待人类确认|缺少/.test(reason)) reason = ''
    }

    return {
      ...e,
      review,
      confidence,
      status,
      reason,
      memberSelfClaim,
      supersededBy: null,
      conflictsWith: [],
    }
  })

  // Sort ascending by seq for deterministic forward resolution.
  rows.sort((a, b) => a.seq - b.seq || (a.origin === 'memory' ? -1 : 1))

  const markSuperseded = (older, newer, why) => {
    if (older === newer || older.status === 'retired' || older.status === 'superseded') return
    if (older.review === 'pending' && !newer.overrideCue && CONFIDENCE_RANK[newer.confidence] < CONFIDENCE_RANK.human_confirmed) return
    older.status = 'superseded'
    older.supersededBy = newer.seq
    if (why) older.reason = why
  }

  const markConflict = (a, b, why) => {
    if (a === b || a.status === 'retired' || b.status === 'retired') return
    if (a.status === 'superseded' || b.status === 'superseded') return
    if (!a.conflictsWith.includes(b.seq)) a.conflictsWith.push(b.seq)
    if (!b.conflictsWith.includes(a.seq)) b.conflictsWith.push(a.seq)
    a.status = 'conflict'
    b.status = 'conflict'
    if (why) {
      if (!a.reason || !a.reason.includes(why)) a.reason = why
      if (!b.reason || !b.reason.includes(why)) b.reason = why
    }
  }

  // Pass 1: Structural superseding (goals, revisions with base / adopted, review rework).
  const byRevId = new Map()
  const bySeq = new Map()
  let latestGoal = null
  let adoptedRev = null

  for (const row of rows) {
    if (!bySeq.has(row.seq)) bySeq.set(row.seq, [])
    bySeq.get(row.seq).push(row)
    if (row.revisionId) {
      byRevId.set(row.revisionId, row)
      if (row.isAdopted) adoptedRev = row
    }
    if (row.slot === 'room:goal' && row.status !== 'retired') {
      if (latestGoal) markSuperseded(latestGoal, row, '已被更新的群目标替代')
      latestGoal = row
    }
  }

  for (const row of rows) {
    if (row.revisionBase && byRevId.has(row.revisionBase)) {
      const base = byRevId.get(row.revisionBase)
      if (base.seq < row.seq && !base.isAdopted) {
        markSuperseded(base, row, `已被基于此版本的方案 #${row.seq} 替代`)
      }
    }
    if (row.origin === 'review' && row.reviewVerdict === 'rework' && row.resultSeq && bySeq.has(row.resultSeq)) {
      for (const target of bySeq.get(row.resultSeq)) {
        markConflict(target, row, `复查 #${row.seq} 要求返工`)
      }
    }
  }
  if (adoptedRev) {
    for (const row of byRevId.values()) {
      if (row !== adoptedRev && row.seq < adoptedRev.seq && row.status === 'active') {
        if (row.topic === adoptedRev.topic || row.revisionBase === adoptedRev.revisionId || adoptedRev.revisionBase === row.revisionId) {
          markSuperseded(row, adoptedRev, `同主题方案已被采纳版本 #${adoptedRev.seq} 替代`)
        }
      }
    }
  }

  // Pass 2: Exact duplicates & topic/slot superseding/conflict detection.
  const latestByDupKey = new Map()
  const activeBySlot = new Map()
  const activeByTopic = new Map()
  const isDirective = k => k === '要求' || k === '偏好' || k === '决定' || k === '已否决'

  for (const row of rows) {
    if (row.status === 'retired' || row.status === 'superseded') continue

    // Exact duplicate collapse.
    const dupKey = `${row.kind}|${row.norm}`
    if (row.norm.length >= 4 && latestByDupKey.has(dupKey)) {
      const prev = latestByDupKey.get(dupKey)
      if (prev.seq < row.seq && CONFIDENCE_RANK[row.confidence] >= CONFIDENCE_RANK[prev.confidence]) {
        markSuperseded(prev, row, '被后续相同记录替代')
      }
    }
    if (row.norm.length >= 4) latestByDupKey.set(dupKey, row)

    // Skip further cross-entry resolution for room:goal (already handled structurally).
    if (row.slot === 'room:goal') continue

    const rowRank = CONFIDENCE_RANK[row.confidence]

    // Slot-based resolution (mutually exclusive choices like scheme A vs B, zh vs en, sqlite vs postgres).
    if (row.slot) {
      const bucket = activeBySlot.get(row.slot) || []
      for (const prev of bucket) {
        if (prev.seq === row.seq || prev.status === 'retired' || prev.status === 'superseded') continue
        const prevRank = CONFIDENCE_RANK[prev.confidence]
        const sameValue = prev.value && row.value && prev.value === row.value
        const oppositePolarity = prev.polarity !== 'neutral' && row.polarity !== 'neutral' && prev.polarity !== row.polarity
        const bothDirective = isDirective(prev.kind) && isDirective(row.kind)

        // Decision / Veto / Preference evolution.
        if (bothDirective && prevRank <= rowRank) {
          if (row.kind === '已否决' && prev.kind !== '已否决' && sameValue) {
            markSuperseded(prev, row, '已被后续人类否决替代')
            continue
          }
          if (row.kind === '决定' && prev.kind === '已否决' && sameValue && row.overrideCue) {
            markSuperseded(prev, row, '已被后续重新决定替代')
            continue
          }
          if (row.slot.startsWith('pref:') && !sameValue && rowRank >= CONFIDENCE_RANK.human_stated) {
            if (prev.kind === '偏好' && (row.kind === '偏好' || row.kind === '要求')) {
              markSuperseded(prev, row, row.kind === '要求' ? '已被更严格要求替代' : '已被更新偏好替代')
              continue
            }
            if (prev.kind === '要求' && row.kind === '要求' && !row.overrideCue) {
              markConflict(prev, row, '同主题存在相反要求，待人类核实')
              continue
            }
          }
          if ((row.kind === '决定' && prev.kind === '决定') && !sameValue && (row.slot.startsWith('choice:') || row.overrideCue)) {
            markSuperseded(prev, row, '已被更新决定替代')
            continue
          }
          if (row.overrideCue && (sameValue && oppositePolarity || !sameValue && row.slot.startsWith('pref:'))) {
            markSuperseded(prev, row, '已被显式新指令替代')
            continue
          }
          if (sameValue && oppositePolarity && !row.overrideCue) {
            markConflict(prev, row, '同主题存在相反结论，待人类核实')
            continue
          }
        }

        // Issue closed by a genuinely verified or human-confirmed fix (never by unverified member claim!).
        if (prev.kind === '问题' && row.kind === '修复' && sameValue &&
            (row.confidence === 'verified' || row.confidence === 'human_confirmed')) {
          markSuperseded(prev, row, `已被已核验修复 #${row.seq} 替代`)
          continue
        }

        // Conflicting verification/fix claims on same slot/value.
        // An unverified member fix/pass claim must not turn an open issue into conflict;
        // it stays pending until verified or confirmed. A later failure/issue after a claim DOES conflict.
        if (sameValue && oppositePolarity &&
            ['验证', '修复', '问题'].includes(prev.kind) && ['验证', '修复', '问题'].includes(row.kind)) {
          if (prev.kind === '问题' && row.kind === '修复' &&
              row.confidence !== 'verified' && row.confidence !== 'human_confirmed') {
            continue
          }
          markConflict(prev, row, '同对象存在冲突的验证/故障记录，待核实')
        }
      }
      bucket.push(row)
      activeBySlot.set(row.slot, bucket.slice(-8))
    }

    // Topic-based resolution when no structured slot matched.
    if (!row.slot && row.topic && row.topic.length >= 2) {
      const bucket = activeByTopic.get(row.topic) || []
      for (const prev of bucket) {
        if (prev.seq === row.seq || prev.status === 'retired' || prev.status === 'superseded') continue
        const prevRank = CONFIDENCE_RANK[prev.confidence]
        const oppositePolarity = prev.polarity !== 'neutral' && row.polarity !== 'neutral' && prev.polarity !== row.polarity
        if (!oppositePolarity) continue

        if (isDirective(prev.kind) && isDirective(row.kind) && prevRank <= rowRank) {
          if (row.overrideCue || (row.kind === '已否决' && prev.kind === '决定')) {
            markSuperseded(prev, row, '已被后续显式指令替代')
          } else {
            markConflict(prev, row, '同主题存在相反要求或决定，待人类核实')
          }
        } else if (prev.kind === '问题' && row.kind === '修复' &&
            (row.confidence === 'verified' || row.confidence === 'human_confirmed')) {
          markSuperseded(prev, row, `已被已核验修复 #${row.seq} 替代`)
        } else if (['验证', '修复', '问题'].includes(prev.kind) && ['验证', '修复', '问题'].includes(row.kind)) {
          if (prev.kind === '问题' && row.kind === '修复' &&
              row.confidence !== 'verified' && row.confidence !== 'human_confirmed') {
            continue
          }
          markConflict(prev, row, '同主题存在冲突的验证/故障记录，待核实')
        }
      }
      bucket.push(row)
      activeByTopic.set(row.topic, bucket.slice(-8))
    }
  }

  return rows
}

function toOutputItem(row, isAllowed) {
  const source = {
    seq: row.seq,
    author: row.author,
    name: row.name,
    channel: 'public',
    origin: row.origin,
  }
  if (row.msgSourceSeq && isAllowed(row.msgSourceSeq)) source.sourceSeq = row.msgSourceSeq
  if (row.replyTo && isAllowed(row.replyTo)) source.replyTo = row.replyTo
  if (row.workId) source.workId = row.workId
  if (row.resultSeq && isAllowed(row.resultSeq)) source.resultSeq = row.resultSeq

  const item = {
    seq: row.seq,
    kind: row.kind,
    text: row.text,
    at: row.at,
    status: row.status,
    confidence: row.confidence,
    verified: row.confidence === 'verified',
    source,
  }
  if (row.topic) item.topic = row.topic
  if (row.evidence?.length) item.evidence = row.evidence
  if (row.supersededBy && isAllowed(row.supersededBy)) item.supersededBy = row.supersededBy
  if (row.conflictsWith?.length) {
    const visibleConflicts = row.conflictsWith.filter(isAllowed)
    if (visibleConflicts.length) item.conflictsWith = visibleConflicts
  }
  if (row.review) item.review = row.review
  if (row.reason) item.reason = row.reason
  if (row.goalRevision != null) item.goalRevision = row.goalRevision
  if (row.goalStatus) item.goalStatus = row.goalStatus
  if (row.isAdopted) item.adopted = true
  if (row.revisionBase) item.base = row.revisionBase
  if (row.stale) item.stale = true
  if (row.memberSelfClaim) item.memberSelfClaim = true
  return item
}

function matchesQuery(item, qLower, terms) {
  if (!qLower) return true
  const haystack = `${item.kind} ${item.text} ${item.topic || ''} ${item.source?.name || ''} ${item.reason || ''} ${(item.evidence || []).join(' ')}`.toLowerCase()
  if (haystack.includes(qLower)) return true
  return terms.length > 1 && terms.every(t => haystack.includes(t))
}

export function knowledge(r, can, {
  query = '',
  kind = '',
  limit = 12,
  offset = 0,
  includeOld = false,
} = {}) {
  const safeLimit = number(limit, 1, 100)
  const safeOffset = number(offset, 0, Number.MAX_SAFE_INTEGER)
  const qStr = str(String(query ?? ''), 256, true)
  const qLower = qStr.toLowerCase()
  const terms = qLower ? qLower.split(/\s+/).filter(Boolean) : []
  const kindStr = str(String(kind ?? ''), 32, true)
  const targetKind = kindStr ? (KIND_ALIASES[kindStr] || KIND_ALIASES[kindStr.toLowerCase()] || '__unknown__') : ''

  if (!r || !Array.isArray(r.messages) || typeof can !== 'function' || targetKind === '__unknown__') {
    return { items: [], nextOffset: null }
  }

  const cache = getMessageCache(r)
  const bySeq = cache.hasSeqGaps ? cache.bySeq : null
  const isAllowed = seq => {
    const msg = getMsgAt(r, seq, bySeq)
    return isReadableMessage(r, msg, can)
  }

  // Stage 1 + 2: Gather ONLY visible structured & message-derived candidates.
  const { entries: structured, coveredSeqs } = collectStructuredEntries(r, isAllowed, bySeq)
  const visibleCandidates = [...structured]
  for (const e of cache.entries) {
    if (coveredSeqs.has(e.seq)) continue
    if (!isAllowed(e.seq)) continue
    visibleCandidates.push(e)
  }

  // Stage 3: Resolve active / superseded / conflict / pending / retired strictly inside visible scope.
  const resolved = resolveStatuses(visibleCandidates, r)

  // Stage 4: Filter, sort newest first, paginate.
  const filtered = []
  for (let i = resolved.length - 1; i >= 0; i--) {
    const row = resolved[i]
    if (!includeOld && (row.status === 'superseded' || row.status === 'retired')) continue
    if (targetKind && row.kind !== targetKind) continue
    if (!matchesQuery(row, qLower, terms)) continue
    filtered.push(row)
  }

  const slice = filtered.slice(safeOffset, safeOffset + safeLimit)
  const items = slice.map(row => toOutputItem(row, isAllowed))
  const nextOffset = safeOffset + items.length < filtered.length ? safeOffset + items.length : null
  return { items, nextOffset }
}
