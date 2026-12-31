import { useState } from 'react'
import { ArrowDownUp, Heart, SlidersHorizontal, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { categories } from '../../shared/categories'
import { message, useArchive } from '../app/ArchiveProvider'
import { collectionTitle, filterFields, sortChoices } from '../lib/wardrobe'
import type { Filters, Sort, WardrobeItem } from '../lib/wardrobe'
import { archive } from '../services/archive'
import { Dialog, Problem, Skeleton } from './ui'

export function Favorite({ item }: { item: WardrobeItem }) {
  const { upsert } = useArchive()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const label = item.is_favorite ? 'Remove from favorites' : 'Add to favorites'
  return <div className="favorite-control">
    <button className="icon-button favorite-button glass" aria-pressed={item.is_favorite}
      aria-label={label} title={label} disabled={busy} onClick={async () => {
        setBusy(true)
        setError('')
        try { upsert(await archive.update(item.id, { is_favorite: !item.is_favorite })) }
        catch (failure) { setError(message(failure)) }
        finally { setBusy(false) }
      }}><Heart size={19} fill={item.is_favorite ? 'currentColor' : 'none'} /></button>
    {error && <span className="favorite-error" role="alert">{error}</span>}
  </div>
}

export function ItemGrid({ items }: { items: WardrobeItem[] }) {
  return <div className="product-grid">{items.map(item => <article className="product" key={item.id}>
    <div className="product-image">
      <Link to={'/item/' + item.id} aria-label={item.name}>
        <img src={item.thumbnail_image_url} alt={item.name} loading="lazy" />
      </Link>
      <Favorite item={item} />
    </div>
    <Link className="product-name" to={'/item/' + item.id}>{item.name}</Link>
    <p className="caption muted">{[item.subcategory, item.primary_color, item.brand].filter(Boolean).join(' · ')}</p>
  </article>)}</div>
}

export function CollectionState({ items, empty }: { items: WardrobeItem[]; empty: React.ReactNode }) {
  const { problem, loading, reload } = useArchive()
  if (loading) return <Skeleton />
  return <>
    {problem && <Problem retry={() => { void reload() }}>{problem}</Problem>}
    {items.length > 0 ? <ItemGrid items={items} /> : !problem && empty}
  </>
}

function FilterDialog({ items, value, onClose, onApply, department }: {
  items: WardrobeItem[]; value: Filters; onClose: () => void; onApply: (filters: Filters) => void; department?: string
}) {
  const [draft, setDraft] = useState(value)
  return <Dialog title="Filter Wardrobe" variant="sheet" onClose={onClose}>
    <div className="filter-options">{filterFields.map(([field, label]) => {
      if (field === 'category' && department) return null
      const values = field === 'category' ? categories.map(category => category.slug)
        : field === 'subcategory' ? categories.filter(category => !(department || draft.category) || category.slug === (department || draft.category))
          .flatMap(category => category.subcategories)
          : Array.from(new Set(items.flatMap(item => field === 'primary_color'
            ? [item.primary_color, ...item.secondary_colors]
            : [item[field] ?? '']).filter(Boolean))).sort((a, b) => a.localeCompare(b))
      if (!values.length) return null
      return <fieldset className="filter-group" key={field}>
        <legend className="eyebrow">{label}</legend>
        <div className="chips">{values.map(option => <button key={option} className="chip"
          aria-pressed={draft[field] === option} onClick={() => setDraft({
            ...draft, ...(field === 'category' ? { subcategory: undefined } : {}),
            [field]: draft[field] === option ? undefined : option,
          })}>{field === 'category' ? collectionTitle(option) : option}</button>)}</div>
      </fieldset>
    })}</div>
    <div className="dialog-actions">
      <button className="button secondary" onClick={() => setDraft({})}>Clear All</button>
      <button className="button primary" onClick={() => onApply(draft)}>Apply Filters</button>
    </div>
  </Dialog>
}

export function CollectionControls({ items, filters, onFilter, sort, onSort, count, department }: {
  items: WardrobeItem[]; filters: Filters; onFilter: (filters: Filters) => void
  sort: Sort; onSort: (sort: Sort) => void; count: number; department?: string
}) {
  const [open, setOpen] = useState<'filter' | 'sort' | null>(null)
  const active = Object.entries(filters).filter(([, value]) => value)
  return <>
    <div className="collection-tools">
      <p className="caption muted" aria-live="polite">{count} {count === 1 ? 'piece' : 'pieces'}</p>
      <div className="actions">
        <button className="button secondary" onClick={() => setOpen('filter')}><SlidersHorizontal size={16} /> Filters</button>
        <button className="button secondary" onClick={() => setOpen('sort')}><ArrowDownUp size={16} /> Sort</button>
      </div>
    </div>
    {active.length > 0 && <div className="chips active-filters">
      {active.map(([field, value]) => <button className="chip" key={field} aria-label={'Remove filter ' + value}
        onClick={() => onFilter({ ...filters, [field]: undefined })}>{field === 'category' ? collectionTitle(value) : value}<X size={14} /></button>)}
      <button className="text-button" onClick={() => onFilter({})}>Clear all</button>
    </div>}
    {open === 'filter' && <FilterDialog items={items} value={filters} onClose={() => setOpen(null)} department={department}
      onApply={value => { onFilter(value); setOpen(null) }} />}
    {open === 'sort' && <Dialog title="Sort Collection" variant="sheet" onClose={() => setOpen(null)}>
      <div className="sort-options">{sortChoices.map(([key, label]) => <button
        className="sort-choice" key={key} aria-pressed={sort === key}
        onClick={() => { onSort(key); setOpen(null) }}>{label}<span aria-hidden="true">{sort === key ? '✓' : ''}</span></button>)}</div>
    </Dialog>}
  </>
}
