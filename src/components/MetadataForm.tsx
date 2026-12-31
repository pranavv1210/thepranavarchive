import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import type { ReactNode } from 'react'
import { categories } from '../../shared/categories'
import { detailFields, metadataSchema } from '../lib/wardrobe'
import type { Metadata } from '../lib/wardrobe'

export function MetadataForm({ initial, save, busy, submitLabel, cancel, children }: {
  initial: Metadata; save: (metadata: Metadata) => void | Promise<void>
  busy?: boolean; submitLabel: string; cancel?: ReactNode; children?: ReactNode
}) {
  const { register, control, setValue, handleSubmit, formState: { errors } } = useForm<Metadata>({
    defaultValues: initial, resolver: zodResolver(metadataSchema),
  })
  const category = useWatch({ control, name: 'category' })
  const subcategories = categories.find(entry => entry.slug === category)?.subcategories ?? []
  const colors = useWatch({ control, name: 'secondary_colors' })
  const registration = register('category')
  return <form className="metadata-form" onSubmit={handleSubmit(save)} noValidate>
    <fieldset disabled={busy}>
      <label className="field full">Name<input autoComplete="off" maxLength={120} required
        aria-invalid={Boolean(errors.name)} {...register('name')} />
        {errors.name && <span role="alert">{errors.name.message}</span>}</label>
      <label className="field">Category<select required aria-invalid={Boolean(errors.category)}
        {...registration} onChange={event => {
          void registration.onChange(event)
          setValue('subcategory', '')
        }}>
        <option value="">Choose category</option>
        {categories.map(entry => <option value={entry.slug} key={entry.slug}>{entry.name}</option>)}
      </select>{errors.category && <span role="alert">{errors.category.message}</span>}</label>
      <label className="field">Subcategory<select required aria-invalid={Boolean(errors.subcategory)} {...register('subcategory')}>
        <option value="">Choose subcategory</option>{subcategories.map(name => <option key={name}>{name}</option>)}
      </select>{errors.subcategory && <span role="alert">{errors.subcategory.message}</span>}</label>
      <label className="field">Primary color<input maxLength={80} required aria-invalid={Boolean(errors.primary_color)}
        {...register('primary_color')} />{errors.primary_color && <span role="alert">{errors.primary_color.message}</span>}</label>
      <label className="field">Secondary colors<input defaultValue={colors.join(', ')} placeholder="Separate colors with commas"
        onChange={event => setValue('secondary_colors', event.target.value.split(',').map(color => color.trim()).filter(Boolean))} />
        {errors.secondary_colors && <span role="alert">Enter up to ten colors of 80 characters each.</span>}</label>
      {detailFields.map(([key, label]) => <label className="field" key={key}>{label}<input maxLength={120} {...register(key)} /></label>)}
      <label className="field full">Description<textarea rows={3} maxLength={2000} {...register('description')} /></label>
      {children}
      <div className="actions form-actions full">{cancel}<button className="button primary" type="submit">{submitLabel}</button></div>
    </fieldset>
  </form>
}
