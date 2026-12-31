import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Camera as CameraIcon, ImagePlus, Plus, Scissors, Sparkles, Upload, X } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { categories } from '../../shared/categories'
import { useUploads } from '../app/UploadProvider'
import type { UploadTask } from '../app/UploadProvider'
import { MetadataForm } from '../components/MetadataForm'
import { Dialog, Empty, PageHeading, Problem } from '../components/ui'
import { metadataSchema } from '../lib/wardrobe'
import { imageAccept } from '../services/images'
import type { Metadata } from '../lib/wardrobe'
import type { SuggestedField } from '../services/recognition'
import { segmentationLabels, segmentationModelSize } from '../services/segmentation'
import type { GarmentTarget } from '../services/segmentation'

const stageLabels = {
  selected: 'Selected', processing: 'Processing photo', ready: 'Ready to archive',
  analyzing: 'Analyzing on device', uploading: 'Uploading', saved: 'Saved', failed: 'Failed', cancelled: 'Removing',
}

function QueueProgress({ task }: { task: UploadTask }) {
  const segmentationLoading = task.segmentationStatus === 'loading' && Boolean(task.originalMedia)
  return <div className="queue-progress">
    <p className="caption" role="status">{stageLabels[task.stage]}{task.stage === 'uploading' ? ' · ' + task.progress + '%' : ''}</p>
    {(task.stage === 'processing' || task.stage === 'analyzing' || task.stage === 'uploading') && <progress
      max={100} value={task.stage === 'uploading' ? task.progress : undefined} aria-label={stageLabels[task.stage]} />}
    {segmentationLoading && <progress max={100} value={task.segmentationProgress}
      aria-label="Downloading or running local background removal" />}
    {task.error && <Problem>{task.error}</Problem>}
    {task.recognitionError && <Problem>{task.recognitionError}</Problem>}
    {segmentationLoading && <p className="caption muted">Removing the background on this device…</p>}
    {task.segmentationStatus === 'cancelled' &&
      <p className="caption muted">The original will be used; the current local analysis may finish in the background.</p>}
    {task.segmentationError && <Problem>{task.segmentationError}</Problem>}
  </div>
}

function RecognitionPanel({ enabled, state, progress, onEnable }: {
  enabled: boolean
  state: 'idle' | 'loading' | 'ready' | 'error'
  progress: number
  onEnable: () => void
}) {
  return <section className="recognition-panel" aria-label="On-device image recognition">
    <div className="recognition-copy">
      <Sparkles size={18} strokeWidth={1.6} aria-hidden="true" />
      <div><strong>{enabled ? 'Private on-device suggestions' : 'Recognize garments on this device'}</strong>
        <p>{enabled
          ? state === 'loading' ? 'Loading the model or analyzing selected pieces. Photos stay on this device.'
            : state === 'error' ? 'Recognition could not finish. Retry when you are online; photos are never sent for analysis.'
              : state === 'ready' ? 'The model is ready. Photo analysis stays on this device.'
                : 'The model loads when a photo is selected. Photos are never sent for analysis.'
          : 'First use downloads a quantized model (~55 MiB) from Hugging Face. Only model files are downloaded; your photos stay on this device.'}</p>
      </div>
    </div>
    {enabled && state === 'loading' && <progress max={100} value={progress || undefined} aria-label="Loading recognition model" />}
    {!enabled && <button className="button secondary" type="button" onClick={onEnable}>Enable local recognition</button>}
  </section>
}

function SegmentationPanel({ enabled, state, warning, onEnable }: {
  enabled: boolean
  state: 'idle' | 'loading' | 'ready' | 'error'
  warning: string
  onEnable: () => void
}) {
  return <section className="recognition-panel segmentation-panel" aria-label="On-device garment background removal">
    <div className="recognition-copy">
      <Scissors size={18} strokeWidth={1.6} aria-hidden="true" />
      <div><strong>{enabled ? 'Garment cutouts on this device' : 'Create clean garment cutouts'}</strong>
        <p>{state === 'loading' ? 'Preparing the local model or processing a garment. The selected photo stays on this device.'
          : state === 'error' ? 'Background removal failed. Keep the original photo, or retry after checking the connection and available memory.'
            : state === 'ready' ? 'The local model is ready. Review every white-background cutout before saving.'
              : enabled ? 'The model downloads only when a photo is selected. Garment photos are never sent for analysis.'
                : `Optional first use downloads a ${segmentationModelSize} clothing model. Processing is local; photos are never sent for analysis. Hangers and flat-lay photos may be less reliable.`}</p>
      </div>
    </div>
    {!enabled && <button className="button secondary" type="button" onClick={onEnable}>Enable local cutouts</button>}
    {warning && <p className="caption muted" role="status">{warning}</p>}
  </section>
}

