import { z } from 'zod'
import { categories } from '../../shared/categories'

const required = (max: number) => z.string().trim().min(1, 'Required').max(max)
const optional = (max: number) => z.string().trim().max(max)

export const detailFields = [
  ['brand', 'Brand'], ['pattern', 'Pattern'], ['fit', 'Fit'], ['style', 'Style'],
  ['occasion', 'Occasion'], ['season', 'Season'], ['material', 'Material'],
] as const

export const metadataSchema = z.object({
  name: required(120),
  category: required(80),
  subcategory: required(120),
  primary_color: required(80),
  secondary_colors: z.array(required(80)).max(10),
  brand: optional(120),
  pattern: optional(120),
  fit: optional(120),
  style: optional(120),
  occasion: optional(120),
  season: optional(120),
  material: optional(120),
  description: optional(2000),
  is_favorite: z.boolean(),
}).refine(
  ({ category, subcategory }) => categories.some(entry =>
    entry.slug === category && entry.subcategories.includes(subcategory)),
  { path: ['subcategory'], message: 'Choose a subcategory for this category.' },
)

export type Metadata = z.infer<typeof metadataSchema>
type OptionalField = typeof detailFields[number][0] | 'description'

export interface WardrobeItem extends Omit<Metadata, OptionalField>, Record<OptionalField, string | null> {
  id: string
  created_at: string
  updated_at: string
  original_image_url: string
  clean_image_url: string
  thumbnail_image_url: string
}

export const emptyMetadata: Metadata = {
  name: '', category: '', subcategory: '', primary_color: '', secondary_colors: [],
  brand: '', pattern: '', fit: '', style: '', occasion: '', season: '', material: '',
  description: '', is_favorite: false,
}

export function toMetadata(item: WardrobeItem): Metadata {
  const { name, category, subcategory, primary_color, secondary_colors, is_favorite } = item
  return {
    name, category, subcategory, primary_color, secondary_colors, is_favorite,
    brand: item.brand ?? '', pattern: item.pattern ?? '', fit: item.fit ?? '',
    style: item.style ?? '', occasion: item.occasion ?? '', season: item.season ?? '',
    material: item.material ?? '', description: item.description ?? '',
  }
}

export type Media = Record<'original' | 'catalog' | 'thumbnail', Blob>
export type Variant = 'catalog' | 'original'

export const sortChoices = [
  ['newest', 'Recently Added'], ['oldest', 'Oldest Added'], ['name-asc', 'Alphabetical (A–Z)'],
  ['name-desc', 'Alphabetical (Z–A)'], ['brand', 'Brand (A–Z)'], ['color', 'Color Family'],
] as const
export type Sort = typeof sortChoices[number][0]

export const filterFields = [
  ['category', 'Category'], ['subcategory', 'Subcategory'], ['primary_color', 'Color family'], ...detailFields,
] as const
export type FilterField = typeof filterFields[number][0]
export type Filters = Partial<Record<FilterField, string>>

export const collectionTitles: Record<string, string> = {
  tops: 'Shirts & Polos', bottoms: 'Trousers & Denim', outerwear: 'Outerwear & Blazers',
  footwear: 'Footwear', accessories: 'Watches & Eyewear', 'other-clothing': 'Other Clothing',
}

export function collectionTitle(slug: string) {
  return collectionTitles[slug] ?? categories.find(category => category.slug === slug)?.name ?? slug
}

export const normalize = (value: string) =>
  value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

function searchable(item: WardrobeItem) {
  return [
    item.name, item.category, collectionTitle(item.category), item.subcategory, item.primary_color,
    ...item.secondary_colors, ...detailFields.map(([key]) => item[key]), item.description,
  ].filter(Boolean).join(' ')
}

function matchesWord(word: string, content: string) {
  const stem = word.length > 3 ? word.replace(/s$/, '') : word
  return content.split(' ').some(token => token.startsWith(stem))
}

export function selectItems(items: WardrobeItem[], query: string, filters: Filters, sort: Sort) {
  const words = normalize(query).split(' ').filter(Boolean)
  return items.filter(item => {
    const isFiltered = Object.entries(filters).some(([key, value]) => {
      if (!value) return false
      const field = key as FilterField
      const choices = field === 'primary_color' ? [item.primary_color, ...item.secondary_colors] : [item[field]]
      return !choices.some(choice => normalize(choice ?? '') === normalize(value))
    })
    return !isFiltered && (!words.length || words.every(word => matchesWord(word, normalize(searchable(item)))))
  }).sort((a, b) => {
    switch (sort) {
      case 'oldest': return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
      case 'name-asc': return a.name.localeCompare(b.name)
      case 'name-desc': return b.name.localeCompare(a.name)
      case 'brand': return (a.brand ?? '').localeCompare(b.brand ?? '') || a.name.localeCompare(b.name)
      case 'color': return a.primary_color.localeCompare(b.primary_color) || a.name.localeCompare(b.name)
      default: return b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)
    }
  })
}

const shades = [
  ['navy', 'blue', 'midnight', 'indigo', 'cobalt', 'denim', 'azure', 'sapphire'],
  ['white', 'cream', 'ivory', 'porcelain', 'ecru', 'off white'],
  ['brown', 'beige', 'tan', 'sand', 'camel', 'espresso', 'chocolate', 'taupe'],
  ['black', 'obsidian', 'jet', 'onyx'],
  ['grey', 'gray', 'silver', 'charcoal', 'graphite', 'slate'],
  ['green', 'olive', 'khaki', 'sage', 'forest', 'emerald'],
  ['red', 'maroon', 'burgundy', 'wine', 'crimson'],
]
const families = (value: string) => shades.flatMap((family, index) =>
  family.some(color => (' ' + normalize(value) + ' ').includes(' ' + color + ' ')) ? [index] : [],
)
export type Sensitivity = 'strict' | 'balanced' | 'broad'

export function shoppingMatches(items: WardrobeItem[], query: string, filters: Filters, sensitivity: Sensitivity) {
  const words = normalize(query).split(' ').filter(word => word && !['a', 'an', 'the', 'in', 'with'].includes(word))
  const requestedFamilies = families(filters.primary_color || query)
  const selected = selectItems(items, '', { ...filters, primary_color: undefined }, 'newest')
  return selected.flatMap(item => {
    const content = normalize(searchable(item))
    const direct = words.filter(word => matchesWord(word, content))
    const directDescriptors = direct.filter(word => !families(word).length)
    const colors = [item.primary_color, ...item.secondary_colors]
    const hasRelated = colors.some(color => families(color).some(family => requestedFamilies.includes(family)))
    const sameColor = !filters.primary_color || colors.some(color => normalize(color) === normalize(filters.primary_color ?? ''))
    const criteria = words.length > 0 || Object.values(filters).some(Boolean)
    if (!criteria) return []
    if (sameColor && direct.length === words.length) return [{ item, kind: 'Exact match', rank: 3 }]
    if (sensitivity === 'strict') return []
    if (directDescriptors.length > 0 && (sameColor || hasRelated) && (hasRelated || direct.length * 2 >= words.length)) {
      return [{ item, kind: 'Similar piece', rank: 2 }]
    }
    if (hasRelated) return [{ item, kind: 'Related color', rank: 1 }]
    if (sensitivity === 'broad' && directDescriptors.length > 0) return [{ item, kind: 'Similar piece', rank: 2 }]
    return []
  }).sort((a, b) => b.rank - a.rank)
}
