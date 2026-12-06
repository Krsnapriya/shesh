const INDIC_DIGIT_BASES = [0x0966, 0x0c66, 0x0be6, 0x09e6, 0x0ce6, 0x0ae6]

export function normalizeDigits(text: string): string {
  return text.replace(/[\u0966-\u096f\u0c66-\u0c6f\u0be6-\u0bef\u09e6-\u09ef\u0ce6-\u0cef\u0ae6-\u0aef]/g, (ch) => {
    const code = ch.charCodeAt(0)
    const base = INDIC_DIGIT_BASES.find((b) => code >= b && code <= b + 9)
    return base === undefined ? ch : String(code - base)
  })
}

export function extractNumbers(text: string): string[] {
  const normalized = normalizeDigits(text).replace(/(\d),(?=\d)/g, '$1')
  return (normalized.match(/\d+/g) ?? []).sort()
}

export function numbersPreserved(source: string, translated: string): boolean {
  const a = extractNumbers(source)
  const b = extractNumbers(translated)
  return a.length === b.length && a.every((n, i) => n === b[i])
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[।.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const inr = new Intl.NumberFormat('en-IN')

export function formatINR(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return `₹${inr.format(n)}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const HI_MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']

function parts(iso: string | null | undefined) {
  if (!iso) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return null
  return { y: Number(m[1]), mo: Number(m[2]) - 1, d: Number(m[3]) }
}

export function shortDate(iso: string | null | undefined): string {
  const p = parts(iso)
  return p ? `${p.d} ${MONTHS[p.mo]}` : iso ?? '—'
}

export function hiDate(iso: string | null | undefined): string {
  const p = parts(iso)
  return p ? `${p.d} ${HI_MONTHS[p.mo]}` : iso ?? '—'
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
}

export function addDays(iso: string, days: number): string {
  const d = new Date(Date.parse(iso) + days * 86_400_000)
  return d.toISOString().slice(0, 10)
}

export function speechLangFor(lang: string): string {
  return lang === 'auto' ? 'hi-IN' : lang
}
