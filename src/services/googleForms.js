// Reads form structure and responses live from Google (nothing student-related is copied to Firestore).
const BASE = 'https://forms.googleapis.com/v1/forms'

/** Public "fill in the form" link for a Google Form id. */
export const formLink = id => `https://docs.google.com/forms/d/${id}/viewform`
/** Owner "edit the form" link. */
export const editLink = id => `https://docs.google.com/forms/d/${id}/edit`

async function call(url, token) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) {
    const reason = d?.error?.message || d?.error?.status || `HTTP ${r.status}`
    throw new Error(`Google API error ${r.status}: ${reason}`)
  }
  return d
}
export const fetchForm = (id, token) => call(`${BASE}/${id}`, token)

export async function fetchResponses(id, token) {
  const all = []; let page = ''
  do {
    const d = await call(`${BASE}/${id}/responses${page ? `?pageToken=${page}` : ''}`, token)
    all.push(...(d.responses ?? [])); page = d.nextPageToken
  } while (page)
  return all
}
export const isQuiz = form => Boolean(form?.settings?.quizSettings?.isQuiz)
export const questionsOf = form => (form?.items ?? [])
  .filter(i => i.questionItem).map(i => ({
    id: i.questionItem.question.questionId,
    title: i.title,
    grading: i.questionItem.question.grading,
    question: i.questionItem.question
  }))

/** Question ids that have a configured answer key (used for quiz scoring). */
export function answerKeyIds(form) {
  return questionsOf(form).filter(q => correctList(q)).map(q => q.id)
}

/** Normalises a value for comparison (case/space-insensitive). */
const norm = v => String(v ?? '').trim().toLowerCase()
/** Strips an "A." / "B)" option-letter prefix so "A. Foo" == "Foo". */
const stripPrefix = v => norm(v).replace(/^([a-z])[).]\s*/i, '')
/** Splits a multi-value answer (checkbox) into normalised tokens. */
function tokens(v) {
  return String(v ?? '').split(/,\s*/).map(stripPrefix).filter(Boolean)
}

/** Flattens a correct-answer entry (string or {value}) to its text. */
function entryVal(a) {
  if (a == null) return ''
  if (typeof a === 'object') return a.value ?? ''
  return String(a)
}

/** Correct answer values for a question, or null when no key is set. */
function correctList(q) {
  const g = q?.grading
  if (!g || g.correctAnswers == null) return null
  const lists = [
    ...(g.correctAnswers?.answers ?? []).map(entryVal),
    ...(g.pointValues?.correctAnswers?.answers ?? []).map(entryVal)
  ].filter(v => v != null && v !== '')
  return lists.length ? lists : null
}

/** Whether a student's answer matches the question's answer key. */
export function isCorrect(q, answer) {
  const correct = correctList(q)
  if (!correct) return null
  const given = norm(answer)
  if (given === '') return false
  // Single-value: exact (prefix-insensitive) match.
  if (correct.length === 1) return stripPrefix(answer) === stripPrefix(correct[0])
  // Multi-value (checkbox): all correct options must be present.
  const want = correct.map(stripPrefix)
  const got = tokens(answer)
  return want.every(w => got.includes(w))
}

/** Sensible starting layout: first question is the card title, next three show on cards. */
export function defaultLayout(questions) {
  return {
    titleQuestionId: questions[0]?.id ?? null,
    cardQuestionIds: questions.slice(1, 4).map(q => q.id),
    groupBy: 'status', hiddenQuestionIds: [],
  }
}

/** Flattens one answer's text values into a display string. */
function answerValue(answer) {
  const parts = (answer?.textAnswers?.answers ?? []).map(a => a.value).filter(Boolean)
  return parts.join(', ')
}

/** Extracts uploaded file ids from a file-upload answer. */
function fileIds(answer) {
  const out = []
  for (const f of answer?.fileUploads?.answers ?? []) {
    if (f.fileId) out.push(f.fileId)
  }
  return out
}

/** True when a question is a file-upload question. */
function isFileQuestion(q) {
  return Boolean(q?.question?.fileUploadQuestion || q?.question?.fileQuestion)
}

/** The Drive folder id where a file-upload question's files are stored. */
function fileFolder(q) {
  return q?.question?.fileUploadQuestion?.folderId || q?.question?.fileQuestion?.folderId || null
}

/**
 * Converts a saved Firestore form doc + live Google form/responses into the
 * shape the Vue components expect:
 * { id, name, type, link, modified, fields:[[key,label]], layout:{title,group,show}, responses:[{id,answers,status,notes}] }
 */
export function toAppForm(saved = {}, form, responses = []) {
  const fields = questionsOf(form).map(q => [q.id, q.title])
  const qids = fields.map(f => f[0])
  const savedLayout = saved.layout ?? {}
  const hidden = savedLayout.hiddenQuestionIds ?? []

  const title = qids.includes(savedLayout.titleQuestionId) ? savedLayout.titleQuestionId : (qids[0] ?? null)
  const show = (savedLayout.cardQuestionIds?.length ? savedLayout.cardQuestionIds : qids.slice(1, 4))
    .filter(k => k !== title && !hidden.includes(k))
  const group = savedLayout.groupBy ?? 'status'

  // Quiz answer key: questionId -> { title, correct:[values] } for keyed questions.
  const key = {}
  for (const q of questionsOf(form)) {
    const correct = correctList(q)
    if (correct) key[q.id] = { title: q.title, correct }
  }
  const hasAnswerKey = Object.keys(key).length > 0
  // File-upload question ids (so we can show a "no file" state per file question).
  const fileQids = new Set(questionsOf(form).filter(isFileQuestion).map(q => q.id))
  // Map questionId -> Drive folder id for file-upload questions.
  const fileFolders = {}
  for (const q of questionsOf(form)) {
    const fid = fileFolder(q)
    if (fid) fileFolders[q.id] = fid
  }
  if (import.meta.env.DEV) {
    console.debug('[FormBoard] answer key:', hasAnswerKey ? key : 'none (no grading.correctAnswers on any question)')
    console.debug('[FormBoard] file questions:', [...fileQids])
  }

  const appResponses = responses.map(r => {
    const answers = {}
    const fileIdsByQ = {}
    let correctCount = 0
    for (const [qid, a] of Object.entries(r.answers ?? {})) {
      const val = answerValue(a)
      answers[qid] = val
      const ids = fileIds(a)
      if (ids.length) fileIdsByQ[qid] = ids
      if (key[qid] && isCorrect({ grading: { correctAnswers: { answers: key[qid].correct.map(v => ({ value: v })) } } }, val)) correctCount++
    }
    if (import.meta.env.DEV && Object.keys(fileIdsByQ).length) {
      console.debug('[FormBoard] file ids for response', r.responseId, fileIdsByQ)
    }
    return { id: r.responseId, answers, fileIds: fileIdsByQ, status: 'To review', notes: '', correctCount }
  })

  return {
    id: saved.id,
    name: saved.title ?? form?.info?.documentTitle ?? 'Untitled form',
    type: saved.type ?? (isQuiz(form) ? 'quiz' : 'other'),
    link: saved.link ?? (saved.id ? formLink(saved.id) : ''),
    modified: saved.lastSyncedAt?.toDate?.().toLocaleString?.() ?? '',
    modifiedAt: saved.lastSyncedAt?.toDate?.().getTime?.() ?? 0,
    fields,
    layout: { title, group, show },
    responses: appResponses,
    hasAnswerKey,
    fileQuestionIds: [...fileQids],
    fileFolders,
    answerKey: key,
    totalKeyed: Object.keys(key).length,
  }
}