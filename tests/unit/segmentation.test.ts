import { describe, expect, it } from 'vitest'
import { selectGarmentTarget } from '../../src/services/segmentation'

describe('local garment segmentation', () => {
  it('selects the largest detected clothing region without fabricating an empty mask', () => {
    expect(selectGarmentTarget([12, 30, 8])).toBe(2)
    expect(selectGarmentTarget([0, 0, 0])).toBeUndefined()
  })

  it('uses a stable first-region choice for equal areas', () => {
    expect(selectGarmentTarget([10, 10, 0])).toBe(1)
  })
})
