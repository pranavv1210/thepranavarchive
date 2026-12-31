import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef } from 'react'
import { useForm, useFormState, useWatch } from 'react-hook-form'
import type { ReactNode } from 'react'
import { categories } from '../../shared/categories'
import { detailFields, metadataSchema } from '../lib/wardrobe'
import type { Metadata } from '../lib/wardrobe'
import type { SuggestedField } from '../services/recognition'

export function MetadataForm({ initial, save, busy, submitDisabled, submitLabel, cancel, children, suggestedFields = [], onDraftChange }: {
  initial: Metadata; save: (metadata: Metadata) => void | Promise<void>
  busy?: boolean; submitDisabled?: boolean; submitLabel: string; cancel?: ReactNode; children?: ReactNode
  suggestedFields?: readonly SuggestedField[]
  onDraftChange?: (metadata: Metadata, fields: SuggestedField[]) => void
}) {
  const { register, control, setValue, reset, handleSubmit, formState: { errors } } = useForm<Metadata>({
    defaultValues: initial, resolver: zodResolver(metadataSchema),
  })
  const { dirtyFields } = useFormState({ control })
  const draft = useWatch({ control })
  const previousDraft = useRef('')
  useEffect(() => {
    reset(initial, { keepDirtyValues: true })
  }, [initial, reset])
  useEffect(() => {
    const currentDraft = JSON.stringify([draft, dirtyFields])
    if (previousDraft.current === currentDraft) return
    previousDraft.current = currentDraft
    const fields = Object.keys(dirtyFields) as SuggestedField[]
    if (fields.length) onDraftChange?.(draft as Metadata, fields)
  }, [dirtyFields, draft, onDraftChange])
  const category = useWatch({ control, name: 'category' })
  const subcategories = categories.find(entry => entry.slug === category)?.subcategories ?? []
  const colors = useWatch({ control, name: 'secondary_colors' })
  const registration = register('category')
  const suggestionDescription = (field: SuggestedField) =>
    suggestedFields.includes(field) ? 'Suggested from the photo. Confirm or edit this value.' : undefined
  return <form className="metadata-form" onSubmit={handleSubmit(save)} noValidate>
    <fieldset disabled={busy}>
      <label className="field full">Name{suggestedFields.includes('name') && <span className="field-suggestion" aria-hidden="true">AI suggestion · confirm</span>}
        <input autoComplete="off" maxLength={120} required
        aria-label="Name" aria-description={suggestionDescription('name')}
        aria-invalid={Boolean(errors.name)} {...register('name')} />
        {errors.name && <span role="alert">{errors.name.message}</span>}</label>
      <label className="field">Category{suggestedFields.includes('category') && <span className="field-suggestion" aria-hidden="true">AI suggestion · confirm</span>}
        <select required aria-invalid={Boolean(errors.category)}
        aria-label="Category" aria-description={suggestionDescription('category')}
        {...registration} onChange={event => {
          void registration.onChange(event)
          setValue('subcategory', '', { shouldDirty: true })
        }}>
        <option value="">Choose category</option>
        {categories.map(entry => <option value={entry.slug} key={entry.slug}>{entry.name}</option>)}
      </select>{errors.category && <span role="alert">{errors.category.message}</span>}</label>
      <label className="field">Subcategory{suggestedFields.includes('subcategory') && <span className="field-suggestion" aria-hidden="true">AI suggestion · confirm</span>}
        <select required aria-label="Subcategory" aria-description={suggestionDescription('subcategory')}
        aria-invalid={Boolean(errors.subcategory)} {...register('subcategory')}>
        <option value="">Choose subcategory</option>{subcategories.map(name => <option key={name}>{name}</option>)}
      </select>{errors.subcategory && <span role="alert">{errors.subcategory.message}</span>}</label>
      <label className="field">Primary color{suggestedFields.includes('primary_color') && <span className="field-suggestion" aria-hidden="true">Color suggestion · confirm</span>}
        <input maxLength={80} required aria-label="Primary color" aria-description={suggestionDescription('primary_color')}
        aria-invalid={Boolean(errors.primary_color)}
        {...register('primary_color')} />{errors.primary_color && <span role="alert">{errors.primary_color.message}</span>}</label>
      <label className="field">Secondary colors{suggestedFields.includes('secondary_colors') && <span className="field-suggestion" aria-hidden="true">Color suggestion · confirm</span>}
        <input defaultValue={colors.join(', ')} placeholder="Separate colors with commas"
        aria-label="Secondary colors" aria-description={suggestionDescription('secondary_colors')}
        onChange={event => setValue('secondary_colors', event.target.value.split(',').map(color => color.trim()).filter(Boolean), { shouldDirty: true })} />
        {errors.secondary_colors && <span role="alert">Enter up to ten colors of 80 characters each.</span>}</label>
      {detailFields.map(([key, label]) => <label className="field" key={key}>{label}
        {suggestedFields.includes(key) && <span className="field-suggestion" aria-hidden="true">AI suggestion · confirm</span>}
        <input maxLength={120} aria-label={label} aria-description={suggestionDescription(key)} {...register(key)} /></label>)}
      <label className="field full">Description<textarea rows={3} maxLength={2000} {...register('description')} /></label>
      {children}
      <div className="actions form-actions full">{cancel}<button className="button primary" type="submit"
        disabled={busy || submitDisabled}>{submitLabel}</button></div>
    </fieldset>
  </form>
}
