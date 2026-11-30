<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { state, filteredResponses, runToastAction, refreshForms, setTheme, pauseToast, resumeToast, resetDemoData } from './store'
import { signOutUser, onAuthChange } from './services/authService'
import Login from './components/Login.vue'
import FormsList from './components/FormsList.vue'
import FormView from './components/FormView.vue'
import CustomizePanel from './components/CustomizePanel.vue'
import DetailPanel from './components/DetailPanel.vue'
import ActivityPanel from './components/ActivityPanel.vue'
import AddFormPanel from './components/AddFormPanel.vue'
import AppIcon from './components/AppIcon.vue'
import CoachMarks from './components/CoachMarks.vue'

const initials = computed(() => {
  const n = state.user?.name || state.user?.email || '?'
  return n.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(s => s[0].toUpperCase()).join('')
})

const settingsOpen = ref(false)
const settingsEl = ref(null)
const confirmSignOut = ref(false)
const aboutOpen = ref(false)
function toggleSettings() { settingsOpen.value = !settingsOpen.value }
function openActivity() { state.activityOpen = true; settingsOpen.value = false }
function openAbout() { aboutOpen.value = true; settingsOpen.value = false }
function askSignOut() { settingsOpen.value = false; confirmSignOut.value = true }
function cancelSignOut() { confirmSignOut.value = false }
async function doSignOut() { confirmSignOut.value = false; await signOut() }
function onDocClick(e) {
  if (settingsOpen.value && settingsEl.value && !settingsEl.value.contains(e.target)) settingsOpen.value = false
}

let unsub
onMounted(() => {
  unsub = onAuthChange((user) => {
    if (user) {
      state.user = { uid: user.uid, name: user.displayName, email: user.email, photoURL: user.photoURL }
      if (state.screen === 'login') state.screen = 'forms'
      refreshForms()
    } else {
      state.user = null
      state.screen = 'login'
    }
    state.authReady = true
  })
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onDocClick)
  window.addEventListener('popstate', onPop)
})
onUnmounted(() => {
  unsub && unsub()
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('click', onDocClick)
  window.removeEventListener('popstate', onPop)
})

// Browser back/forward: leaving a form returns to the forms list.
function onPop() {
  if (state.screen === 'form') {
    state.screen = 'forms'
    state.formId = null
    state.openId = null
  }
}

