import type {
  Capabilities,
  DocFields,
  EpfoPayout,
  StatementTxn,
  UnderstandResponse,
} from './types'

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

// When Sarvam refuses (no credits, daily limit), every channel switches to the browser at once, as the classic app did.
let onSarvamDown: (why: string) => void = () => {}
export function whenSarvamDown(fn: (why: string) => void) {
  onSarvamDown = fn
}

async function request<T>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 20_000)
  try {
    const res = await fetch(path, { ...init, signal: controller.signal })
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string; providerDown?: boolean }
      const msg = body.error || `HTTP ${res.status}`
      if (body.providerDown || /no credits|credit|quota|daily demo limit|daily limit/i.test(msg)) onSarvamDown(msg)
      throw new ApiError(`${path} → ${msg}`, res.status)
    }
    const type = res.headers.get('content-type') ?? ''
    if (!type.includes('application/json')) throw new ApiError(`${path} → not JSON`, 502)
    return (await res.json()) as T
  } catch (err) {
    if (err instanceof ApiError) throw err
    throw new ApiError(err instanceof Error ? err.message : 'Network error', 0)
  } finally {
    clearTimeout(timer)
  }
}

function postJson<T>(path: string, body: unknown, timeoutMs?: number) {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    timeoutMs,
  })
}

export const UNCONFIGURED: Capabilities = { sarvamConfigured: false }

export async function getCapabilities(): Promise<Capabilities> {
  try {
    return await request<Capabilities>('/api/capabilities', { timeoutMs: 6000 })
  } catch {
    return UNCONFIGURED
  }
}

export function transcribe(audio: Blob, lang = 'auto') {
  return request<{ transcript: string; language_code: string; language_probability?: number }>(
    `/api/transcribe?lang=${encodeURIComponent(lang)}`,
    { method: 'POST', headers: { 'Content-Type': audio.type || 'audio/webm' }, body: audio, timeoutMs: 30_000 },
  )
}

export function speak(text: string, lang?: string, speaker?: string) {
  return postJson<{ audio: string; codec: string }>('/api/speak', { text, lang, speaker }, 30_000)
}

export function understand(body: Record<string, unknown>) {
  return postJson<UnderstandResponse>('/api/understand', body, 15_000)
}

export function translate(text: string, target: string, source?: string, mode?: string) {
  return postJson<{ text: string }>('/api/translate', { text, target, source, mode })
}

export function readDocument(image: string) {
  return postJson<DocFields>('/api/read-document', { image }, 45_000)
}

export function readStatement(image: string) {
  return postJson<{ bank: string | null; transactions: StatementTxn[] }>('/api/read-statement', { image }, 45_000)
}

export function readEpfo(image: string) {
  return postJson<{ payouts: EpfoPayout[] }>('/api/read-epfo', { image }, 45_000)
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** Load an image (URL or data URL), shrink it so its longest side is at most `max` px, return a JPEG data URL (as the classic app did). */
/** The bundled sample images go to Vision byte-for-byte, as in the classic page: no JPEG re-encode artefacts. */
export async function sampleToDataUrl(path: string): Promise<string> {
  const blob = await (await fetch(path)).blob()
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('Could not load the sample'))
    r.readAsDataURL(blob)
  })
}

export function imageToDataUrl(src: string, max = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k)
      c.height = Math.round(img.height * k)
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
      resolve(c.toDataURL('image/jpeg', 0.9))
    }
    img.onerror = () => reject(new Error('Could not load the image'))
    img.src = src
  })
}
