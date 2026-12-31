import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CircleCheck, Expand, Pencil, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { message, useArchive } from '../app/ArchiveProvider'
import { usePreferences } from '../app/preferences'
import { Favorite } from '../components/collection'
import { MetadataForm } from '../components/MetadataForm'
import { Dialog, Empty, Eyebrow, PageHeading, Problem, Skeleton } from '../components/ui'
import { collectionTitle, detailFields, toMetadata } from '../lib/wardrobe'
import type { Media, Variant, WardrobeItem } from '../lib/wardrobe'
import { archive } from '../services/archive'
import { imageAccept, processImage } from '../services/images'

const variants = [['catalog', 'Clean Studio'], ['original', 'Original']] as const
const zoomLevels = [1, 1.25, 1.75] as const
type Zoom = typeof zoomLevels[number]

function imageUrl(item: WardrobeItem, variant: Variant) {
  return variant === 'original' ? item.original_image_url : item.clean_image_url
}

function PiecePhoto({ item, variant, zoom, onOpen }: {
  item: WardrobeItem; variant: Variant; zoom?: Zoom; onOpen?: () => void
}) {
  const { reload } = useArchive()
  const [failedUrl, setFailedUrl] = useState('')
  const [retry, setRetry] = useState(0)
  const url = imageUrl(item, variant)
  if (url === failedUrl) return <div className="photo-unavailable">
    <Problem retry={() => {
      setFailedUrl('')
      setRetry(count => count + 1)
      void reload()
    }}>This photo could not be loaded.</Problem>
  </div>
  const photo = <img key={retry} src={url} alt={item.name} onError={() => setFailedUrl(url)}
    style={zoom ? { width: zoom * 100 + '%' } : undefined} />
  return onOpen ? <button className="image-open" aria-label="Open image viewer" onClick={onOpen}>{photo}</button> : photo
}

function VariantPicker({ variant, change }: { variant: Variant; change: (variant: Variant) => void }) {
  return <div className="variant-picker" aria-label="Image variation" role="group">
    {variants.map(([value, label]) => <button className="chip" aria-pressed={variant === value} key={value} onClick={() => change(value)}>{label}</button>)}
  </div>
}

function Viewer({ item, variant, change, close }: {
  item: WardrobeItem; variant: Variant; change: (variant: Variant) => void; close: () => void
}) {
  const [zoom, setZoom] = useState<Zoom>(1)
  useEffect(() => {
    function zoomByKey(event: KeyboardEvent) {
      if (event.key !== '+' && event.key !== '-' && event.key !== '=') return
      const direction = event.key === '-' ? -1 : 1
      setZoom(current => zoomLevels[Math.min(zoomLevels.length - 1, Math.max(0, zoomLevels.indexOf(current) + direction))])
    }
    window.addEventListener('keydown', zoomByKey)
    return () => window.removeEventListener('keydown', zoomByKey)
  }, [])
  return <Dialog title={item.name} onClose={close} variant="viewer" closeLabel="Close image viewer">
    <div className="viewer-stage" data-zoomed={zoom > 1} tabIndex={0} aria-label="Zoomed photo">
      <PiecePhoto item={item} variant={variant} zoom={zoom} />
    </div>
    <div className="viewer-tools glass">
      <div className="chips" role="group" aria-label="Image zoom">
        {zoomLevels.map(level => <button className="chip" key={level} aria-pressed={level === zoom} onClick={() => setZoom(level)}>{level}×</button>)}
      </div>
      <VariantPicker variant={variant} change={change} />
    </div>
  </Dialog>
}

function DeleteDialog({ item, close }: { item: WardrobeItem; close: () => void }) {
  const { discard } = useArchive()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  return <Dialog title="Remove from Archive?" onClose={() => { if (!busy) close() }}>
    <div className="delete-body">
      <img src={item.thumbnail_image_url} alt="" />
      <p><strong>{item.name}</strong> will be permanently removed from your personal collection.</p>
      {problem && <Problem>{problem}</Problem>}
      <div className="dialog-actions">
        <button className="button secondary" disabled={busy} onClick={close}>Keep Piece</button>
        <button className="button danger" disabled={busy} onClick={async () => {
          setBusy(true)
          setProblem('')
          try {
            await archive.remove(item.id)
            discard(item.id)
            navigate('/home', { replace: true })
          } catch (error) { setProblem(message(error)) }
          finally { setBusy(false) }
        }}>{busy ? 'Removing…' : 'Remove'}</button>
      </div>
    </div>
  </Dialog>
}

function useItem() {
  const { id } = useParams()
  const state = useArchive()
  return { ...state, item: state.items.find(entry => entry.id === id) }
}

function ItemFeedback({ loading, problem, reload }: { loading: boolean; problem: string; reload: () => void }) {
  return <div className="frame page"><PageHeading title="Wardrobe Piece" />
    {loading ? <Skeleton /> : problem ? <Problem retry={reload}>{problem}</Problem> :
      <Empty title="Piece Not Found" description="This piece may have been removed from your wardrobe." link="/home" action="Browse Wardrobe" />}
  </div>
}

