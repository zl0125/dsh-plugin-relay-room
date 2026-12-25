import test from 'node:test'
import assert from 'node:assert/strict'
import { createNative, formatImageReadResult, renderRelayOutput, relayOutputSchema } from '../native.js'
import { lookupActions } from '../lookup.js'

const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII='
const PNG_2 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function makeLimits(overrides = {}) {
  return {
    maxImagesPerMessage: 4,
    maxImageBytes: 5 * 1024 * 1024,
    maxMessageImageBytes: 10 * 1024 * 1024,
    maxImageDimension: 4096,
    maxImagePixels: 16_000_000,
    mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    ...overrides,
  }
}

function makeVisionCtx({
  modalities = ['text', 'image'],
  omitModalities = false,
  limits = makeLimits(),
  saveImagesImpl,
  saveImageImpl,
  validateImageImpl,
  llmError,
  omitLlm = false,
  omitAttachments = false,
} = {}) {
  const savedBatches = []
  const savedSingle = []
  const services = new Map()
  if (!omitAttachments) {
    const attachments = { imageLimits: limits }
    if (saveImagesImpl !== null) {
      attachments.saveImages = saveImagesImpl || (async inputs => {
        savedBatches.push(inputs)
        return inputs.map((item, i) => ({
          attachmentId: `att-${i + 1}`,
          mediaType: item.mediaType,
          bytes: item.data.byteLength,
          width: i === 0 ? 100 : 200,
          height: i === 0 ? 50 : 100,
          ...(item.name ? { name: item.name } : {}),
          ...(i === 1 ? { originalDimensions: { width: 400, height: 200 } } : {}),
        }))
      })
    }
    if (validateImageImpl) attachments.validateImage = validateImageImpl
    if (saveImageImpl) {
      attachments.saveImage = async item => {
        savedSingle.push(item)
        return saveImageImpl(item)
      }
    }
    services.set('attachments', attachments)
  }
  if (!omitLlm) {
    services.set('llm', {
      async resolveModelInfo(_provider, _model, signal) {
        signal?.throwIfAborted?.()
        if (llmError) throw llmError
        return omitModalities ? {} : { inputModalities: modalities }
      },
    })
  }
  return {
    ctx: { get: key => services.get(key) },
    savedBatches,
    savedSingle,
  }
}

function makeExec(provider = 'test', model = 'vision-1', signal = new AbortController().signal) {
  return {
    agent: {
      session: { requestHeader: () => ({ config: { provider, model } }) },
      options: { provider, model },
    },
    signal,
  }
}

function assertNoBase64(value) {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value)
  assert.ok(!serialized.includes(PNG_1X1), 'must not contain PNG_1X1 base64')
  assert.ok(!serialized.includes(PNG_2), 'must not contain PNG_2 base64')
  assert.ok(!/"base64"\s*:/.test(serialized), 'must not contain base64 property')
}

