// Lists the signed-in user's Google Forms via the Drive API, using only the
// OAuth access token granted at sign-in. No API key / Picker required.
const BASE = 'https://www.googleapis.com/drive/v3'

/** Returns [{ id, name, modifiedTime }] for every form in the user's Drive. */
export async function listDriveForms(token) {
  const q = encodeURIComponent("mimeType='application/vnd.google-apps.form' and trashed=false")
  const url = `${BASE}/files?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=100`
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) {
    const reason = d?.error?.message || d?.error?.status || `HTTP ${r.status}`
    throw new Error(`Drive API error ${r.status}: ${reason}`)
  }
  return d.files ?? []
}

/**
 * Returns metadata (name, size, webViewLink) for file ids the signed-in user
 * can access. Throws on auth/API failure (so the caller can prompt re-login);
 * ids the user simply can't access are skipped.
 */
export async function getDriveFiles(token, ids) {
  const out = []
  for (const id of ids) {
    const r = await fetch(`${BASE}/files/${id}?fields=id,name,size,webViewLink,thumbnailLink,mimeType`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    if (r.ok) {
      out.push(await r.json())
      continue
    }
    // 401/403 means the token or the Drive API itself is the problem — surface it.
    if (r.status === 401 || r.status === 403) {
      const d = await r.json().catch(() => ({}))
      const reason = d?.error?.message || d?.error?.status || `HTTP ${r.status}`
      throw new Error(`Drive API error ${r.status}: ${reason}`)
    }
    // Other statuses (e.g. 404) mean this file just isn't accessible — skip it.
  }
  return out
}

/**
 * Lists files inside a Drive folder (used for file-upload questions, whose
 * uploads live in a per-question folder the form owner can read).
 * Returns [{ id, name, webViewLink, mimeType, modifiedTime }].
 */
export async function listFolderFiles(token, folderId) {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`)
  const fields = 'files(id,name,webViewLink,mimeType,modifiedTime,size)'
  const url = `${BASE}/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=100`
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) {
    const reason = d?.error?.message || d?.error?.status || `HTTP ${r.status}`
    throw new Error(`Drive API error ${r.status}: ${reason}`)
  }
  return d.files ?? []
}