export function ItemDetail() {
  const { item, loading, problem, reload } = useItem()
  const [preferences] = usePreferences()
  const [override, setVariant] = useState<Variant>()
  const [overlay, setOverlay] = useState<'viewer' | 'delete' | null>(null)
  const variant = override ?? preferences.variant
  if (!item) return <ItemFeedback loading={loading} problem={problem} reload={() => { void reload() }} />
  const fields = [['Primary color', item.primary_color], ['Secondary colors', item.secondary_colors.join(', ')],
    ...detailFields.map(([key, label]) => [label, item[key]])].filter(([, value]) => value)
  const checkQuery = new URLSearchParams({ q: item.primary_color + ' ' + item.subcategory })
  return <div className="frame page">
    <Link to={'/category/' + item.category} className="text-button back-link"><ArrowLeft size={16} /> {collectionTitle(item.category)}</Link>
    <div className="item-layout">
      <section aria-label="Piece photos">
        <div className="item-image">
          <PiecePhoto item={item} variant={variant} onOpen={() => setOverlay('viewer')} />
          <VariantPicker variant={variant} change={setVariant} />
          <button className="button glass expand-photo" onClick={() => setOverlay('viewer')}><Expand size={16} /> Full View</button>
        </div>
        <div className="thumbnail-tray">{variants.map(([key, label]) => <button type="button" aria-label={'Show ' + label}
          aria-pressed={variant === key} key={key} onClick={() => setVariant(key)}><img src={imageUrl(item, key)} alt="" /></button>)}</div>
      </section>
      <section className="item-info">
        <div className="item-title">
          <div><Eyebrow>{collectionTitle(item.category)} · {item.subcategory}</Eyebrow><h1>{item.name}</h1></div>
          <Favorite item={item} />
        </div>
        {problem && <Problem retry={() => { void reload() }}>{problem}</Problem>}
        {item.description && <p className="item-description">{item.description}</p>}
        <dl className="metadata-list">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <Link className="button primary compare-action" to={'/shopping-check?' + checkQuery}><CircleCheck size={18} /> Find Similar in Wardrobe</Link>
        <div className="actions item-actions">
          <Link className="button secondary" to={'/item/' + item.id + '/edit'}><Pencil size={16} /> Edit Details</Link>
          <button className="button secondary remove-action" onClick={() => setOverlay('delete')}><Trash2 size={16} /> Remove</button>
        </div>
      </section>
    </div>
    {overlay === 'viewer' && <Viewer item={item} variant={variant} change={setVariant} close={() => setOverlay(null)} />}
    {overlay === 'delete' && <DeleteDialog item={item} close={() => setOverlay(null)} />}
  </div>
}

export function EditItem() {
  const { item, loading, problem, reload, upsert } = useItem()
  const navigate = useNavigate()
  const picker = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [failure, setFailure] = useState('')
  const [replacement, setReplacement] = useState<{ id: string; files: Media; preview: string }>()
  useEffect(() => () => {
    if (replacement) URL.revokeObjectURL(replacement.preview)
  }, [replacement])
  if (!item) return <ItemFeedback loading={loading} problem={problem} reload={() => { void reload() }} />
  const href = '/item/' + item.id
  return <div className="frame page form-page">
    <Link className="text-button back-link" to={href}><ArrowLeft size={16} /> Back to Piece</Link>
    <PageHeading title="Edit Clothing Item" label="Archive Editing" />
    <div className="form-layout">
      <div className="edit-photo">
        <img src={replacement?.preview ?? item.clean_image_url} alt={item.name} />
        <input type="file" className="visually-hidden" ref={picker} accept={imageAccept} aria-label="Replacement photo"
          onChange={async event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            setProcessing(true)
            setFailure('')
            try {
              const files = await processImage(file)
              if (replacement) await archive.cancel(replacement.id)
              setReplacement({ id: crypto.randomUUID(), files, preview: URL.createObjectURL(file) })
            } catch (error) { setFailure(message(error)) }
            finally { setProcessing(false) }
          }} />
        <button className="button secondary" disabled={busy || processing} onClick={() => picker.current?.click()}>
          {processing ? 'Processing Photo…' : 'Replace Photo'}
        </button>
      </div>
      <div>
        {failure && <Problem>{failure}</Problem>}
        <MetadataForm key={item.id} initial={toMetadata(item)} submitLabel={busy ? 'Saving…' : 'Save Changes'}
          busy={busy || processing} cancel={<Link className="button secondary" to={href}>Cancel</Link>} save={async metadata => {
            setBusy(true)
            setFailure('')
            try {
              const updated = replacement
                ? await archive.create(replacement.id, metadata, replacement.files, undefined, item.id)
                : await archive.update(item.id, { ...metadata, is_favorite: undefined })
              upsert(updated)
              navigate(href, { replace: true })
            } catch (error) { setFailure(message(error)) }
            finally { setBusy(false) }
          }} />
      </div>
    </div>
  </div>
}