test('image_read converts multiple images into DSH multimodal ContentBlocks without base64', async () => {
  const { ctx, savedBatches } = makeVisionCtx()
  const result = await formatImageReadResult(ctx, {
    images: [
      { id: 'f1', seq: 12, name: 'before.png', mediaType: 'image/png', base64: PNG_1X1 },
      { id: 'f2', seq: 19, name: 'after.png', mediaType: 'image/png', base64: PNG_2 },
    ],
  }, makeExec())

  assert.equal(savedBatches.length, 1)
  assert.equal(savedBatches[0].length, 2)
  assert.ok(savedBatches[0][0].data instanceof Uint8Array)
  assert.equal(result.kind, 'images')
  assert.equal(result.images.length, 2)
  assertNoBase64(result)

  const blocks = renderRelayOutput({}, result)
  assertNoBase64(blocks)
  assert.equal(blocks.length, 5)
  assert.equal(blocks[0].type, 'text')
  assert.match(blocks[1].text, /id=f1.*seq=#12.*before\.png/)
  assert.deepEqual(blocks[2], {
    type: 'image',
    attachment: { attachmentId: 'att-1', mediaType: 'image/png', bytes: savedBatches[0][0].data.byteLength, width: 100, height: 50, name: 'before.png' },
  })
  assert.match(blocks[3].text, /id=f2.*seq=#19.*after\.png.*坐标×2\.00/)
  assert.equal(blocks[4].type, 'image')
  assert.deepEqual(blocks[4].attachment.originalDimensions, { width: 400, height: 200 })
})

test('image_read refuses non-vision model, missing llm, and missing attachments without saving or leaking base64', async () => {
  const input = { images: [{ id: 'f1', seq: 3, name: 'a.png', mediaType: 'image/png', base64: PNG_1X1 }] }

  const noVision = makeVisionCtx({ modalities: ['text'] })
  const r1 = await formatImageReadResult(noVision.ctx, input, makeExec('p', 'text-only'))
  assert.equal(typeof r1, 'string')
  assert.equal(noVision.savedBatches.length, 0)
  assertNoBase64(r1)
  assert.equal(JSON.parse(r1).reason, 'model_no_vision')
  assert.match(JSON.parse(r1).message, /text-only/)

  const unknownModality = makeVisionCtx({ omitModalities: true })
  const r2 = await formatImageReadResult(unknownModality.ctx, input, makeExec())
  assert.equal(unknownModality.savedBatches.length, 0)
  assert.equal(JSON.parse(r2).reason, 'model_no_vision')
  assertNoBase64(r2)

  const noLlm = makeVisionCtx({ omitLlm: true })
  const r3 = await formatImageReadResult(noLlm.ctx, input, makeExec())
  assert.equal(noLlm.savedBatches.length, 0)
  assert.equal(JSON.parse(r3).reason, 'vision_unavailable')
  assertNoBase64(r3)

  const llmFailed = makeVisionCtx({ llmError: new Error('lookup failed') })
  const r4 = await formatImageReadResult(llmFailed.ctx, input, makeExec())
  assert.equal(llmFailed.savedBatches.length, 0)
  assert.equal(JSON.parse(r4).reason, 'vision_check_failed')
  assertNoBase64(r4)

  const noAtt = makeVisionCtx({ omitAttachments: true })
  const r5 = await formatImageReadResult(noAtt.ctx, input, makeExec())
  assert.equal(JSON.parse(r5).reason, 'attachments_unavailable')
  assertNoBase64(r5)
})

test('image_read enforces limits, canonical base64, media types, and AttachmentError handling', async () => {
  const { ctx: limitCtx, savedBatches: lb } = makeVisionCtx({ limits: makeLimits({ maxImagesPerMessage: 1 }) })
  const tooMany = await formatImageReadResult(limitCtx, {
    images: [
      { id: 'f1', seq: 1, name: 'a.png', mediaType: 'image/png', base64: PNG_1X1 },
      { id: 'f2', seq: 2, name: 'b.png', mediaType: 'image/png', base64: PNG_2 },
    ],
  }, makeExec())
  assert.equal(lb.length, 0)
  assert.equal(JSON.parse(tooMany).reason, 'limit_exceeded')
  assertNoBase64(tooMany)

  const badB64 = await formatImageReadResult(makeVisionCtx().ctx, {
    images: [{ id: 'f1', seq: 1, name: 'bad.png', mediaType: 'image/png', base64: '!!!invalid!!!' }],
  }, makeExec())
  assert.equal(JSON.parse(badB64).reason, 'invalid_image')
  assert.ok(!badB64.includes('!!!invalid!!!'))

  const badMime = await formatImageReadResult(makeVisionCtx().ctx, {
    images: [{ id: 'f1', seq: 1, name: 'vec.svg', mediaType: 'image/svg+xml', base64: PNG_1X1 }],
  }, makeExec())
  assert.equal(JSON.parse(badMime).reason, 'unsupported_format')
  assertNoBase64(badMime)

  const dimErr = Object.assign(new Error('too big'), { code: 'IMAGE_DIMENSION_TOO_LARGE' })
  const errCtx = makeVisionCtx({ saveImagesImpl: async () => { throw dimErr } })
  const rErr = await formatImageReadResult(errCtx.ctx, {
    images: [{ id: 'f1', seq: 1, name: 'huge.png', mediaType: 'image/png', base64: PNG_1X1 }],
  }, makeExec())
  assert.equal(JSON.parse(rErr).reason, 'attachment_error')
  assert.match(JSON.parse(rErr).message, /4096/)
  assertNoBase64(rErr)
})

test('image_read falls back to validateImage + saveImage, sanitizes non-images payloads, and respects abort', async () => {
  const order = []
  const fallback = makeVisionCtx({
    saveImagesImpl: null,
    validateImageImpl: async item => order.push(`validate:${item.name}`),
    saveImageImpl: async item => {
      order.push(`save:${item.name}`)
      return { attachmentId: `single-${item.name}`, mediaType: item.mediaType, bytes: item.data.byteLength, width: 10, height: 10 }
    },
  })
  const ok = await formatImageReadResult(fallback.ctx, {
    images: [
      { id: '1', seq: 1, name: 'first.png', mediaType: 'image/png', base64: PNG_1X1 },
      { id: '2', seq: 2, name: 'second.png', mediaType: 'image/png', base64: PNG_2 },
    ],
  }, makeExec())
  assert.deepEqual(order, ['validate:first.png', 'validate:second.png', 'save:first.png', 'save:second.png'])
  assert.equal(ok.kind, 'images')
  assertNoBase64(ok)

  const sanitized = await formatImageReadResult(fallback.ctx, { note: 'ok', leaked: { base64: PNG_1X1 } }, makeExec())
  assert.equal(typeof sanitized, 'string')
  assertNoBase64(sanitized)

  const empty = await formatImageReadResult(fallback.ctx, { images: [] }, makeExec())
  assert.equal(JSON.parse(empty).images.length, 0)

  const ac = new AbortController()
  ac.abort(new Error('cancelled'))
  await assert.rejects(
    formatImageReadResult(fallback.ctx, { images: [{ id: '1', seq: 1, name: 'a.png', mediaType: 'image/png', base64: PNG_1X1 }] }, makeExec('test', 'vision-1', ac.signal)),
  )
})

test('relayOutputSchema conforms to DSH enforced JSON Schema subset', () => {
  assert.ok(Array.isArray(relayOutputSchema.oneOf))
  assert.equal(relayOutputSchema.oneOf.length, 2)
  assert.deepEqual(relayOutputSchema.oneOf[0], { type: 'string' })
  const obj = relayOutputSchema.oneOf[1]
  assert.equal(obj.type, 'object')
  assert.equal(obj.additionalProperties, false)
  assert.deepEqual(obj.required, ['kind', 'images'])
  assert.deepEqual(obj.properties.kind, { type: 'string', const: 'images' })
})

test('avatar DM relay_room_private executes image_read safely and launcher settingsSpec includes auto flags', async () => {
  const hadImageRead = Object.hasOwn(lookupActions, 'image_read')
  const prevImageRead = lookupActions.image_read
  lookupActions.image_read = '{ids:[群文件id,...]} 读取历史图片'
  try {
    const { createNative: createNativeWithVision, relayOutputSchema: visionSchema } = await import('../native.js?vision=1')
    const handlers = new Map()
    const tools = []
    const { ctx: visionCtx } = makeVisionCtx()
    const roomId = '11111111-1111-4111-8111-111111111111'
    const memberId = '22222222-2222-4222-8222-222222222222'
    const anchor = `relay-room-nav-${roomId}`
    const dmId = `relay-dm-${roomId}-${memberId}-1-main`
    const ordinaryId = 'ordinary-session-1'
    const dmAgent = {
      id: dmId,
      session: { id: dmId, header: { id: dmId, cwd: 'D:\\ws' }, requestHeader: () => ({ config: { provider: 'test', model: 'vision-1' } }) },
      options: { provider: 'test', model: 'vision-1' },
      inbox: { nextTurn: [], nextStep: [] },
      ctx: {
        effect: fn => fn() || (() => {}),
        tools: { register: t => { tools.push(t); return () => {} }, guard: () => () => {}, getAll: () => tools },
        on: () => () => {},
      },
    }
    const ordinaryTools = []
    const ordinaryAgent = {
      id: ordinaryId,
      session: { id: ordinaryId, header: { id: ordinaryId, cwd: 'D:\\ws' } },
      inbox: { nextTurn: [], nextStep: [] },
      ctx: {
        effect: fn => fn() || (() => {}),
        tools: { register: t => { ordinaryTools.push(t); return () => {} }, guard: () => () => {}, getAll: () => ordinaryTools },
        on: () => () => {},
      },
    }
    const ctx = {
      get: key => visionCtx.get(key),
      effect: fn => fn() || (() => {}),
      on: (name, fn) => { handlers.set(name, fn); return () => {} },
      agents: { list: () => [dmAgent, ordinaryAgent], get: id => id === dmId ? dmAgent : id === ordinaryId ? ordinaryAgent : undefined },
      agentPresets: { composedPreset: () => 'standard', presetForSession: () => 'standard' },
      workspaceRegistry: { list: () => [], get: () => undefined, archivedSessionIds: [] },
      workingDirectory: { get: () => 'D:\\ws', host: () => false },
    }
    const api = createNativeWithVision(ctx)
    api.bindHost({
      privateTool: ({ action }) => action === 'image_read'
        ? { images: [{ id: 'f9', seq: 7, name: 'snap.png', mediaType: 'image/png', base64: PNG_1X1 }] }
        : { ok: true },
      launch: async () => ({}),
    })
    handlers.get('agent/created')({ agent: dmAgent, source: 'resume' })
    handlers.get('agent/created')({ agent: ordinaryAgent, source: 'resume' })
    const dmTool = tools.find(t => t.name === 'relay_room_private')
    assert.ok(dmTool)
    assert.ok(dmTool.parameters.properties.action.enum.includes('image_read'))
    assert.equal(dmTool.output.schema, visionSchema)

    const value = await dmTool.execute(
      { action: 'image_read', args: { ids: ['f9'] } },
      { agent: dmAgent, name: 'relay_room_private', definition: dmTool, callId: 'c1', signal: new AbortController().signal },
    )
    assert.equal(value.kind, 'images')
    assertNoBase64(value)
    const rendered = dmTool.output.render({}, value)
    assertNoBase64(rendered)
    assert.ok(rendered.some(b => b.type === 'image' && b.attachment.attachmentId === 'att-1'))

    const createTool = ordinaryTools.find(t => t.name === 'relay_room_create')
    assert.ok(createTool)
    const settingsProps = createTool.parameters.properties.settings.properties
    assert.deepEqual(settingsProps.autoRecall, { type: 'boolean' })
    assert.deepEqual(settingsProps.autoKnowledge, { type: 'boolean' })
    assert.deepEqual(settingsProps.autoBriefing, { type: 'boolean' })
    assert.ok(anchor.startsWith('relay-room-nav-'))
    await api.dispose()
  } finally {
    if (hadImageRead) lookupActions.image_read = prevImageRead
    else delete lookupActions.image_read
  }
})

test('group chat relay tool admits image_read via ctx.attachments and renders multimodal blocks', async () => {
  const hadImageRead = Object.hasOwn(lookupActions, 'image_read')
  const prevImageRead = lookupActions.image_read
  lookupActions.image_read = '{ids:[群文件id,...]} 读取历史图片'
  try {
    const { createNative: createNativeWithVision, relayOutputSchema: visionSchema } = await import('../native.js?vision=2')
    const roomId = '33333333-3333-4333-8333-333333333333'
    const memberId = '44444444-4444-4444-8444-444444444444'
    const anchor = `relay-room-nav-${roomId}`
    const sessionId = `relay-dm-${roomId}-${memberId}-1-main`
    const cwd = 'D:\\ws'
    const registered = []
    const listeners = new Map()
    const { ctx: visionCtx } = makeVisionCtx()
    let sentMsg, relayResult, renderedResult
    const agent = {
      id: sessionId,
      status: 'idle',
      inbox: { nextTurn: [], nextStep: [] },
      session: {
        id: sessionId,
        header: { id: sessionId, cwd },
        readEvents: async () => [],
        requestHeader: () => ({ config: { provider: 'test', model: 'vision-1' } }),
      },
      options: { provider: 'test', model: 'vision-1' },
      model: { current: () => ({ provider: 'test', model: 'vision-1' }), select: () => {} },
      ctx: {
        effect: fn => fn() || (() => {}),
        on: (name, fn) => { listeners.set(name, fn); return () => listeners.delete(name) },
        tools: {
          register: t => { registered.push(t); return () => { const i = registered.indexOf(t); if (i >= 0) registered.splice(i, 1) } },
          guard: () => () => {},
          restrict: () => () => {},
          getAll: () => registered,
        },
      },
      followup(msg) {
        sentMsg = msg
        queueMicrotask(async () => {
          const emit = (type, data, seq = 0) => listeners.get('session/event')?.(agent.session, { type, data, seq })
          emit('user/message', msg, 1)
          await listeners.get('agent/pre-step')?.({
            messages: [msg], turn: 1, modelSelection: { provider: 'test', model: 'vision-1' },
          }, async () => ({ kind: 'enter', messages: [msg] }))
          const tool = registered.find(t => t.name === 'relay')
          assert.ok(tool)
          assert.ok(tool.parameters.properties.action.enum.includes('image_read'))
          assert.equal(tool.output.schema, visionSchema)
          emit('tool/call', { turn: 1, name: 'relay', callId: 'tc-1' }, 2)
          relayResult = await tool.execute(
            { action: 'image_read', args: { ids: ['img-1', 'img-2'] } },
            { agent, name: 'relay', definition: tool, callId: 'tc-1', signal: new AbortController().signal },
          )
          renderedResult = tool.output.render({}, relayResult)
          emit('tool/result', { turn: 1, message: { toolCallId: 'tc-1' } }, 3)
          emit('assistant/message', {
            turn: 1,
            message: { source: { provider: 'test', model: 'vision-1' }, content: [{ type: 'text', text: '对比完成' }] },
          }, 4)
          emit('turn/end', { turn: 1, reason: { kind: 'completed' } }, 5)
          agent._resolveIdle?.()
        })
      },
      whenIdle() {
        return new Promise(resolve => { agent._resolveIdle = resolve })
      },
      cancel() {},
    }
    const ws = { id: 'ws-1', path: cwd, sessionIds: [anchor, sessionId] }
    const ctx = {
      get: key => visionCtx.get(key),
      effect: fn => fn() || (() => {}),
      on: () => () => {},
      attachments: {
        admitPromptContent: async content => content,
        ...visionCtx.get('attachments'),
      },
      modelController: { catalog: async () => ({ default: { provider: 'test', model: 'vision-1' }, groups: [{ id: 'test', models: [{ id: 'vision-1', reasoning: { efforts: [] } }] }] }) },
      workspaceRegistry: { get: id => id === 'ws-1' ? ws : undefined, list: () => [ws], archivedSessionIds: [] },
      sessionPersistence: { stat: async id => id === sessionId ? { header: agent.session.header } : undefined },
      workingDirectory: { get: () => cwd, host: () => false },
      agentPresets: { presetForSession: () => 'standard', composedPreset: () => 'standard', mount: async () => {} },
      agents: { get: id => id === sessionId ? agent : undefined, list: () => [agent] },
    }
    const api = createNativeWithVision(ctx)
    const out = await api.run({
      sessionId, workspaceId: 'ws-1', cwd, requestId: 'req-1', parentSession: anchor,
      ownerId: `${roomId}:${memberId}`, provider: 'test', model: 'vision-1',
      prompt: '对比两张图', channel: 'public', mode: 'inspect',
      onTool: async action => {
        assert.equal(action, 'image_read')
        return {
          images: [
            { id: 'img-1', seq: 10, name: 'v1.png', mediaType: 'image/png', base64: PNG_1X1 },
            { id: 'img-2', seq: 15, name: 'v2.png', mediaType: 'image/png', base64: PNG_2 },
          ],
        }
      },
    })
    assert.equal(out.text, '对比完成')
    assert.ok(sentMsg)
    assert.equal(relayResult.kind, 'images')
    assertNoBase64(relayResult)
    assertNoBase64(renderedResult)
    assert.equal(renderedResult.filter(b => b.type === 'image').length, 2)
    await api.dispose()
  } finally {
    if (hadImageRead) lookupActions.image_read = prevImageRead
    else delete lookupActions.image_read
  }
})
