import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pluginValidator, parseBundle } from '../src/lib/plugins.ts'
const read = (name) => JSON.parse(readFileSync(new URL('../src/' + name, import.meta.url)))
const base = read('example.json')
const validate = pluginValidator(read('schema.json'))
const pack = (...plugins) => JSON.stringify({ format: 'liluo-plugin/1', plugins })
const scene = (id, requires = {}) => ({
  id,
  version: '1.0.0',
  requires,
  entries: { scenes: { [id]: { name: id, unlock_requirements: [] } } },
})
const a = scene('grove')
const b = scene('hill', { grove: '1.0.0' })
test('plugin merge is additive and leaves source untouched', () => {
  const before = JSON.stringify(base)
  const result = validate(base, pack(a, b))
  assert.equal(result.document.scenes.hill.name, 'hill')
  assert.equal(JSON.stringify(base), before)
  assert.throws(() => validate(base, pack(a, scene('village', { grove: '1.0.0' }))), /冲突/)
  assert.throws(() => validate(base, pack(a, { ...b, entries: a.entries })), /冲突/)
  assert.equal(JSON.stringify(base), before)
})
test('dependency graph checks version, identity, missing and cyclic edges', () => {
  assert.throws(() => parseBundle(pack(b)), /缺失/)
  assert.throws(() => parseBundle(pack({ ...a, version: '1.1.0' }, b)), /需要/)
  assert.throws(() => parseBundle(pack(a, a)), /冲突/)
  assert.throws(() => parseBundle(pack({ ...a, requires: { hill: '1.0.0' } }, b)), /循环/)
  assert.throws(() => parseBundle(pack({ ...a, version: '1.0' })), /版本/)
})
test('rejects invalid fields, ambiguous JSON and disallowed collections', () => {
  assert.throws(() => validate(base, pack(a).replace('"name":"grove"', '"name":false')), /name/)
  assert.throws(() => parseBundle(pack(a).replace('scenes', 'announcements')), /分类/)
  assert.throws(() => parseBundle(pack(a).replace('"name"', '"name":1,"name"')), /重复/)
  assert.throws(() => parseBundle(pack(a).replace('name', '__proto__')), /非法/)
  assert.throws(() => parseBundle(pack(a) + ' '.repeat(65536)), /64 KiB/)
  assert.throws(() => parseBundle(JSON.stringify(base)))
  assert.equal(
    parseBundle(pack({ ...a, entries: { scenes: { grove: { name: '"x":' } } } })).plugins.length,
    1,
  )
})

test('only declared dependencies can supply map references', () => {
  const task = {
    id: 'journey',
    version: '1.0.0',
    requires: { hill: '1.0.0' },
    entries: {
      events: { quest: { ...Object.values(base.events).find((e) => e.map), map: 'grove' } },
    },
  }
  assert.throws(() => parseBundle(pack(a, scene('unused'), b)), /未声明/)
  assert.throws(() => validate(base, pack(a, b, task)), /缺少前置/)
  task.requires.grove = '1.0.0'
  assert.equal(validate(base, pack(a, b, task)).document.events.quest.map, 'grove')
  task.entries.events.quest.map = 'nonexistent'
  assert.throws(() => validate(base, pack(a, b, task)), /未找到/)
})

test('snapshots use only bundled schema and exclude announcements', () => {
  const data = validate.snapshot({ document: { ...base, announcements: { notice: {} } } })
  assert.deepEqual(data, base)
  assert.throws(() => validate.snapshot({ ...base, schema_version: 99 }))
  assert.throws(() => validate.snapshot({ ...base, items: { constructor: {} } }))
  assert.throws(() => validate.snapshot({ $schema: {}, ...base }))
  assert.throws(() => validate.snapshot(JSON.parse('{"__proto__": {}}')))
})
