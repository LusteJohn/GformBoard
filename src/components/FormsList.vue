<script setup>
import { computed, ref, watch, onUnmounted } from 'vue'
import { state, openForm, openAddForm, refreshForms } from '../store'
import AppIcon from './AppIcon.vue'
// Derive chips from the actual form types so nothing (e.g. "Other") is hidden.
const types = computed(() => ['All', ...Array.from(new Set(Object.values(state.forms).map(f => f.type))).sort()])
const list = computed(() => Object.entries(state.forms)
  .filter(([, f]) =>
    (state.typeFilter === 'All' || f.type === state.typeFilter) &&
    f.name.toLowerCase().includes(state.search.toLowerCase()))
  .sort((a, b) => (b[1].modifiedAt || 0) - (a[1].modifiedAt || 0)))
const pending = f => f.responses.filter(r => r.status === 'To review').length
const reviewedCount = f => f.responses.filter(r => r.status !== 'To review').length
const reviewedPct = f => {
  const t = f.responses.length
  if (!t) return 0
  return Math.round(reviewedCount(f) / t * 100)
}
const hasAny = computed(() => Object.keys(state.forms).length > 0)
const totalCount = computed(() => Object.keys(state.forms).length)
function clearFilters() { state.search = ''; state.typeFilter = 'All' }

// Debounced search input + clear button.
const q = ref(state.search)
let searchTimer
watch(q, v => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.search = v }, 200) })
onUnmounted(() => clearTimeout(searchTimer))
function clearSearch() { q.value = ''; state.search = ''; state.typeFilter = 'All' }

// Google Classroom–style banner: a tone + a big faint background icon.
const TONES = ['blue', 'green', 'purple', 'orange', 'red', 'teal']
function tone(f) {
  let h = 0
  for (const c of String(f.id || f.name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return TONES[h % TONES.length]
}
function bannerIcon(f) {
  const t = String(f.type || '').toLowerCase()
  if (t.includes('quiz')) return 'check'
  if (t.includes('exam')) return 'star'
  if (t.includes('survey')) return 'chart'
  return 'form'
}
</script>
<template>
  <main class="wrap">
    <div class="head">
      <div>
        <h1>My forms</h1>
        <div class="mu">Forms saved in your Google Drive. Pick one to open its responses.</div>
      </div>
      <div class="actions">
        <button class="btn" :disabled="state.loadingForms" @click="refreshForms"><AppIcon name="refresh" :size="16" /> Refresh</button>
        <button class="btn pri" :disabled="state.loadingForms" @click="openAddForm">
          <AppIcon name="plus" :size="16" /> {{ state.loadingForms ? 'Loading…' : 'Add Google Form' }}
        </button>
      </div>
    </div>
    <div class="bar">
      <div class="search">
        <input id="form-search" v-model="q" placeholder="Search forms ( / )" />
        <button v-if="q" class="clear" @click="clearSearch" aria-label="Clear search">×</button>
      </div>
      <button v-for="t in types" :key="t" class="chip" :class="{ on: state.typeFilter === t }" @click="state.typeFilter = t">{{ t }}</button>
      <span class="count">{{ list.length }} of {{ totalCount }} forms</span>
    </div>
    <div class="grid">
      <button v-for="[id, f] in list" :key="id" class="fc" :class="`tone-${tone(f)}`" @click="openForm(id)">
        <span class="banner">
          <AppIcon :name="bannerIcon(f)" :size="64" class="banner-ico" />
          <span class="tag ty">{{ f.type }}</span>
        </span>
        <span class="fc-body">
          <span class="fc-head"><b>{{ f.name }}</b></span>
          <span class="prog-label">
            <span>Responses reviewed</span>
            <b>{{ reviewedCount(f) }}/{{ f.responses.length }}</b>
          </span>
          <div class="prog" :title="`${reviewedPct(f)}% of responses reviewed`"><i :style="{ width: reviewedPct(f) + '%' }"></i></div>
          <span class="meta">
            <span class="mu">{{ f.responses.length }} responses</span>
            <span v-if="pending(f)" class="tag s0">{{ pending(f) }} to review</span>
            <span v-else class="tag s1">All reviewed</span>
          </span>
          <span v-if="f.modified" class="mu small">{{ f.modified }}</span>
        </span>
      </button>
    </div>
    <div v-if="!list.length" class="empty">
      <template v-if="hasAny">
        <p class="empty-title">No forms match</p>
        <p class="mu small">Try a different search or type.</p>
        <button class="btn" @click="clearFilters">Clear search</button>
      </template>
      <template v-else>
        <p class="empty-title">No forms yet</p>
        <p class="mu small">Add a Google Form from your Drive to get started.</p>
        <button class="btn pri" @click="openAddForm">Add Google Form</button>
      </template>
    </div>
  </main>
</template>
<style scoped src="../assets/css/FormsList.css"></style>
