import { StrictMode, Component, lazy } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom'
import '@fontsource-variable/manrope'
import '@fontsource-variable/bodoni-moda'
import '@fontsource-variable/bodoni-moda/wght-italic.css'
import './styles/base.css'
import './styles/pages.css'
import './styles/settings.css'
import { AuthProvider, useAuth } from './app/AuthProvider'
import { ArchiveProvider } from './app/ArchiveProvider'
import { Shell } from './app/Shell'
import { UploadProvider } from './app/UploadProvider'
import { MobileShellEffects } from './app/Mobile'
import { Categories, Category, Favorites, Home, NotFound, SearchResults, ShoppingCheck, Splash } from './features/Collections'
import { SignIn } from './features/SignIn'
import { BrandMark } from './components/BrandMark'
import { localMode } from './services/archive'
import { registerSW } from 'virtual:pwa-register'

const AddClothes = lazy(() => import('./features/Uploads').then(module => ({ default: module.AddClothes })))
const BulkReview = lazy(() => import('./features/Uploads').then(module => ({ default: module.BulkReview })))
const EditItem = lazy(() => import('./features/Item').then(module => ({ default: module.EditItem })))
const ItemDetail = lazy(() => import('./features/Item').then(module => ({ default: module.ItemDetail })))
const Settings = lazy(() => import('./features/Settings').then(module => ({ default: module.Settings })))

function CategoryRoute() {
  const { slug } = useParams()
  return <Category key={slug} />
}

function PieceRoute({ edit = false }: { edit?: boolean }) {
  const { id } = useParams()
  return edit ? <EditItem key={id} /> : <ItemDetail key={id} />
}

function ArchiveApplication() {
  return <ArchiveProvider><UploadProvider>
    <MobileShellEffects />
    <Routes>
      <Route path="/" element={<Splash />} />
      <Route element={<Shell />}>
        <Route path="/home" element={<Home />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/category/:slug" element={<CategoryRoute />} />
        <Route path="/search" element={<SearchResults />} />
        <Route path="/item/:id" element={<PieceRoute />} />
        <Route path="/item/:id/edit" element={<PieceRoute edit />} />
        <Route path="/favorites" element={<Favorites />} />
        <Route path="/shopping-check" element={<ShoppingCheck />} />
        <Route path="/add" element={<AddClothes />} />
        <Route path="/add/review" element={<BulkReview />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </UploadProvider></ArchiveProvider>
}

function AuthenticatedApplication() {
  const { client, loading, problem, session } = useAuth()
  if (localMode) return <ArchiveApplication />
  if (loading) return <main className="auth-screen" role="status">
    <div className="auth-loading"><BrandMark className="auth-loading-mark" /><span>Checking your private archive…</span></div>
  </main>
  if (!client) return <main className="auth-screen"><div className="auth-loading">
    <BrandMark className="auth-loading-mark" /><p className="problem" role="alert">{problem}</p>
  </div></main>
  return session ? <ArchiveApplication /> : <SignIn client={client} />
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) return <main className="frame page">
      <h1>The archive could not open</h1><p>Reload the page to try again.</p>
      <button className="button primary" onClick={() => window.location.reload()}>Reload</button>
    </main>
    return this.props.children
  }
}

const root = document.getElementById('root')
if (!root) throw new Error('The application root is missing.')
registerSW({ immediate: true })
createRoot(root).render(
  <StrictMode><ErrorBoundary><BrowserRouter><AuthProvider><AuthenticatedApplication /></AuthProvider></BrowserRouter></ErrorBoundary></StrictMode>,
)
