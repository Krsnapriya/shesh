'use client'

import { useId } from 'react'
import { toast } from 'sonner'
import { fileToDataUrl } from '@/lib/shesh/api'
import { actionClass } from '../ui-bits'

export function UploadButton({
  label,
  icon,
  onImage,
  disabled,
}: {
  label: string
  icon?: React.ReactNode
  onImage: (dataUrl: string) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <>
      <input
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        className="peer sr-only"
        disabled={disabled}
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          if (file.size > 8 * 1024 * 1024) {
            toast.error('That photo is too large. Please use one under 8 MB.')
            return
          }
          onImage(await fileToDataUrl(file))
        }}
      />
      <label
        htmlFor={id}
        className={actionClass(
          'outline',
          'cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink peer-disabled:pointer-events-none peer-disabled:opacity-40',
        )}
      >
        {icon}
        {label}
      </label>
    </>
  )
}

export function ScanThumb({ src, alt, scanning }: { src: string; alt: string; scanning: boolean }) {
  return (
    <div className="relative h-40 w-32 shrink-0 overflow-hidden rounded-md border border-border bg-secondary sm:h-48 sm:w-36">
      {/* eslint-disable-next-line @next/next/no-img-element -- data URLs from uploads */}
      <img src={src} alt={alt} className="size-full object-cover" />
      {scanning && <div className="scan-line" aria-hidden="true" />}
    </div>
  )
}
