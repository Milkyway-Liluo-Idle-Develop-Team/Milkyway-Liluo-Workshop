<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue'

import ContentField from '@/components/editor/ContentField.vue'
import form from './schema.json'
import example from './example.json'
import {
  labels,
  defaultValue,
  resolveSchema,
  type ContentDocument,
  type FieldSchema,
  type JsonObject,
} from '@/lib/contentEditor'
import {
  kinds,
  mergePlugins,
  pluginValidator,
  validId,
  maxBytes,
  type Kind,
  type Plugin,
  type Bundle,
} from '@/lib/plugins'

function clearDependencies() {
  dependencies.value = []
  current.value.requires = {}
  templateId.value = ''
}
const integrated = import.meta.env.VITE_GAME_MODE === 'true'
const openFile = ref<HTMLInputElement>(),
  depFile = ref<HTMLInputElement>()
const base = shallowRef<ContentDocument>()
const schema = shallowRef<FieldSchema>({})
const validate = pluginValidator(form as FieldSchema)
const snapshotFile = ref<HTMLInputElement>()
const sourceLabel = ref('')
async function loadSnapshot(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  busy.value = true
  try {
    if (file.size > 4 * 1024 * 1024) throw Error('内容库超过 4 MiB')
    const data = validate.snapshot(JSON.parse(await file.text()))
    mergePlugins(data, all.value)
    base.value = data
    templateId.value = ''
    sourceLabel.value = file.name
    status.value = ''
  } catch (error) {
    status.value = String(error)
  } finally {
    busy.value = false
  }
}
const empty = (): Plugin => ({ id: '', version: '1.0.0', requires: {}, entries: {} })
const current = ref<Plugin>(empty())
const dependencies = ref<Plugin[]>([])
const kind = ref<Kind>('items'),
  selected = ref(''),
  nextId = ref(''),
  templateId = ref('')
const status = ref(''),
  busy = ref(false)