function onKey(e) {
  if (e.key === 'Escape') {
    state.openId = null
    state.customizing = false
    state.activityOpen = false
    settingsOpen.value = false
    confirmSignOut.value = false
    aboutOpen.value = false
    return
  }
  const tag = (e.target.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return
  if (e.key === '/') {
    e.preventDefault()
    const id = state.screen === 'form' ? 'response-search' : 'form-search'
    const el = document.getElementById(id)
    if (el) el.focus()
    return
  }
  if (state.screen !== 'form' || state.tab === 'insights') return
  const forward = e.key === 'j' || e.key === 'ArrowRight'
  const back = e.key === 'k' || e.key === 'ArrowLeft'
  if (!forward && !back) return
  const list = filteredResponses.value
  if (!list.length) return
  e.preventDefault()
  const idx = list.findIndex(r => r.id === state.openId)
  let nextIdx
  if (forward) nextIdx = idx === -1 ? 0 : (idx + 1) % list.length
  else nextIdx = idx === -1 ? list.length - 1 : (idx - 1 + list.length) % list.length
  state.openId = list[nextIdx].id
}

async function signOut() {
  settingsOpen.value = false
  await signOutUser()
  state.user = null
  state.screen = 'login'
}

function resetDemo() {
  settingsOpen.value = false
  if (!window.confirm('Reset local layout and review changes to a clean slate?')) return
  resetDemoData()
}
</script>

<template>
  <div v-if="!state.authReady" class="boot">Loading…</div>
  <Login v-else-if="state.screen === 'login'" />
  <template v-else>
    <header class="top">
      <span class="brand">
        <img src="/icon.svg" alt="" class="brand-ico" />
        <span class="logo">GFormBoard</span>
      </span>
      <span v-if="state.loadingForms" class="loading" role="status" aria-live="polite">
        <AppIcon name="refresh" :size="16" class="spin" /> Loading forms…
      </span><span class="sp"></span>
      <template v-if="state.screen === 'form'">
        <button class="btn" @click="state.customizing = true"><AppIcon name="sliders" :size="16" /> Customize</button>
      </template>
      <span class="mu small">{{ state.user?.email }}</span>
      <div class="av">{{ initials }}</div>

      <div class="settings" ref="settingsEl">
        <button class="btn icon" :aria-expanded="settingsOpen" aria-label="Settings" @click.stop="toggleSettings">
          <AppIcon name="settings" :size="18" />
        </button>

        <div v-if="settingsOpen" class="menu">
          <button class="menu-item" @click="openActivity">
            <span class="mi-label"><AppIcon name="activity" :size="16" /> Activity</span>
            <span v-if="state.activity.length" class="cnt">{{ state.activity.length }}</span>
          </button>
          <div class="menu-block">
            <label class="menu-label">Appearance</label>
            <select class="btn theme" :value="state.theme" aria-label="Appearance" @change="setTheme($event.target.value)">
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </div>
          <div class="menu-sep"></div>
          <button class="menu-item" @click="openAbout"><span class="mi-label"><AppIcon name="info" :size="16" /> About the platform</span></button>
          <button class="menu-item" @click="resetDemo"><span class="mi-label"><AppIcon name="refresh" :size="16" /> Reset demo data</span></button>
          <button class="menu-item danger" @click="askSignOut"><span class="mi-label"><AppIcon name="logout" :size="16" /> Sign out</span></button>
        </div>
      </div>
    </header>
    <FormsList v-if="state.screen === 'forms'" />
    <CoachMarks v-if="state.screen === 'forms'" />
    <FormView v-else ref="fv" />
    <CustomizePanel v-if="state.customizing" />
    <DetailPanel v-if="state.openId" />
    <ActivityPanel v-if="state.activityOpen" />
    <AddFormPanel v-if="state.pickerOpen" />
    <div v-if="confirmSignOut" class="confirm-wrap">
      <div class="shade" @click="cancelSignOut"></div>
      <div class="modal" role="dialog" aria-modal="true" aria-label="Confirm sign out">
        <div class="modal-head">
          <h2>Sign out?</h2>
          <button class="x" aria-label="Close" @click="cancelSignOut"><AppIcon name="close" :size="20" /></button>
        </div>
        <div class="modal-body">
          <p class="mu">You’ll need to sign in again to access your forms. Any review changes are saved.</p>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="cancelSignOut">Cancel</button>
          <button class="btn pri" @click="doSignOut">Sign out</button>
        </div>
      </div>
    </div>

    <div v-if="aboutOpen" class="confirm-wrap">
      <div class="shade" @click="aboutOpen = false"></div>
      <div class="modal about" role="dialog" aria-modal="true" aria-label="About the platform">
        <div class="modal-head">
          <h2>About GFormBoard</h2>
          <button class="x" aria-label="Close" @click="aboutOpen = false"><AppIcon name="close" :size="20" /></button>
        </div>
        <div class="modal-body about-body">
          <p class="about-lead">Turn Google Form responses into a review board — no spreadsheets, no manual copying.</p>

          <h3>Objectives</h3>
          <ul>
            <li>Give teachers one place to read, grade, and track every response.</li>
            <li>Make quizzes auto-scored against the form’s answer key.</li>
            <li>Let reviewers leave notes and move responses through stages.</li>
          </ul>

          <h3>The problem</h3>
          <ul>
            <li>Google Forms shows raw responses in a spreadsheet that’s hard to review at scale.</li>
            <li>Grading quizzes and tracking who’s reviewed is manual and error-prone.</li>
            <li>Uploaded files and answer keys are scattered and slow to open.</li>
          </ul>

          <h3>The solution</h3>
          <ul>
            <li>Reads forms and responses live from Google (Forms + Drive APIs) using the teacher’s own account.</li>
            <li>Shows responses as cards, a table, or charts, with status, scores, and feedback.</li>
            <li>Auto-detects answer keys for quizzes and previews uploaded files inside the app.</li>
            <li>Saves layout and review progress locally so work survives a refresh.</li>
          </ul>

          <p class="about-foot mu small">Built with Vue and Firebase. Your data stays in your Google account.</p>
        </div>
        <div class="modal-foot">
          <button class="btn pri" @click="aboutOpen = false">Got it</button>
        </div>
      </div>
    </div>
  </template>
  <div v-if="state.toast" class="toast" @mouseenter="pauseToast" @mouseleave="resumeToast">
    {{ state.toast }}
    <button v-if="state.toastAction" class="toast-act" @click="runToastAction">{{ state.toastAction.label }}</button>
  </div>
</template>
<style scoped src="./assets/css/App.css"></style>