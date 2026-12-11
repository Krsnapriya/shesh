import { cn } from '@/lib/utils'

export function PanelShell({
  number,
  title,
  hint,
  aside,
  children,
  className,
  id,
}: {
  number: string
  title: string
  hint?: string
  aside?: React.ReactNode
  children: React.ReactNode
  className?: string
  id?: string
}) {
  const headingId = `${id ?? number}-title`
  return (
    <section id={id} aria-labelledby={headingId} className={cn('glass relative flex scroll-mt-[calc(var(--header-h,7rem)+4rem)] flex-col gap-5 p-5 sm:p-7', className)}>
      <span className="sheet-tab" aria-hidden="true" />
      <header className="flex items-start justify-between gap-3 border-b-[1.5px] border-ink pb-4">
        <div className="flex items-end gap-4">
          <span
            className="font-display text-5xl leading-[0.8] font-black text-transparent tabular-nums [-webkit-text-stroke:1.5px_var(--paper)] sm:text-6xl"
            aria-hidden="true"
          >
            {number}
          </span>
          <div className="flex flex-col gap-1">
            <h2 id={headingId} lang="en" className="font-display text-2xl leading-tight font-semibold text-balance text-foreground sm:text-[1.7rem]">
              {title}
            </h2>
            {hint && <p lang="en" className="text-sm leading-relaxed text-muted-foreground text-pretty">{hint}</p>}
          </div>
        </div>
        {aside}
      </header>
      {children}
    </section>
  )
}