const all = computed(() => [...dependencies.value, current.value])
const raw = computed(() =>
  JSON.stringify({ format: 'liluo-plugin/1', plugins: all.value } satisfies Bundle),
)
const saved = ref(raw.value)
const documentData = computed(() => base.value && mergePlugins(base.value, all.value).document)
const group = computed(() => current.value.entries[kind.value] ?? {})
const entry = computed(() => group.value[selected.value])
const field = computed(() => {
  const s = schema.value.properties?.[kind.value]?.additionalProperties
  return resolveSchema(typeof s === 'object' ? s : {}, schema.value)
})
const count = computed(() =>
  Object.values(current.value.entries).reduce((n, g) => n + Object.keys(g).length, 0),
)
function choose(k: Kind) {
  kind.value = k
  selected.value = Object.keys(group.value)[0] ?? ''
  templateId.value = nextId.value = status.value = ''
}
function create() {
  const id = nextId.value.trim()
  if (!validId(id)) {
    status.value = '无效 ID'
    return
  }
  const original = documentData.value?.[kind.value]?.[templateId.value]
  const value = original
    ? JSON.parse(JSON.stringify(original))
    : (defaultValue(field.value, schema.value) as JsonObject)
  const draft = {
    ...current.value,
    entries: { ...current.value.entries, [kind.value]: { ...group.value, [id]: value } },
  }
  try {
    mergePlugins(base.value!, [...dependencies.value, draft])
    current.value = draft
    selected.value = id
    nextId.value = status.value = ''
  } catch (e) {
    status.value = String(e)
  }
}
function remove() {
  if (!confirm('删除 ' + selected.value + '？')) return
  delete group.value[selected.value]
  choose(kind.value)
}
function discard() {
  return saved.value === raw.value || confirm('放弃未保存的修改？')
}
function reset() {
  if (!discard()) return
  current.value = empty()
  dependencies.value = []
  saved.value = raw.value
  choose('items')
}
const prefix = 'liluo.workshop.v1/'
const versions = ref<string[]>([])
const chosen = ref('')
function refreshVersions() {
  versions.value = Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length))
    .sort()
  chosen.value = versions.value[0] ?? ''
}
function restore(bundle: Bundle) {
  if (!discard()) return
  const main = bundle.plugins.pop()!
  current.value = main
  dependencies.value = bundle.plugins
  saved.value = raw.value
  choose(kinds.find((k) => Object.keys(main.entries[k] ?? {}).length)!)
}
function historyAction(action: 'open' | 'remove') {
  try {
    const key = prefix + chosen.value
    if (action === 'open') restore(validate(base.value!, localStorage.getItem(key) ?? '').bundle)
    else if (confirm('删除本地版本 ' + chosen.value + '？')) {
      localStorage.removeItem(key)
      refreshVersions()
      saved.value = ''
    }
  } catch (e) {
    status.value = String(e)
  }
}
async function read(event: Event, asDependency: boolean) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  busy.value = true
  try {
    if (file.size > maxBytes) throw Error('插件包超过 64 KiB')
    const { bundle } = validate(base.value!, await file.text())
    if (asDependency) {
      const main = bundle.plugins.pop()!
      const deps = [...dependencies.value]
      for (const p of [...bundle.plugins, main]) {
        const existing = deps.find((d) => d.id === p.id)
        if (
          p.id === current.value.id ||
          (existing && JSON.stringify(existing) !== JSON.stringify(p))
        )
          throw Error('插件冲突 · ' + p.id + '@' + p.version)
        if (!existing) deps.push(p)
      }
      if (deps.length > 31) throw Error('前置过多')
      mergePlugins(base.value!, [...deps, current.value])
      dependencies.value = deps
      current.value.requires[main.id] = main.version
      status.value = '已添加 ' + main.id
    } else restore(bundle)
  } catch (e) {
    status.value = String(e)
  } finally {
    busy.value = false
  }
}
let retry: { request_id: string; message: string; plugin: string } | undefined
async function finish(action: 'check' | 'download' | 'submit' | 'save') {
  status.value = ''
  try {
    const plugin = raw.value
    validate(base.value!, plugin)
    const name = current.value.id + '@' + current.value.version
    if (action === 'check') {
      status.value = '格式与引用检查通过'
      return
    }
    if (action === 'save') {
      const existing = localStorage.getItem(prefix + name)
      if (existing && existing !== plugin) throw Error('版本已存在 · ' + name)
      localStorage.setItem(prefix + name, plugin)
      refreshVersions()
      chosen.value = name
      saved.value = plugin
      status.value = '已保存到本机 · ' + name
      return
    }
    if (action === 'download') {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([plugin], { type: 'application/json' }))
      link.download = name + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      saved.value = plugin
      return
    }
    if (!integrated) return
    if (!confirm('向管理员提交 ' + name + ' 及全部前置？')) return
    busy.value = true
    if (retry?.plugin !== plugin)
      retry = {
        request_id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
          b.toString(16).padStart(2, '0'),
        ).join(''),
        message: '插件投稿 · ' + name,
        plugin,
      }
    const res = await fetch('/api/me/feedback', {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(retry),
      signal: AbortSignal.timeout(15000),
    })
    if (res.status === 401) throw Error('请先登录')
    const result = await res.json()
    if (!res.ok) throw Error(result.error || 'HTTP ' + res.status)
    if (result.ticket?.plugin !== plugin) throw Error('服务器未接收插件附件')
    status.value = '已投稿 · FB-' + result.ticket.id
    saved.value = plugin
  } catch (e) {
    status.value = String(e)
  } finally {
    busy.value = false
  }
}
function leave(e: BeforeUnloadEvent) {
  if (raw.value !== saved.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}

onBeforeUnmount(() => window.removeEventListener('beforeunload', leave))
onMounted(async () => {
  window.addEventListener('beforeunload', leave)
  try {
    schema.value = form as FieldSchema
    if (integrated) {
      const response = await fetch('/api/v2/content', {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      })
      if (!response.ok) throw Error('HTTP ' + response.status)
      base.value = validate.snapshot(await response.json())
      sourceLabel.value = '已发布内容'
    } else {
      base.value = validate.snapshot(example)
      sourceLabel.value = '示例内容'
    }
    refreshVersions()
  } catch (e) {
    status.value = String(e)
  }
})
</script>

<template>
  <main class="game-page workshop">
    <header class="game-panel row">
      <h1>插件工坊</h1>
      <span>{{ sourceLabel }}</span>
      <button v-if="!integrated" :disabled="busy" @click="snapshotFile?.click()">载入内容库</button>
      <input hidden type="file" accept=".json" ref="snapshotFile" @change="loadSnapshot" />
      <a v-if="integrated" class="game-button" href="/main">返回游戏</a>
      <button :disabled="busy" @click="reset">新建插件</button>
      <button :disabled="busy || !base" @click="openFile?.click()">打开插件</button>
      <input hidden type="file" accept=".json" ref="openFile" @change="read($event, false)" />
      <button :disabled="busy || !base" @click="finish('check')">检查</button>
      <button :disabled="busy || !base" @click="finish('download')">导出</button>
      <button
        v-if="integrated"
        class="game-primary"
        :disabled="busy || !base"
        @click="finish('submit')"
      >
        投稿
      </button>
    </header>
    <p v-if="status || !base" role="status">{{ status || '载入中…' }}</p>
    <fieldset v-if="documentData" :disabled="busy">
      <section class="game-panel row">
        <label
          >插件 ID <input v-model.trim="current.id" maxlength="64" placeholder="my_plugin"
        /></label>
        <label>版本 <input v-model.trim="current.version" size="10" /></label>
        <span>{{ count }} 个条目</span>
        <button @click="finish('save')">保存本地版本</button>
        <template v-if="versions.length">
          <select v-model="chosen" aria-label="本地版本">
            <option v-for="v in versions" :key="v">{{ v }}</option>
          </select>
          <button @click="historyAction('open')">恢复</button>
          <button @click="historyAction('remove')">删除版本</button>
        </template>
        <button @click="depFile?.click()">＋ 导入前置</button>
        <input hidden type="file" accept=".json" ref="depFile" @change="read($event, true)" />
        <span v-for="p in dependencies" :key="p.id">{{ p.id }}@{{ p.version }}</span>
        <button v-if="dependencies.length" @click="clearDependencies">清空前置</button>
      </section>
      <div class="layout">
        <aside class="game-panel">
          <nav>
            <button v-for="k in kinds" :key="k" :class="{ active: k === kind }" @click="choose(k)">
              {{ labels[k] }} · {{ Object.keys(current.entries[k] ?? {}).length }}
            </button>
          </nav>
          <form @submit.prevent="create">
            <select v-model="templateId" aria-label="模板">
              <option value="">空白模板</option>
              <option v-for="(item, id) in documentData[kind]" :value="id" :key="id">
                {{ item.name }} · {{ id }}
              </option>
            </select>
            <input v-model="nextId" placeholder="条目 ID" required maxlength="64" />
            <button class="game-primary">＋ 新建{{ labels[kind] }}</button>
          </form>
          <button
            v-for="(item, id) in group"
            class="item"
            :key="id"
            :class="{ active: id === selected }"
            @click="selected = String(id)"
          >
            {{ item.name }} · {{ id }}
          </button>
        </aside>
        <section class="game-panel">
          <template v-if="entry">
            <div class="row heading">
              <h2>{{ selected }}</h2>
              <button @click="remove">删除</button>
            </div>
            <ContentField
              :key="kind + '/' + selected"
              :model-value="entry"
              :schema="field"
              :root="schema"
              :document="documentData"
              :label="labels[kind]"
              :path="'/' + kind + '/' + selected"
              @update:model-value="group[selected] = $event as JsonObject"
            />
          </template>
          <h2 v-else>{{ labels[kind] }} · 暂无条目</h2>
        </section>
      </div>
    </fieldset>
  </main>
</template>
<style scoped>
.workshop {
  max-width: 1400px;
  margin: auto;
  padding: 20px;
  overflow-wrap: anywhere;
}
.game-panel {
  padding: 18px;
  min-width: 0;
}
.row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
h1,
h2 {
  font-size: 20px;
  margin: 0 auto 0 0;
}
fieldset {
  padding: 0;
  border: 0;
  min-width: 0;
  margin: 14px 0;
}
.layout {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 14px;
  margin-top: 14px;
  align-items: start;
}
nav {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
form {
  display: grid;
  gap: 8px;
  margin: 18px 0;
}
input,
select {
  min-width: 0;
  max-width: 100%;
}
.item {
  width: 100%;
  margin: 3px 0;
  text-align: left;
}
.active {
  border-color: var(--brand);
  color: var(--brand);
}
.heading {
  margin-bottom: 18px;
}
@media (max-width: 760px) {
  .layout {
    grid-template-columns: 1fr;
  }
  .workshop {
    padding: 8px;
  }
}
</style>