function ImageTreatmentReview({ task, onOriginal, onProcessed, onRegion, retry }: {
  task: UploadTask
  onOriginal: () => void
  onProcessed: () => void
  onRegion: (target: GarmentTarget) => void
  retry: () => void
}) {
  if (!task.preview || task.segmentationStatus === 'disabled') return null
  const regions = task.segmentationAreas?.flatMap((area, index) => area > 0
    ? [{ target: (index + 1) as GarmentTarget, area }] : []) ?? []
  const busy = task.stage !== 'ready'
  return <section className="segmentation-review" aria-label="Original and processed photos">
    <div className="segmentation-preview-grid">
      <figure><img src={task.preview} alt={`Original photo of ${task.file.name}`} loading="lazy" /><figcaption>Original</figcaption></figure>
      {task.processedPreview
        ? <figure><img src={task.processedPreview} alt={`White-background cutout of ${task.file.name}`} loading="lazy" /><figcaption>White background</figcaption></figure>
        : <figure className="segmentation-pending"><span>{task.segmentationStatus === 'loading'
          ? 'Processing on this device…' : task.segmentationStatus === 'cancelled'
            ? 'Using the original photo' : 'No clean cutout yet'}</span></figure>}
    </div>
    {task.segmentationStatus === 'loading' && <div className="actions segmentation-controls">
      <button type="button" className="button secondary" disabled={busy} onClick={onOriginal}>
        Keep original and continue
      </button>
    </div>}
    {task.segmentationStatus === 'suggested' && <div className="actions segmentation-controls">
      <button type="button" className={'button ' + (task.useProcessed ? 'primary' : 'secondary')}
        aria-pressed={task.useProcessed} disabled={busy} onClick={onProcessed}>Use white background</button>
      <button type="button" className={'button ' + (!task.useProcessed ? 'primary' : 'secondary')}
        aria-pressed={!task.useProcessed} disabled={busy} onClick={onOriginal}>Keep original</button>
    </div>}
    {regions.length > 1 && <label className="field segmentation-region">
      Detected clothing class
      <select aria-label="Detected clothing class" disabled={busy} value={task.segmentationTarget ?? ''}
        onChange={event => { if (event.target.value) onRegion(Number(event.target.value) as GarmentTarget) }}>
        {regions.map(({ target }) => <option key={target} value={target}>{segmentationLabels[target]}</option>)}
      </select>
    </label>}
    {task.segmentationStatus === 'failed' && <button className="button secondary" type="button"
      disabled={busy} onClick={retry}>Retry background removal</button>}
  </section>
}

