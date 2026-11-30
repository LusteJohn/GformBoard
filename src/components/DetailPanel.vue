<script setup>
import { computed, onMounted, onUnmounted, ref, nextTick, watch } from 'vue'
import { form, state, toast, statusClass, isEmptyVal, displayVal, isUrl } from '../store'
import { STATUSES } from '../data'
import { getToken } from '../services/authService'
import { listFolderFiles } from '../services/drive'
import AppIcon from './AppIcon.vue'

const r = computed(() => form.value.responses.find(x => x.id === state.openId))

// ---- uploaded files (listed from each question's Drive folder) ----
const resolvedFiles = ref({})
const loadingFiles = ref(false)
const fileError = ref('')
async function loadFiles() {
  resolvedFiles.value = {}
  fileError.value = ''
  const folders = form.value.fileFolders || {}
  const qids = Object.keys(folders)
  if (!qids.length) return
  const token = getToken()
  if (!token) { fileError.value = 'Session expired — sign in with Google again to view files.'; return }
  loadingFiles.value = true
  try {
    const out = {}
    for (const qid of qids) {
      const files = await listFolderFiles(token, folders[qid])
      out[qid] = files
    }
    resolvedFiles.value = out
  } catch (e) {
    console.error('Failed to load files:', e)
    const m = e?.message || 'unknown error'
    if (/401|expired|invalid_token/i.test(m)) {
      fileError.value = 'Session expired — sign in with Google again to view files.'
    } else if (/has not been used in project|is disabled|not enabled/i.test(m)) {
      const pid = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'your-project'
      fileError.value = `Enable the Drive API: console.developers.google.com/apis/api/drive.googleapis.com/overview?project=${pid}`
    } else {
      fileError.value = 'Could not load files: ' + m
    }
  } finally {
    loadingFiles.value = false
  }
}
watch(() => state.openId, () => { if (state.openId) loadFiles() }, { immediate: true })

// ---- score ----
const scoreField = computed(() => form.value.fields.find(f => f[0] === 'score'))
const hasScore = computed(() => Boolean(scoreField.value))
const scoreLabel = computed(() => scoreField.value?.[1] || 'Score')
const scoreMax = computed(() => {
  const m = /\/(\d+)/.exec(scoreField.value?.[1] || '')
  return m ? Number(m[1]) : null
})
function clampScore(e) {
  const raw = e.target.value
  if (raw === '') { r.value.answers.score = ''; return }
  let v = Number(raw)
  if (Number.isNaN(v)) v = 0
  v = Math.max(0, v)
  if (scoreMax.value != null) v = Math.min(v, scoreMax.value)
  r.value.answers.score = v
  e.target.value = v
}

// ---- quiz correctness ----
const hasKey = computed(() => Boolean(form.value.hasAnswerKey))
const totalKeyed = computed(() => form.value.totalKeyed || 0)
const correctCount = computed(() => r.value?.correctCount || 0)
const norm = v => String(v ?? '').trim().toLowerCase()
function isCorrectKey(qid, val) {
  const meta = form.value.answerKey?.[qid]
  if (!meta || isEmptyVal(val)) return null
  return meta.correct.some(c => norm(c) === norm(val))
}
const keyedFields = computed(() => (form.value.answerKey ? Object.keys(form.value.answerKey) : []))
const fileQids = computed(() => new Set(form.value.fileQuestionIds || []))

// ---- in-platform file preview ----
const preview = ref(null) // { name, url, kind }
function kindOf(file) {
  const t = String(file?.mimeType || '').toLowerCase()
  const n = String(file?.name || '').toLowerCase()
  if (t.includes('pdf') || n.endsWith('.pdf')) return 'pdf'
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return 'image'
  return 'office'
}
function previewUrl(file) {
  if (file.webViewLink) return file.webViewLink
  return `https://drive.google.com/file/d/${file.id}/view`
}
function openPreview(file) {
  const url = previewUrl(file)
  const kind = kindOf(file)
  // Google's embedded viewer renders Office/PDF; images load directly.
  const src = kind === 'image' ? url : `https://drive.google.com/file/d/${file.id}/preview`
  preview.value = { name: file.name || 'File', url, kind, src }
}
const closePreview = () => { preview.value = null }

// ---- review controls ----
const close = () => { state.openId = null }
const saving = ref(false)
function save() {
  if (saving.value) return
  saving.value = true
  setTimeout(() => { saving.value = false; state.openId = null; toast('Review saved') }, 250)
}

// ---- focus management ----
const modalEl = ref(null)
let lastFocused = null
onMounted(() => {
  lastFocused = document.activeElement
  nextTick(() => {
    const el = modalEl.value?.querySelector('select, input, textarea') || modalEl.value?.querySelector('button')
    if (el && el.focus) el.focus()
  })
})
onUnmounted(() => {
  if (lastFocused && typeof lastFocused.focus === 'function') {
    try { lastFocused.focus() } catch { /* element gone */ }
  }
})
function onKeydown(e) {
  if (e.key === 'Escape') { e.stopPropagation(); close(); return }
  if (e.key !== 'Tab') return
  const nodes = modalEl.value?.querySelectorAll(
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )
  if (!nodes || !nodes.length) return
  const list = Array.from(nodes).filter(n => n.offsetParent !== null)
  if (!list.length) return
  const first = list[0], last = list[list.length - 1]
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
}
</script>

