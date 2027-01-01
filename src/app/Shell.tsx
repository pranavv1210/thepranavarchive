import { Suspense, useEffect } from 'react'
import { BookOpen, CircleCheck, Heart, House, ImagePlus, Plus, Search, Settings } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Skeleton } from '../components/ui'
import { BrandMark } from '../components/BrandMark'

const destinations = [
  ['/home', 'Wardrobe', 'Home', House], ['/categories', 'Categories', 'Categories', BookOpen],
  ['/favorites', 'Favorites', 'Favorites', Heart], ['/shopping-check', 'Shopping Check', 'Shopping Check', CircleCheck],
] as const

export function Wordmark() {
  return <Link className="wordmark" to="/home" aria-label="The Pranav Archive">
    <BrandMark className="wordmark-mark" />
    <span className="wordmark-copy"><span>THE PRANAV </span><span>ARCHIVE</span></span>
  </Link>
}

export function Shell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || document.querySelector('dialog[open]')) return
      if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable], button')) return
      if (event.key === '/') {
        event.preventDefault()
        const search = document.querySelector<HTMLInputElement>('input[type=search]')
        if (search) search.focus()
        else navigate('/search')
      }
      if (event.key.toLowerCase() === 'a') navigate('/add')
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [navigate])

  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="site-header">
      <div className="site-bar">
        <Wordmark />
        <nav className="top-nav" aria-label="Primary">
          {destinations.map(([href, label]) => <NavLink key={href} to={href}
            aria-current={href === '/categories' && pathname.startsWith('/category/') ? 'true' : undefined}
            className={() => href === '/categories' && pathname.startsWith('/category/') ? 'active' : undefined}>
            {label}</NavLink>)}
        </nav>
        <div className="site-actions">
          <Link to="/search" className="icon-button" aria-label="Search"><Search size={20} /></Link>
          <Link to="/settings" className="icon-button" aria-label="Settings"><Settings size={19} /></Link>
          <Link to="/add" className="button primary header-add"><Plus size={16} /> Add Clothes</Link>
        </div>
      </div>
    </header>
    <main id="main-content" className="main-content"><Suspense fallback={<div className="frame page"><Skeleton /></div>}><Outlet /></Suspense></main>
    <nav className="mobile-dock" aria-label="Mobile primary">
      {destinations.slice(0, 2).map(([href, , label, Icon]) => <NavLink key={href} to={href}
        aria-current={href === '/categories' && pathname.startsWith('/category/') ? 'true' : undefined}
        className={({ isActive }) => isActive || href === '/categories' && pathname.startsWith('/category/') ? 'active' : undefined}>
        <Icon size={20} strokeWidth={1.6} /><span className="visually-hidden">{label}</span></NavLink>)}
      <NavLink to="/add" className="mobile-dock-add" aria-label="Add Photo" title="Add Photo">
        <ImagePlus size={22} strokeWidth={1.6} />
      </NavLink>
      {destinations.slice(2).map(([href, , label, Icon]) => <NavLink key={href} to={href}
        className={({ isActive }) => isActive ? 'active' : undefined}>
        <Icon size={20} strokeWidth={1.6} /><span className="visually-hidden">{label}</span></NavLink>)}
    </nav>
  </>
}