export function AddClothes() {
  const {
    tasks, enqueue, save, discard, retryProcessing, retryRecognition, saving,
    recognitionEnabled, modelState, modelProgress, enableRecognition, author,
    segmentationEnabled, segmentationModelState, enableSegmentation,
    segmentationWarning, retrySegmentation, selectGarmentRegion, selectOriginalImage, selectProcessedImage,
  } = useUploads()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const activePage = useRef(false)
  useEffect(() => {
    activePage.current = true
    return () => { activePage.current = false }
  }, [])
  const active = tasks.filter(task => task.stage !== 'saved')
  const task = active.length === 1 ? active[0] : undefined
  function select(files: FileList | File[]) {
    const picks = Array.from(files)
    if (!picks.length) return
    const category = categories.find(entry => entry.slug === params.get('category'))
    enqueue(picks, category ? { category: category.slug } : {})
    if (picks.length + active.length > 1) navigate('/add/review')
  }
  async function openCamera() {
    camera.current?.click()
  }
  return <div className="frame page form-page">
    <PageHeading title="Catalog New Piece" label="Archive Intake">
      {active.length > 0 && <Link className="text-button" to="/add/review">Review Uploads <ArrowRight size={16} /></Link>}
    </PageHeading>
    <div className="upload-model-panels">
      <RecognitionPanel enabled={recognitionEnabled} state={modelState} progress={modelProgress} onEnable={() => { void enableRecognition() }} />
      <SegmentationPanel enabled={segmentationEnabled} state={segmentationModelState} warning={segmentationWarning}
        onEnable={() => { void enableSegmentation() }} />
    </div>
    <div className="form-layout">
      <div className={'upload-drop' + (dragging ? ' is-dragging' : '')} onDragOver={event => { event.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)} onDrop={event => {
          event.preventDefault()
          setDragging(false)
          select(event.dataTransfer.files)
        }}>
        <input ref={picker} type="file" multiple accept={imageAccept} className="visually-hidden" aria-label="Select photos"
          onChange={event => { if (event.target.files) select(event.target.files); event.target.value = '' }} />
        <input ref={camera} type="file" accept={imageAccept} capture="environment" className="visually-hidden" aria-label="Capture photo"
          onChange={event => { if (event.target.files) select(event.target.files); event.target.value = '' }} />
        {task?.preview ? <img className="upload-preview" src={task.useProcessed && task.processedPreview ? task.processedPreview : task.preview} alt={task.file.name} /> : <ImagePlus size={32} />}
        <h2>{task?.file.name ?? 'Drag or Select Garment Photos'}</h2>
        <p className="caption muted">Select one or more images, up to 20 MB each.</p>
        <div className="actions">
          <button className="button primary" type="button" onClick={() => picker.current?.click()}><Upload size={16} /> Select Photos</button>
          <button className="button secondary" type="button" onClick={() => { void openCamera() }}><CameraIcon size={16} /> Camera</button>
        </div>
      </div>
      {task ? <div>
        <QueueProgress task={task} />
        <ImageTreatmentReview task={task}
          onOriginal={() => selectOriginalImage(task.id)}
          onProcessed={() => selectProcessedImage(task.id)}
          onRegion={target => { void selectGarmentRegion(task.id, target) }}
          retry={() => { void retrySegmentation(task.id) }} />
        {task.recognition === 'failed' && <button className="button secondary retry-recognition" onClick={() => retryRecognition(task.id)}>
          Retry image suggestions
        </button>}
        {task.media && task.stage === 'ready' ? <MetadataForm key={task.id} initial={task.metadata}
          suggestedFields={task.suggestedFields}
          onDraftChange={(metadata, fields) => author(task.id, metadata, fields)}
          save={async metadata => {
          const [id] = await save([{ id: task.id, metadata }])
          if (id && activePage.current) navigate('/item/' + id)
        }} busy={saving}
        submitLabel={saving ? 'Archiving…' : task.segmentationStatus === 'loading' ? 'Archive Original'
          : task.attempted ? 'Retry Upload' : 'Archive Piece'}
        cancel={<button type="button" className="button secondary" disabled={saving} onClick={() => { void discard(task.id) }}>Remove Photo</button>} />
        : task.stage === 'failed' && <div className="actions">
          {task.preview && <button className="button secondary" onClick={() => retryProcessing(task.id)}>Retry Processing</button>}
          <button className="button secondary" onClick={() => { void discard(task.id) }}>Remove Photo</button>
        </div>}
      </div> : active.length ? <Empty symbol="camera" title="Review Selected Photos" description="Review the details for each piece before saving."
        link="/add/review" action="Review Uploads" /> : <Empty symbol="camera" title="No Images Selected"
        description="Add a photo to enter its wardrobe details." />}
    </div>
  </div>
}

