import { useState } from 'react'
import { ArrowRight, CircleCheck, Plus, Shirt } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { categories } from '../../shared/categories'
import { useArchive } from '../app/ArchiveProvider'
import { usePreferences } from '../app/preferences'
import { CollectionControls, CollectionState } from '../components/collection'
import { Empty, Eyebrow, PageHeading, Problem, SearchBox, Skeleton } from '../components/ui'
import { BrandMark } from '../components/BrandMark'
import { collectionTitle, selectItems, shoppingMatches } from '../lib/wardrobe'
import type { Filters, Sort } from '../lib/wardrobe'

const images = '/images/'
const departmentImages: Record<string, string> = {
  tops: 'shirt', bottoms: 'bottoms', outerwear: 'blazer',
  footwear: 'footwear', accessories: 'accessories', 'other-clothing': 'knitwear',
}

export function Splash() {
  const { items } = useArchive()
  return <main className="splash">
    <picture className="splash-picture">
      <source media="(max-width: 767px)" srcSet={images + 'splash-mobile.webp'} />
      <img src={images + 'splash-desktop.webp'} alt="" fetchPriority="high" />
    </picture>
    <div className="splash-top">
      <div className="splash-brand"><BrandMark variant="light" /><span className="eyebrow">Private Archive</span></div>
      <Link className="button translucent splash-check" to="/shopping-check"><CircleCheck size={16} /> Check Before Buying</Link>
    </div>
    <div className="splash-content">
      {items.length > 0 && <span className="splash-count caption">{items.length} curated {items.length === 1 ? 'piece' : 'pieces'}</span>}
      <h1>THE PRANAV <em>ARCHIVE</em></h1>
      <p className="splash-tagline">Your wardrobe. Your collection. Your signature.</p>
      <p className="splash-description">A private archive of the pieces that define your wardrobe.</p>
      <div className="actions splash-actions">
        <Link className="button secondary" to="/home">Enter Archive <ArrowRight size={18} /></Link>
        <Link className="button translucent secondary-splash" to="/categories">Explore Collections</Link>
        <Link className="button translucent mobile-splash" to="/shopping-check"><CircleCheck size={16} /> Check Before Buying</Link>
      </div>
    </div>
  </main>
}

