import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { AlertCircle, ArrowRight, Camera, Search, Shirt, X } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="eyebrow">{children}</p>
}

export function PageHeading({ title, label, children }: { title: string; label?: string; children?: ReactNode }) {
  return <div className="page-heading">
    <div>{label && <Eyebrow>{label}</Eyebrow>}<h1>{title}</h1></div>
    {children}
  </div>
}

export function Empty({ title, description, link, action, symbol = 'shirt' }: {
  title: string; description: string; link?: string; action?: string; symbol?: 'shirt' | 'search' | 'camera'
}) {
  const Icon = symbol === 'search' ? Search : symbol === 'camera' ? Camera : Shirt
  return <section className="empty-panel">
    <span className="empty-icon"><Icon size={20} /></span>
    <h2>{title}</h2><p>{description}</p>
    {link && action && <Link className="button primary" to={link}>{action}<ArrowRight size={16} /></Link>}
  </section>
}

export function Skeleton() {
  return <div className="skeletons" role="status" aria-label="Loading wardrobe">
    {Array.from({ length: 4 }, (_, index) => <div className="skeleton-card" key={index}>
      <span /><span /><span />
    </div>)}
  </div>
}

export function Problem({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return <div className="problem" role="alert">
    <AlertCircle size={18} /><span>{children}</span>
    {retry && <button className="button secondary" onClick={retry}>Retry</button>}
  </div>
}

export function SearchBox({ initial = '', onSearch, placeholder = 'Search your archive', label = 'Search wardrobe', suggestions }: {
  initial?: string; onSearch?: (query: string) => void; placeholder?: string; label?: string; suggestions?: string
}) {
  const navigate = useNavigate()
  return <form className="search-box" role="search" onSubmit={event => {
    event.preventDefault()
    const query = String(new FormData(event.currentTarget).get('q') ?? '').trim()
    if (onSearch) onSearch(query)
    else navigate('/search?' + new URLSearchParams(query ? { q: query } : {}).toString())
  }}>
    <Search size={20} aria-hidden="true" />
    <input name="q" type="search" aria-label={label} placeholder={placeholder} defaultValue={initial} list={suggestions} />
    <button className="icon-button" type="submit" aria-label="Submit search"><ArrowRight size={20} /></button>
  </form>
}

export function Dialog({ title, children, onClose, variant = 'standard', closeLabel = 'Close' }: {
  title: string; children: ReactNode; onClose: () => void
  variant?: 'standard' | 'sheet' | 'viewer'; closeLabel?: string
}) {
  const element = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = element.current
    const focused = document.activeElement
    dialog?.showModal()
    document.body.classList.add('dialog-open')
    return () => {
      dialog?.close()
      document.body.classList.remove('dialog-open')
      if (focused instanceof HTMLElement && focused.isConnected) focused.focus()
    }
  }, [])
  return <dialog ref={element} className={'dialog dialog-' + variant} aria-labelledby={id}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="dialog-content">
      <header className="dialog-head"><h2 id={id}>{title}</h2><button className="icon-button"
        aria-label={closeLabel} onClick={onClose}><X size={20} /></button></header>
      {children}
    </div>
  </dialog>
}
