import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Camera as CameraIcon, ImagePlus, Plus, Upload, X } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { categories } from '../../shared/categories'
import { useUploads } from '../app/UploadProvider'
import type { UploadTask } from '../app/UploadProvider'
import { MetadataForm } from '../components/MetadataForm'
import { Dialog, Empty, PageHeading, Problem } from '../components/ui'
import { metadataSchema } from '../lib/wardrobe'
import { imageAccept } from '../services/images'

const stageLabels = {
  selected: 'Selected', processing: 'Processing photo', ready: 'Ready to archive',
  uploading: 'Uploading', saved: 'Saved', failed: 'Failed', cancelled: 'Removing',
}

function QueueProgress({ task }: { task: UploadTask }) {
  return <div className="queue-progress">
    <p className="caption" role="status">{stageLabels[task.stage]}{task.stage === 'uploading' ? ' · ' + task.progress + '%' : ''}</p>
    {(task.stage === 'processing' || task.stage === 'uploading') && <progress
      max={100} value={task.stage === 'uploading' ? task.progress : undefined} aria-label={stageLabels[task.stage]} />}
    {task.error && <Problem>{task.error}</Problem>}
  </div>
}

export function AddClothes() {
  const { tasks, enqueue, save, discard, retryProcessing, saving } = useUploads()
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
        {task?.preview ? <img className="upload-preview" src={task.preview} alt={task.file.name} /> : <ImagePlus size={32} />}
        <h2>{task?.file.name ?? 'Drag or Select Garment Photos'}</h2>
        <p className="caption muted">Select one or more images, up to 20 MB each.</p>
        <div className="actions">
          <button className="button primary" type="button" onClick={() => picker.current?.click()}><Upload size={16} /> Select Photos</button>
          <button className="button secondary" type="button" onClick={() => { void openCamera() }}><CameraIcon size={16} /> Camera</button>
        </div>
      </div>
      {task ? <div>
        <QueueProgress task={task} />
        {task.media ? <MetadataForm key={task.id} initial={task.metadata} save={async metadata => {
          const [id] = await save([{ id: task.id, metadata }])
          if (id && activePage.current) navigate('/item/' + id)
        }} busy={saving || task.stage === 'cancelled'} submitLabel={saving ? 'Archiving…' : task.attempted ? 'Retry Upload' : 'Archive Piece'}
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
  const { tasks, enqueue, save, discard, retryProcessing, saving, author } = useUploads()
  const [editing, setEditing] = useState<UploadTask>()
  const [notice, setNotice] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const eligible = tasks.filter(task => task.media && ['ready', 'failed'].includes(task.stage))
  const complete = tasks.filter(task => task.stage === 'saved').length
  const edited = tasks.find(task => task.id === editing?.id)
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
    <PageHeading title="Bulk Upload Review" label="Archive Intake">
      <div className="actions">
        <input type="file" ref={input} className="visually-hidden" multiple accept={imageAccept} aria-label="Add more photos"
          onChange={event => {
            if (event.target.files) enqueue(Array.from(event.target.files))
            event.target.value = ''
          }} />
        <button className="button secondary" onClick={() => input.current?.click()}><Plus size={16} /> Add Photos</button>
        <button className="button primary" disabled={!eligible.length || saving} onClick={submit}>{saving ? 'Saving…' : 'Save Ready Pieces'}</button>
      </div>
    </PageHeading>
    {notice && <Problem>{notice}</Problem>}
    {complete > 0 && <div className="collection-tools">
      <p role="status">{complete} {complete === 1 ? 'piece' : 'pieces'} saved</p>
      <Link className="text-button" to="/home">View Collection <ArrowRight size={16} /></Link>
    </div>}
    {!tasks.length ? <Empty symbol="camera" title="No Images Selected" description="Select photos to build an upload queue."
      link="/add" action="Select Photos" /> : <div className="queue-grid">
      {tasks.map(task => <article className="queue-card" key={task.id}>
        <div className="queue-image">{task.preview ? <img src={task.preview} alt="" /> : <ImagePlus size={24} />}</div>
        <div className="queue-info">
          <h2>{task.metadata.name || task.file.name}</h2>
          <QueueProgress task={task} />
          <div className="actions">
            {task.media && ['ready', 'failed'].includes(task.stage) && <button className="button secondary" onClick={() => setEditing(task)}>Edit Details</button>}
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
      <MetadataForm initial={edited.metadata} submitLabel="Save Details" save={metadata => {
        author(edited.id, metadata)
        setEditing(undefined)
      }} />
    </Dialog>}
  </div>
}