export function Home() {
  const { items, loading, problem, reload } = useArchive()
  const [preferences] = usePreferences()
  const [filters, setFilters] = useState<Filters>({})
  const [sort, setSort] = useState<Sort>()
  const results = selectItems(items, '', filters, sort ?? preferences.sort)
  const featured = selectItems(items, '', {}, 'newest')[0]
  return <>
    <section className="editorial home-hero" style={{ backgroundImage: 'linear-gradient(0deg,#141414ef,transparent 82%),linear-gradient(90deg,#1414147d,#14141443),url(/images/splash-desktop.webp)' }}>
      <div className="frame editorial-content">
        <Eyebrow>The Pranav Archive · Private Collection</Eyebrow>
        <h1>The Private Edit</h1>
        <p>Your wardrobe. Your collection. Your signature.</p>
        <div className="actions">
          <Link className="button secondary" to="/shopping-check"><CircleCheck size={16} /> Check Before Buying</Link>
          <Link className="button translucent" to="/categories">Browse Collections</Link>
        </div>
      </div>
    </section>
    <div className="frame home-body">
      <div className="home-tools">
        <nav aria-label="Wardrobe categories" className="chips">
          <button className="chip" aria-pressed={!filters.category} onClick={() => setFilters({})}>All Pieces</button>
          {categories.map(category => <button key={category.slug} className="chip" aria-pressed={filters.category === category.slug}
            onClick={() => setFilters({ category: category.slug })}>{category.name}</button>)}
        </nav>
        <SearchBox />
      </div>
      <section className="spotlight">
        <div className="spotlight-photo">
          {featured ? <img src={featured.clean_image_url} alt={featured.name} loading="lazy" />
            : <div className="spotlight-placeholder"><Shirt size={36} strokeWidth={1.3} aria-hidden="true" />
              <span className="eyebrow">{loading ? 'Loading your collection' : problem ? 'Archive unavailable' : 'Your archive awaits'}</span></div>}
          {featured && <div className="spotlight-label glass"><span>{featured.name}</span>
            <Link className="button primary" to={'/item/' + featured.id}>View Piece <ArrowRight size={16} /></Link></div>}
        </div>
        <div className="spotlight-text">
          <Eyebrow>{featured ? 'Recently Added · Collection Spotlight' : 'Collection Spotlight'}</Eyebrow>
          <h2>{featured?.name ?? (loading ? 'Opening your private archive.'
            : problem ? 'Your archive is temporarily unavailable.' : 'Your first piece starts here.')}</h2>
          <p>{featured ? [featured.subcategory, featured.primary_color, featured.brand].filter(Boolean).join(' · ')
            : loading ? 'Your collection will appear here.'
              : problem ? 'Reconnect to retrieve your private wardrobe.'
                : 'Add a garment, pair of shoes, or accessory to begin your personal archive.'}</p>
          {!loading && !problem && <Link className="text-button" to={featured ? '/item/' + featured.id : '/add'}>
            {featured ? 'Explore this piece' : 'Catalog your first piece'} <ArrowRight size={16} />
          </Link>}
        </div>
      </section>
      <section className="wardrobe-section" aria-labelledby="wardrobe-heading">
        <div className="section-head"><div><Eyebrow>Private Inventory</Eyebrow><h2 id="wardrobe-heading">Wardrobe Collection</h2></div>
          <Link className="text-button" to="/favorites">Favorites <ArrowRight size={16} /></Link></div>
        <CollectionControls items={items} count={results.length} filters={filters} onFilter={setFilters}
          sort={sort ?? preferences.sort} onSort={setSort} />
        {loading ? <Skeleton /> : problem ? <Problem retry={() => { void reload() }}>{problem}</Problem>
          : <CollectionState items={results} empty={<Empty title={items.length ? 'No Matching Pieces' : 'Your Archive Awaits'}
            description={items.length ? 'Adjust your filters to see more of your wardrobe.' : 'Catalog your garments, footwear and accessories.'}
            link="/add" action="Add Clothes" />} />}
      </section>
      <section className="editorial shopping-promo" style={{ backgroundImage: 'linear-gradient(90deg,#141414e8,#14141455),url(/images/shopping.webp)' }}>
        <div className="editorial-content"><Eyebrow>Shopping Check</Eyebrow><h2>Already in your archive?</h2>
          <p>Compare a prospective purchase with the pieces you own.</p>
          <Link className="button secondary" to="/shopping-check">Open Shopping Check <ArrowRight size={16} /></Link>
        </div>
      </section>
    </div>
  </>
}

export function Categories() {
  const { items, loading, problem, reload } = useArchive()
  return <div className="frame page">
    <section className="editorial category-hero" style={{ backgroundImage: 'linear-gradient(0deg,#141414f5,#14141445),url(/images/categories-hero.webp)' }}>
      <div className="editorial-content"><Eyebrow>Department Index</Eyebrow><h1>Collections</h1>
        <p>Browse your wardrobe by department.</p></div>
    </section>
    {problem && <Problem retry={() => { void reload() }}>{problem}</Problem>}
    <div className="department-grid">
      {categories.map(category => {
        const count = items.filter(item => item.category === category.slug).length
        return <Link className="department" key={category.slug} to={'/category/' + category.slug}>
          <img src={images + departmentImages[category.slug] + '.webp'} alt="" />
          <div><div>{!loading && !problem && <Eyebrow>{count} {count === 1 ? 'piece' : 'pieces'}</Eyebrow>}
            <h2>{collectionTitle(category.slug)}</h2></div>
            <span className="icon-button glass"><ArrowRight size={18} /></span>
          </div>
        </Link>
      })}
    </div>
  </div>
}

