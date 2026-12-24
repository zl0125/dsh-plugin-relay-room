import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createStore } from '../store.js'

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-migrate-'))
  const ws = { id: 'w', path: path.join(dir, 'workspace') }
  fs.mkdirSync(ws.path)
  const store = createStore({ workspaceRegistry: { get: () => ws, list: () => [ws] } }, path.join(dir, 'private'))
  t.after(() => { store.dispose(); fs.rmSync(dir, { recursive: true, force: true }) })
  store.enable('w', true)
  const room = {
    workspaceId: 'w', id: 'r', name: 'legacy', settings: { auto: 'confirm', defaultPolicy: 'chat', rounds: 2, budget: 3, routerModel: 'old', defaultMode: 'once' },
    members: [{ id: 'a', sessionId: 'original', grants: [[1, 1]] }, { id: 'b', removed: true }],
    messages: [{ seq: 1, channel: 'public', text: 'public history' }, { seq: 2, channel: 'private', text: 'private history' },
      ...['queued', 'recognizing', 'approval'].map((state, i) => ({ seq: i + 3, channel: 'public', text: 'pending', delivery: { state, plan: { ids: ['a'] }, opId: state } }))],
    run: { status: 'running', queue: ['a'] }, topic: {}, lastPublic: {},
    waits: [{ status: 'waiting' }], invites: [{ status: 'pending' }, { status: 'accepted', work: 'submitted', resultSeq: 1 }],
    outcomes: [{ seq: 1 }], goal: { status: 'active', strategy: 'auto', rounds: 4, turns: 10, minutes: 30, usage: { rounds: 1, turns: 3 } },
  }
  store.save('w', room)
  const root = path.join(ws.path, '.relay-room', 'rooms')
  const folder = path.join(root, fs.readdirSync(root)[0]), token = fs.readdirSync(folder)[0]
  return { store, room, file: path.join(folder, token), backup: path.join(folder, 'backups', token) }
}

test('upgrade retains ciphertext, history and limits, but no legacy dispatch or implicit retry', t => {
  const { store, room, file, backup } = fixture(t)
  const original = fs.readFileSync(file)
  assert.equal(store.list()[0].rooms[0].rev, 1)
  assert.equal(fs.existsSync(backup), false)
  const r = store.load('w', 'r')
  assert.equal(r.schemaVersion, 2)
  assert.equal(r.rev, 2)
  assert.deepEqual(fs.readFileSync(backup), original)
  assert.equal(r.migration.needsReview, true)
  assert.equal(r.settings.auto, 'confirm')
  assert.equal(r.settings.defaultPolicy, 'chat')
  assert.equal(r.settings.autoLimit, 50)
  for (const key of ['rounds', 'budget', 'routerModel', 'defaultMode']) assert.ok(!(key in r.settings))
  for (const key of ['run', 'topic', 'lastPublic']) assert.ok(!(key in r))
  assert.deepEqual([r.inboxes, r.watches, r.claims], [{}, [], []])
  assert.deepEqual(r.messages.slice(0, 2), room.messages.slice(0, 2))
  assert.ok(r.messages.slice(2).every(x => x.delivery.state === 'failed' && !x.delivery.plan))
  assert.equal(r.members[0].sessionId, 'original')
  assert.deepEqual(r.members[0].grants, [[1, 1]])
  assert.ok(r.members[1].removed && r.members[0].canWatch && r.members[0].participate)
  assert.equal(r.waits[0].status, 'cancelled')
  assert.equal(r.invites[0].status, 'cancelled')
  assert.equal(r.invites[1].work, 'cancelled')
  assert.equal(r.invites[1].resultSeq, 1)
  assert.deepEqual(r.outcomes, room.outcomes)
  assert.deepEqual(r.goal, { status: 'paused', strategy: 'auto', turns: 10, minutes: 30, usage: { turns: 3 } })
  assert.deepEqual(store.load('w', 'r'), r)
  assert.throws(() => store.save('w', room), /冲突/)
  store.save('w', r)
  assert.deepEqual(fs.readFileSync(backup), original)
})

test('conflicting backup and invalid conversion both leave the old head and ciphertext unchanged', t => {
  const { store, room, file, backup } = fixture(t)
  const bytes = fs.readFileSync(file)
  fs.mkdirSync(path.dirname(backup))
  fs.writeFileSync(backup, 'bad')
  assert.throws(() => store.load('w', 'r'), /备份/)
  assert.equal(store.list()[0].rooms[0].rev, 1)
  assert.deepEqual(fs.readFileSync(file), bytes)
  assert.equal(fs.readFileSync(backup, 'utf8'), 'bad')
  room.members = null
  store.save('w', room)
  assert.throws(() => store.load('w', 'r'), /结构无效/)
  assert.equal(store.list()[0].rooms[0].rev, 2)
  assert.throws(() => store.load('w', 'r'), /结构无效/)
})

test('templates default and persist member switches and validate access', t => {
  const { store } = fixture(t)
  const template = store.templates()[0], m = template.members[0]
  assert.ok(m.participate && m.canWatch && m.autoReply && m.allowDelegation)
  assert.equal(m.toolPolicy, 'project')
  Object.assign(m, { toolPolicy: 'inspect', participate: false, canWatch: false, autoReply: false, allowDelegation: false })
  store.templates({ mode: 'save', template })
  assert.deepEqual(store.templates()[0].members[0], m)
  m.toolPolicy = 'invalid'
  assert.throws(() => store.templates({ mode: 'save', template }), /工具范围/)
})
