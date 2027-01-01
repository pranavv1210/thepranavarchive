import { useRef, useState } from 'react'
import { Archive, Download, LockKeyhole, LogOut, Upload } from 'lucide-react'
import { useAuth } from '../app/AuthProvider'
import { message, useArchive } from '../app/ArchiveProvider'
import { usePreferences } from '../app/preferences'
import { Eyebrow, PageHeading, Problem } from '../components/ui'
import { metadataSchema, sortChoices } from '../lib/wardrobe'
import type { Sensitivity, Sort, Variant } from '../lib/wardrobe'
import { archive, cloudMode, localMode } from '../services/archive'
import { createArchiveBackup, createCatalogExport, downloadBackup, readArchiveBackup, wardrobeBackupSources } from '../services/backup'

export function Settings() {
  const { items, loading, problem, reload, upsert } = useArchive()
  const { signOut } = useAuth()
  const [preferences, change] = usePreferences()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const today = () => new Date().toISOString().slice(0, 10)

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    setStatus('')
    try { await work() } catch (failure) { setError(message(failure)) }
    finally { setBusy(false) }
  }

  return <div className="frame page settings-page">
    <div className="settings-intro"><PageHeading title="Archive Utilities" label="Private Preferences" /></div>
    <section className="settings-summary">
      <LockKeyhole size={24} /><div><Eyebrow>Private Collection</Eyebrow><h2>Pranav’s Personal Wardrobe</h2>
        <p>{cloudMode ? 'Private cloud storage' : localMode ? 'Local browser storage · Not synchronized' : 'Private archive'}
          {' · '}{items.length} {items.length === 1 ? 'piece' : 'pieces'}</p></div>
    </section>
    {problem && <Problem retry={() => { void reload() }}>{problem}</Problem>}
    <section className="settings-section" aria-label="Wardrobe preferences">
      <label className="settings-row"><span><strong>Default Image Presentation</strong><small>Choose which photo opens on item pages.</small></span>
        <select value={preferences.variant} onChange={event => change({ variant: event.target.value as Variant })}>
          <option value="catalog">Clean Studio</option><option value="original">Original</option>
        </select></label>
      <label className="settings-row"><span><strong>Default Sorting Standard</strong><small>Set your starting collection order.</small></span>
        <select value={preferences.sort} onChange={event => change({ sort: event.target.value as Sort })}>
          {sortChoices.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      <label className="settings-row"><span><strong>Shopping Check Sensitivity</strong><small>Set how broadly to match similar pieces.</small></span>
        <select value={preferences.sensitivity} onChange={event => change({ sensitivity: event.target.value as Sensitivity })}>
          <option value="strict">Exact only</option><option value="balanced">Balanced</option><option value="broad">Broad</option>
        </select></label>
    </section>
    <section className="settings-section" aria-label="Archive files">
      <div className="settings-row"><div><strong>Archive Backup</strong><small>Download wardrobe metadata and all photo variants as a ZIP.</small></div>
        <button className="button secondary settings-action" disabled={busy || loading || Boolean(problem)} onClick={() => {
          void run(async () => {
            const backup = await createArchiveBackup(wardrobeBackupSources(items))
            downloadBackup(backup, 'pranav-archive-backup-' + today() + '.zip')
            setStatus('Backup downloaded.')
          })
        }}><Archive size={16} /> Back Up Now</button></div>
      <div className="settings-row"><div><strong>Export Catalog</strong><small>Download a JSON list of your pieces and details.</small></div>
        <button className="button secondary settings-action" disabled={busy || loading || Boolean(problem)} onClick={() => {
          void run(async () => {
            downloadBackup(createCatalogExport(wardrobeBackupSources(items)), 'pranav-archive-catalog-' + today() + '.json')
            setStatus('Catalog exported.')
          })
        }}><Download size={16} /> Export Catalog</button></div>
      <div className="settings-row"><div><strong>Restore Archive</strong><small>Add pieces from a backup. Existing pieces are kept.</small></div>
        <input className="visually-hidden" type="file" accept=".zip,application/zip" aria-label="Backup ZIP" ref={input}
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            void run(async () => {
              const records = await readArchiveBackup(file, value => metadataSchema.parse(value))
              const existing = new Set(items.map(item => item.id))
              let restored = 0
              let skipped = 0
              let failures = 0
              for (const record of records) {
                if (existing.has(record.id)) { skipped++; continue }
                try {
                  upsert(await archive.create(record.id, record.metadata, record.files))
                  restored++
                } catch {
                  failures++
                }
              }
              setStatus(restored + ' restored · ' + skipped + ' already present')
              if (failures) setError(failures + ' could not be restored. Retry using the same backup.')
            })
          }} />
        <button className="button secondary settings-action" disabled={busy || loading || Boolean(problem)} onClick={() => input.current?.click()}>
          <Upload size={16} /> Restore
        </button>
      </div>
    </section>
    {busy && <p className="settings-status" role="status">Working on your archive…</p>}
    {status && <p className="settings-status" role="status">{status}</p>}
    {error && <Problem>{error}</Problem>}
    <section className="settings-about">
      <div><h2>About The Pranav Archive</h2><p>Your wardrobe. Your collection. Your signature.</p></div>
      {cloudMode && <button className="button secondary" disabled={busy} onClick={() => { void run(signOut) }}>
        <LogOut size={16} /> Sign Out
      </button>}
    </section>
  </div>
}