export function Category() {
  const { slug } = useParams()
  const category = categories.find(entry => entry.slug === slug)
  const { items, loading, problem, reload } = useArchive()
  const [preferences] = usePreferences()
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState<Filters>({})
  const [sort, setSort] = useState<Sort>()
  if (!category) return <NotFound />
  const subcategory = params.get('subcategory') ?? ''
  const scoped = items.filter(item => item.category === category.slug)
  const applied = { ...filters, category: undefined, subcategory: filters.subcategory ?? subcategory }
  const results = selectItems(scoped, '', applied, sort ?? preferences.sort)
  function changeFilters(next: Filters) {
    setFilters({ ...next, subcategory: undefined })
    setParams(next.subcategory ? { subcategory: next.subcategory } : {}, { replace: true })
  }
  return <div className="frame page">
    <section className="editorial category-hero" style={{
      backgroundImage: 'linear-gradient(0deg,#141414f5,#14141445),url(/images/categories-hero.webp)',
    }}>
      <div className="editorial-content"><Eyebrow>Department Collection</Eyebrow><h1>{collectionTitle(category.slug)}</h1></div>
    </section>
    <nav className="chips category-chips" aria-label="Subcategories">
      <button className="chip" aria-pressed={!subcategory} onClick={() => changeFilters({ ...filters, subcategory: undefined })}>All Pieces</button>
      {category.subcategories.map(name => <button className="chip" key={name} aria-pressed={subcategory === name}
        onClick={() => changeFilters({ ...filters, subcategory: name })}>{name}</button>)}
    </nav>
    <CollectionControls items={scoped} count={results.length} filters={applied} onFilter={changeFilters} department={category.slug}
      sort={sort ?? preferences.sort} onSort={setSort} />
    {loading ? <Skeleton /> : problem ? <Problem retry={() => { void reload() }}>{problem}</Problem>
      : <CollectionState items={results} empty={<Empty title="No Pieces in This View"
        description="Clear your filters or catalog a piece for this collection." link={'/add?category=' + category.slug} action="Add to Collection" />} />}
  </div>
}

export function SearchResults() {
  const { items, loading, problem, reload } = useArchive()
  const [preferences] = usePreferences()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') || ''
  const [filters, setFilters] = useState<Filters>({})
  const [sort, setSort] = useState<Sort>()
  const searched = Boolean(query || Object.values(filters).some(Boolean))
  const results = searched ? selectItems(items, query, filters, sort ?? preferences.sort) : []
  return <div className="frame page">
    <PageHeading title="Search Your Archive" label="Collection Search" />
    <SearchBox key={query} initial={query} onSearch={value => setParams(value ? { q: value } : {})} />
    <div className="chips suggestions" aria-label="Search suggestions">
      {['Navy', 'Oxford', 'Leather', 'Blazer', 'Sneakers'].map(word => <button className="chip" key={word}
        aria-pressed={query === word} onClick={() => setParams({ q: word })}>{word}</button>)}
      {query && <button className="text-button" onClick={() => { setParams({}); setFilters({}) }}>Clear Search</button>}
    </div>
    <CollectionControls items={items} count={results.length} filters={filters} onFilter={setFilters}
      sort={sort ?? preferences.sort} onSort={setSort} />
    {loading ? <Skeleton /> : problem ? <Problem retry={() => { void reload() }}>{problem}</Problem>
      : <CollectionState items={results} empty={<Empty symbol="search" title={searched ? 'No Matching Pieces' : 'Start Typing to Search'}
        description={searched ? 'Try another color, brand, or fabric, or clear your filters.' : 'Search by name, color, category, brand, or other details.'} />} />}
  </div>
}

