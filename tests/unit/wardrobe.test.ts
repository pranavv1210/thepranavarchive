import { describe, expect, it } from 'vitest'
import {
  emptyMetadata, metadataSchema, selectItems, shoppingMatches, toMetadata, type WardrobeItem,
} from '../../src/lib/wardrobe'
import { extractDominantColors, maximumImageSize, validateImage } from '../../src/services/images'
import { recognitionCandidates, suggestionsFromPredictions } from '../../src/services/recognition'

function piece(id: string, metadata: Partial<WardrobeItem>): WardrobeItem {
  return {
    ...emptyMetadata,
    id,
    name: 'Harbor Polo',
    category: 'tops',
    subcategory: 'Polo Shirts',
    primary_color: 'Navy',
    created_at: '2026-09-01T09:30:00.000Z',
    updated_at: '2026-09-01T09:30:00.000Z',
    original_image_url: '/original.png',
    clean_image_url: '/catalog.webp',
    thumbnail_image_url: '/thumbnail.webp',
    ...metadata,
  }
}

const harbor = piece('harbor', {
  name: 'Harbor Piqué Polo',
  secondary_colors: ['Ivory'],
  brand: 'Dune',
  material: 'Cotton',
})
const yacht = piece('yacht', {
  name: 'Yacht Polo',
  primary_color: 'Midnight Blue',
  material: 'Cotton',
  created_at: '2026-09-02T09:30:00.000Z',
})
const jeans = piece('jeans', {
  name: 'Deck Jeans',
  category: 'bottoms',
  subcategory: 'Jeans',
  primary_color: 'Indigo',
  created_at: '2026-09-03T09:30:00.000Z',
})
const collection = [harbor, yacht, jeans]

describe('archive metadata', () => {
  it('normalizes null optional data to empty form fields and trims inputs', () => {
    const serverItem = piece('coast', { name: '  Coast Polo ', brand: null, description: null })
    const validated = metadataSchema.parse(toMetadata(serverItem))
    expect(validated).toMatchObject({ name: 'Coast Polo', brand: '', description: '' })
  })

  it('validates the category relationship and limits field lengths', () => {
    const validation = metadataSchema.safeParse({
      ...toMetadata(harbor),
      subcategory: 'Jeans',
      name: 'x'.repeat(121),
    })
    expect(validation.success).toBe(false)
    if (!validation.success) expect(validation.error.issues.map(({ path }) => path)).toEqual([['name'], ['subcategory']])
  })
})

describe('wardrobe selection', () => {
  it('combines tokens across metadata before applying filters', () => {
    expect(selectItems(collection, 'cotton piqué', { primary_color: 'ivory', category: 'tops' }, 'newest'))
      .toEqual([harbor])
    expect(selectItems(collection, 'Polo', { category: 'bottoms' }, 'newest')).toEqual([])
  })

  it('sorts by dates and names without changing the input collection', () => {
    expect(selectItems(collection, '', {}, 'newest')).toEqual([jeans, yacht, harbor])
    expect(selectItems(collection, '', {}, 'oldest')).toEqual([harbor, yacht, jeans])
    expect(selectItems(collection, '', {}, 'name-desc')).toEqual([yacht, harbor, jeans])
    expect(collection).toEqual([harbor, yacht, jeans])
  })
})

describe('shopping check', () => {
  it('keeps exact matches ahead of similar pieces and related shades', () => {
    const matches = shoppingMatches(collection, 'navy polo', {}, 'balanced')
    expect(matches.map(({ item, kind }) => [item.id, kind])).toEqual([
      ['harbor', 'Exact match'],
      ['yacht', 'Similar piece'],
      ['jeans', 'Related color'],
    ])
  })

  it('supports narrow exact comparisons and empty or unrelated queries', () => {
    expect(shoppingMatches(collection, 'navy polo', {}, 'strict').map(({ item }) => item.id))
      .toEqual(['harbor'])
    expect(shoppingMatches(collection, '', {}, 'broad')).toEqual([])
    expect(shoppingMatches(collection, 'green boots', {}, 'balanced')).toEqual([])
  })
})

describe('upload validation', () => {
  it('rejects an unsupported type, empty photo, and oversized photo', () => {
    expect(() => validateImage(new Blob(['x'], { type: 'text/plain' }))).toThrow(/choose a jpeg/i)
    expect(() => validateImage(new Blob([], { type: 'image/png' }))).toThrow(/smaller than 20 mb/i)
    const oversized = new Blob([new Uint8Array(maximumImageSize + 1)], { type: 'image/png' })
    expect(() => validateImage(oversized)).toThrow(/smaller than 20 mb/i)
  })
})

describe('garment color suggestions', () => {
  function pixels(fill: [number, number, number]) {
    const image = new Uint8ClampedArray(80 * 96 * 4)
    for (let offset = 0; offset < image.length; offset += 4) {
      image.set([...fill, 255], offset)
    }
    return image
  }

  it('normalizes common solid garment colors', () => {
    expect(extractDominantColors(pixels([20, 40, 90]), 80, 96)?.primary).toBe('Navy Blue')
    expect(extractDominantColors(pixels([110, 110, 110]), 80, 96)?.primary).toBe('Grey')
    expect(extractDominantColors(pixels([210, 190, 150]), 80, 96)?.primary).toBe('Beige')
  })

  it('discounts a uniform image border and leaves skin-like samples uncertain', () => {
    const image = pixels([248, 248, 248])
    for (let y = 10; y < 86; y++) {
      for (let x = 20; x < 60; x++) image.set([20, 40, 90, 255], (y * 80 + x) * 4)
    }
    expect(extractDominantColors(image, 80, 96)?.primary).toBe('Navy Blue')
    expect(extractDominantColors(pixels([180, 125, 95]), 80, 96)).toBeUndefined()
    expect(extractDominantColors(pixels([0, 0, 0]), 80, 96)?.primary).toBe('Black')
    expect(extractDominantColors(pixels([20, 40, 90]), 10, 96)).toBeUndefined()
  })
})

describe('image recognition suggestions', () => {
  it('suggests a category and useful name only when a candidate is clearly ahead', () => {
    const predictions = recognitionCandidates.map(candidate => ({
      label: candidate.label,
      score: candidate.label === 'tops:Polo Shirts' ? 0.92 : 0.001,
    }))
    expect(suggestionsFromPredictions(predictions)).toMatchObject({
      metadata: { category: 'tops', subcategory: 'Polo Shirts', name: 'Polo Shirt' },
      fields: ['category', 'subcategory', 'name'],
    })
  })

  it('leaves image attributes blank when candidate scores are uncertain', () => {
    const result = suggestionsFromPredictions(recognitionCandidates.map(candidate => ({
      label: candidate.label,
      score: 0,
    })))
    expect(result.fields).toEqual([])
    expect(result.metadata).toEqual({})
  })

  it('rejects plausible but low-confidence category and attribute guesses', () => {
    const result = suggestionsFromPredictions(recognitionCandidates.map(candidate => ({
      label: candidate.label,
      score: candidate.label === 'bottoms:Jeans' ? 0.2
        : candidate.label === 'graphic print' ? 0.3
          : candidate.label === 'spring' ? 0.33 : 0,
    })))
    expect(result.fields).toEqual([])
    expect(result.metadata).toEqual({})
  })
})
