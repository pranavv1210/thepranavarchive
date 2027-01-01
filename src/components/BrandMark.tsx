type BrandMarkProps = {
  variant?: 'dark' | 'light'
  className?: string
}

export function BrandMark({ variant = 'dark', className }: BrandMarkProps) {
  return <img
    className={className}
    src={variant === 'light' ? '/brand-mark-light.svg' : '/brand-mark.svg'}
    alt=""
    aria-hidden="true"
  />
}