<template>
  <div class="shade" @click="close"></div>
  <div class="modal" ref="modalEl" role="dialog" aria-modal="true" aria-label="Review response" tabindex="-1" @keydown="onKeydown">
    <form class="modal-form" @submit.prevent="save">
      <header class="modal-head">
        <div class="head-main">
          <span class="eyebrow">Response</span>
          <h2>{{ displayVal(r.answers[form.layout.title]) }}</h2>
          <div class="head-chips">
            <span v-if="hasKey" class="chip" :class="correctCount === totalKeyed && totalKeyed ? 'ok' : 'score'">
              <AppIcon :name="correctCount === totalKeyed && totalKeyed ? 'check' : 'star'" :size="13" />
              {{ correctCount }}/{{ totalKeyed }} correct
            </span>
            <span class="chip" :class="statusClass(r.status)">{{ r.status }}</span>
            <span v-if="hasScore && !isEmptyVal(r.answers.score)" class="chip score"><AppIcon name="star" :size="13" /> {{ r.answers.score }}</span>
          </div>
        </div>
        <button type="button" class="x" aria-label="Close" @click="close"><AppIcon name="close" :size="20" /></button>
      </header>

      <div class="modal-body">
        <section class="answers">
          <div v-for="[k, t] in form.fields" :key="k" class="qa" :class="{ keyed: keyedFields.includes(k) }">
            <div class="qa-label">
              <span>{{ t }}</span>
              <span v-if="keyedFields.includes(k)" class="mark" :class="isCorrectKey(k, r.answers[k]) ? 'ok' : 'bad'">
                <AppIcon :name="isCorrectKey(k, r.answers[k]) ? 'check' : 'close'" :size="13" />
                {{ isCorrectKey(k, r.answers[k]) ? 'Correct' : 'Wrong' }}
              </span>
            </div>
            <a v-if="isUrl(r.answers[k])" class="qa-val link" :href="r.answers[k]" target="_blank" rel="noopener">{{ r.answers[k] }}</a>
            <span v-else class="qa-val" :class="{ empty: isEmptyVal(r.answers[k]) && !fileQids.has(k) }">{{ displayVal(r.answers[k]) }}</span>
            <div v-if="resolvedFiles[k] && resolvedFiles[k].length" class="files">
              <button v-for="file in resolvedFiles[k]" :key="file.id" type="button" class="file" @click="openPreview(file)">
                <AppIcon name="file" :size="14" /> {{ file.name || 'File' }}
              </button>
            </div>
            <div v-else-if="loadingFiles && fileQids.has(k)" class="files"><span class="qa-val empty">Loading files…</span></div>
            <span v-else-if="fileQids.has(k)" class="qa-val empty">No accessible file</span>
          </div>
        </section>

        <p v-if="fileError" class="file-error">{{ fileError }}</p>

        <section class="review">
          <label><AppIcon name="check" :size="14" /> Status</label>
          <div class="status-pills">
            <button v-for="s in STATUSES" :key="s" type="button" class="pill" :class="[statusClass(s), { on: r.status === s }]" @click="r.status = s">{{ s }}</button>
          </div>

          <template v-if="hasScore">
            <label><AppIcon name="star" :size="14" /> {{ scoreLabel }}<span v-if="scoreMax != null" class="hint"> (0–{{ scoreMax }})</span></label>
            <input type="number" min="0" :max="scoreMax ?? undefined" :value="r.answers.score" @change="clampScore" />
          </template>

          <label><AppIcon name="note" :size="14" /> Feedback notes</label>
          <textarea rows="3" v-model="r.notes" placeholder="Write feedback for this student"></textarea>
        </section>
      </div>

      <footer class="modal-foot">
        <button type="button" class="btn" @click="close">Cancel</button>
        <button type="submit" class="btn pri" :disabled="saving">{{ saving ? 'Saving…' : 'Save review' }}</button>
      </footer>
    </form>
  </div>

  <!-- in-platform file preview -->
  <div v-if="preview" class="preview-wrap">
    <div class="shade" @click="closePreview"></div>
    <div class="preview" role="dialog" aria-modal="true" :aria-label="preview.name">
      <header class="preview-head">
        <b>{{ preview.name }}</b>
        <span class="sp"></span>
        <a class="btn" :href="preview.url" target="_blank" rel="noopener">Open in Drive</a>
        <button class="x" aria-label="Close preview" @click="closePreview"><AppIcon name="close" :size="20" /></button>
      </header>
      <div class="preview-body">
        <img v-if="preview.kind === 'image'" :src="preview.src" :alt="preview.name" class="preview-img" />
        <iframe v-else :src="preview.src" class="preview-frame" referrerpolicy="no-referrer"></iframe>
      </div>
    </div>
  </div>
</template>

<style scoped src="../assets/css/DetailPanel.css"></style>