import { cn } from '@/lib/utils'

export type Tone = 'marigold' | 'ink' | 'sage' | 'warn' | 'red' | 'muted'

const TONE_TEXT: Record<Tone, string> = {
  marigold: 'text-ink',
  ink: 'text-ink',
  sage: 'text-sage',
  warn: 'text-warn',
  red: 'text-danger',
  muted: 'text-muted-foreground',
}
const TONE_BORDER: Record<Tone, string> = {
  marigold: 'border-ink bg-marigold text-ink',
  ink: 'border-ink bg-card',
  sage: 'border-sage/50 bg-sage/10',
  warn: 'border-warn/50 bg-warn/10',
  red: 'border-danger/55 bg-danger/10',
  muted: 'border-border bg-secondary',
}

export function toneText(t: Tone) {
  return TONE_TEXT[t]
}

export function TagPill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide leading-5 whitespace-nowrap',
        TONE_BORDER[tone],
        TONE_TEXT[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

type BtnVariant = 'primary' | 'ghost' | 'outline'

export function actionClass(variant: BtnVariant = 'outline', className?: string) {
  return cn(
    'inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition-[transform,box-shadow,background-color] duration-150 disabled:pointer-events-none disabled:opacity-40',
    variant === 'primary' && 'border-[1.5px] border-ink bg-marigold text-primary-foreground shadow-[3px_3px_0_var(--paper)] hover:-translate-x-px hover:-translate-y-px hover:shadow-[4px_4px_0_var(--paper)] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none',
    variant === 'outline' && 'border-[1.5px] border-ink bg-card text-foreground hover:bg-secondary active:translate-y-px',
    variant === 'ghost' && 'text-foreground underline decoration-marigold decoration-2 underline-offset-4 hover:bg-secondary',
    className,
  )
}

export function ActionButton({
  variant = 'outline',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return <button type="button" className={actionClass(variant, className)} {...props} />
}

export function MonoNote({ tone = 'muted', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <p className={cn('font-mono text-xs leading-relaxed', TONE_TEXT[tone], className)}>{children}</p>
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-5" style={{ width: `${90 - i * 14}%` }} />
      ))}
    </div>
  )
}

export function ErrorNote({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-md border-[1.5px] border-danger bg-danger/5 p-3">
      <p className="text-sm leading-relaxed text-foreground">{children}</p>
      {action}
    </div>
  )
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border-[1.5px] border-dashed border-ink/30 p-3 text-sm leading-relaxed text-muted-foreground">{children}</p>
}