export function BulkReview() {
  const {
    tasks, enqueue, save, discard, retryProcessing, retryRecognition, saving, author, batchEdit,
    recognitionEnabled, modelState, modelProgress, enableRecognition,
    segmentationEnabled, segmentationModelState, enableSegmentation,
    segmentationWarning, retrySegmentation, selectGarmentRegion, selectOriginalImage, selectProcessedImage,
  } = useUploads()
  const [editing, setEditing] = useState<UploadTask>()
  const [batchOpen, setBatchOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const eligible = tasks.filter(task => task.media && ['ready', 'failed'].includes(task.stage))
  const editable = tasks.filter(task => task.media && ['ready', 'failed'].includes(task.stage))
  const complete = tasks.filter(task => task.stage === 'saved').length
  const edited = tasks.find(task => task.id === editing?.id)
  const allSelected = editable.length > 0 && editable.every(task => selected.includes(task.id))
  function batchSave(changes: Partial<Metadata>) {
    if (selected.length) batchEdit(selected, changes)
    setSelected([])
    setBatchOpen(false)
  }
  function submit() {
    const jobs = eligible.flatMap(task => {
      const result = metadataSchema.safeParse(task.metadata)
      return result.success ? [{ id: task.id, metadata: result.data }] : []
    })
    if (jobs.length !== eligible.length) setNotice('Add details for each remaining piece. Pieces with complete details can save now.')
    else setNotice('')
    void save(jobs)
  }
  return <div className="frame page">
    <Link className="text-button back-link" to="/add"><ArrowLeft size={16} /> Back to Upload</Link>
    <div className="upload-model-panels">
      <RecognitionPanel enabled={recognitionEnabled} state={modelState} progress={modelProgress} onEnable={() => { void enableRecognition() }} />
      <SegmentationPanel enabled={segmentationEnabled} state={segmentationModelState} warning={segmentationWarning}
        onEnable={() => { void enableSegmentation() }} />
    </div>
    <PageHeading title="Bulk Upload Review" label="Archive Intake">
      <div className="actions">
        <input type="file" ref={input} className="visually-hidden" multiple accept={imageAccept} aria-label="Add more photos"
          onChange={event => {
            if (event.target.files) enqueue(Array.from(event.target.files))
            event.target.value = ''
          }} />
        <button className="button secondary" onClick={() => input.current?.click()}><Plus size={16} /> Add Photos</button>
        <button className="button secondary" disabled={!selected.length} onClick={() => setBatchOpen(true)}>
          Edit Selected{selected.length ? ' · ' + selected.length : ''}
        </button>
        <button className="button primary" disabled={!eligible.length || saving} onClick={submit}>{saving ? 'Saving…' : 'Save Ready Pieces'}</button>
      </div>
      {eligible.some(task => task.segmentationStatus === 'loading') &&
        <p className="caption muted">Pieces still being processed save with their original photos.</p>}
    </PageHeading>
    {notice && <Problem>{notice}</Problem>}
    {complete > 0 && <div className="collection-tools">
      <p role="status">{complete} {complete === 1 ? 'piece' : 'pieces'} saved</p>
      <Link className="text-button" to="/home">View Collection <ArrowRight size={16} /></Link>
    </div>}
    {editable.length > 1 && <label className="select-all-uploads">
      <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? [] : editable.map(task => task.id))} />
      Select all ready pieces
    </label>}
    {!tasks.length ? <Empty symbol="camera" title="No Images Selected" description="Select photos to build an upload queue."
      link="/add" action="Select Photos" /> : <div className="queue-grid">
      {tasks.map(task => <article className="queue-card" key={task.id}>
        <div className="queue-image">
          {task.preview ? <img src={task.useProcessed && task.processedPreview ? task.processedPreview : task.preview} alt="" loading="lazy" /> : <ImagePlus size={24} />}
          {task.media && ['ready', 'failed'].includes(task.stage) && <label className="queue-select">
            <input type="checkbox" aria-label={'Select ' + (task.metadata.name || task.file.name)}
              checked={selected.includes(task.id)} onChange={() => setSelected(current => current.includes(task.id)
                ? current.filter(id => id !== task.id) : [...current, task.id])} />
          </label>}
        </div>
        <div className="queue-info">
          <h2>{task.metadata.name || task.file.name}</h2>
          {(task.metadata.category || task.metadata.primary_color) && <p className="caption muted">
            {[categories.find(category => category.slug === task.metadata.category)?.name, task.metadata.subcategory, task.metadata.primary_color]
              .filter(Boolean).join(' · ')}
          </p>}
          <QueueProgress task={task} />
          <div className="actions">
            {task.media && ['ready', 'failed'].includes(task.stage) && <button className="button secondary" onClick={() => setEditing(task)}>Review & Edit</button>}
            {task.recognition === 'failed' && <button className="button secondary" onClick={() => retryRecognition(task.id)}>Retry Suggestions</button>}
            {task.stage === 'failed' && task.attempted && <button className="button secondary" onClick={() => {
              if (!metadataSchema.safeParse(task.metadata).success) setEditing(task)
              else void save([{ id: task.id, metadata: task.metadata }])
            }}>Retry Upload</button>}
            {task.stage === 'failed' && !task.media && task.preview && <button className="button secondary"
              onClick={() => retryProcessing(task.id)}>Retry Processing</button>}
            {task.stage !== 'uploading' && task.stage !== 'cancelled' && task.stage !== 'saved' &&
              <button className="icon-button" aria-label={'Remove ' + task.file.name} onClick={() => { void discard(task.id) }}><X size={18} /></button>}
            {task.stage === 'saved' && <Link className="text-button" to={'/item/' + task.id}>View Piece <ArrowRight size={16} /></Link>}
          </div>
        </div>
      </article>)}
    </div>}
    {edited && <Dialog title="Piece Details" onClose={() => setEditing(undefined)}>
      <ImageTreatmentReview task={edited}
        onOriginal={() => selectOriginalImage(edited.id)}
        onProcessed={() => selectProcessedImage(edited.id)}
        onRegion={target => { void selectGarmentRegion(edited.id, target) }}
        retry={() => { void retrySegmentation(edited.id) }} />
      <MetadataForm initial={edited.metadata} suggestedFields={edited.suggestedFields}
        onDraftChange={(metadata, fields) => author(edited.id, metadata, fields)}
        submitLabel="Save Details" save={metadata => {
        author(edited.id, metadata, Object.keys(metadata) as SuggestedField[])
        setEditing(undefined)
      }} />
    </Dialog>}
    {batchOpen && <BatchEditDialog count={selected.length} close={() => setBatchOpen(false)} apply={batchSave} />}
  </div>
}