export function Favorites() {
  const { items, loading, problem, reload } = useArchive()
  const [preferences] = usePreferences()
  const [filters, setFilters] = useState<Filters>({})
  const [sort, setSort] = useState<Sort>()
  const favorites = items.filter(item => item.is_favorite)
  const results = selectItems(favorites, '', filters, sort ?? preferences.sort)
  return <div className="frame page">
    <PageHeading title="Signature Pieces" label="Most-Loved Treasures" />
    <CollectionControls items={favorites} count={results.length} filters={filters} onFilter={setFilters}
      sort={sort ?? preferences.sort} onSort={setSort} />
    {loading ? <Skeleton /> : problem ? <Problem retry={() => { void reload() }}>{problem}</Problem>
      : <CollectionState items={results} empty={<Empty title={favorites.length ? 'No Matching Favorites' : 'No Signatures Saved Yet'}
        description="Tap the heart on a piece to keep it close." link="/home" action="Browse Wardrobe" />} />}
  </div>
}

export function ShoppingCheck() {
  const { items, loading, problem, reload } = useArchive()
  const [preferences] = usePreferences()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const [filters, setFilters] = useState<Filters>({})
  const [view, setView] = useState<'all' | 'exact'>('all')
  const results = shoppingMatches(items, query, filters, preferences.sensitivity)
  const matches = view === 'exact' ? results.filter(result => result.rank === 3) : results
  const colors = Array.from(new Set(items.flatMap(item => [item.primary_color, ...item.secondary_colors]))).sort()
  const styles = Array.from(new Set(items.map(item => item.style ?? '').filter(Boolean))).sort()
  return <div className="frame page">
    <section className="editorial shopping-hero" style={{ backgroundImage: 'linear-gradient(90deg,#141414ee,#141414ae),url(/images/shopping.webp)' }}>
      <div className="editorial-content">
        <Eyebrow>Before You Purchase</Eyebrow><h1>Do you already own something similar?</h1>
        <SearchBox key={query} initial={query} label="Shopping comparison" placeholder="Try navy blue polo shirt"
          onSearch={value => { setView('all'); setParams(value ? { q: value } : {}) }} />
        <div className="comparison-selects">
          <label>Category<select aria-label="Shopping category" value={filters.category ?? ''} onChange={event => setFilters({ ...filters, category: event.target.value })}>
            <option value="">Any category</option>{categories.map(category => <option value={category.slug} key={category.slug}>{category.name}</option>)}
          </select></label>
          <label>Color<select aria-label="Shopping color" value={filters.primary_color ?? ''} onChange={event => setFilters({ ...filters, primary_color: event.target.value })}>
            <option value="">Any color</option>{colors.map(color => <option key={color}>{color}</option>)}
          </select></label>
          <label>Style<select aria-label="Shopping style" value={filters.style ?? ''} onChange={event => setFilters({ ...filters, style: event.target.value })}>
            <option value="">Any style</option>{styles.map(style => <option key={style}>{style}</option>)}
          </select></label>
        </div>
      </div>
    </section>
    <div className="collection-tools">
      <div className="chips">
        <button className="chip" aria-pressed={view === 'all'} onClick={() => setView('all')}>All matches ({results.length})</button>
        <button className="chip" aria-pressed={view === 'exact'} onClick={() => setView('exact')}>Exact ({results.filter(result => result.rank === 3).length})</button>
      </div><Link className="text-button" to="/add"><Plus size={16} /> Add a Piece</Link>
    </div>
    {loading ? <Skeleton /> : problem ? <Problem retry={() => { void reload() }}>{problem}</Problem> :
      matches.length ? <div className="match-grid">{matches.map(({ item, kind }) =>
        <Link to={'/item/' + item.id} className="match-card" key={item.id}>
          <img src={item.thumbnail_image_url} alt="" loading="lazy" />
          <div><span className="chip caption">{kind}</span><h2>{item.name}</h2>
            <p className="caption muted">{[item.subcategory, item.primary_color, item.style].filter(Boolean).join(' · ')}</p></div>
        </Link>)}</div> : <Empty symbol="search" title={query || Object.values(filters).some(Boolean) ? 'No Similar Pieces Found' : 'Compare a Piece'}
        description="Enter a description or select a category, color, or style to check what you own." />}
  </div>
}

export function NotFound() {
  return <div className="frame page"><PageHeading title="Page Not Found" />
    <Empty title="Return to your wardrobe" description="This page may have moved." link="/home" action="Browse Wardrobe" /></div>
}