function BatchEditDialog({ count, close, apply }: {
  count: number; close: () => void; apply: (changes: Partial<Metadata>) => void
}) {
  const [category, setCategory] = useState('')
  const [subcategory, setSubcategory] = useState('')
  const [primaryColor, setPrimaryColor] = useState('')
  const [secondaryColors, setSecondaryColors] = useState('')
  const [pattern, setPattern] = useState('')
  const [style, setStyle] = useState('')
  const [material, setMaterial] = useState('')
  const [occasion, setOccasion] = useState('')
  const [season, setSeason] = useState('')
  const options = categories.find(entry => entry.slug === category)?.subcategories ?? []
  return <Dialog title={`Edit ${count} selected pieces`} onClose={close}>
    <div className="batch-edit-form">
      <p className="caption muted">Only the fields you set will change. Image suggestions and other details stay as they are.</p>
      <label className="field">Category<select value={category} onChange={event => {
        setCategory(event.target.value)
        setSubcategory('')
      }}>
        <option value="">Keep each category</option>
        {categories.map(entry => <option key={entry.slug} value={entry.slug}>{entry.name}</option>)}
      </select></label>
      <label className="field">Subcategory<select value={subcategory} disabled={!category} onChange={event => setSubcategory(event.target.value)}>
        <option value="">Keep each subcategory</option>
        {options.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label className="field">Primary color<input value={primaryColor} placeholder="Leave unchanged" onChange={event => setPrimaryColor(event.target.value)} /></label>
      <label className="field">Secondary colors<input value={secondaryColors} placeholder="Leave unchanged" onChange={event => setSecondaryColors(event.target.value)} /></label>
      <label className="field">Pattern<input value={pattern} placeholder="Leave unchanged" onChange={event => setPattern(event.target.value)} /></label>
      <label className="field">Style<input value={style} placeholder="Leave unchanged" onChange={event => setStyle(event.target.value)} /></label>
      <label className="field">Material<input value={material} placeholder="Leave unchanged" onChange={event => setMaterial(event.target.value)} /></label>
      <label className="field">Occasion<input value={occasion} placeholder="Leave unchanged" onChange={event => setOccasion(event.target.value)} /></label>
      <label className="field">Season<input value={season} placeholder="Leave unchanged" onChange={event => setSeason(event.target.value)} /></label>
      <div className="actions form-actions">
        <button className="button secondary" onClick={close}>Cancel</button>
        <button className="button primary" disabled={Boolean(category && !subcategory)} onClick={() => {
          const changes: Partial<Metadata> = {}
          if (category && subcategory) Object.assign(changes, { category, subcategory })
          if (primaryColor.trim()) changes.primary_color = primaryColor.trim()
          if (secondaryColors.trim()) changes.secondary_colors = secondaryColors.split(',').map(color => color.trim()).filter(Boolean)
          if (pattern.trim()) changes.pattern = pattern.trim()
          if (style.trim()) changes.style = style.trim()
          if (material.trim()) changes.material = material.trim()
          if (occasion.trim()) changes.occasion = occasion.trim()
          if (season.trim()) changes.season = season.trim()
          apply(changes)
        }}>Apply to {count} pieces</button>
      </div>
    </div>
  </Dialog>
}
