export const segmentationModel = 'litert-community/Cloth-Segmentation-U2Net-LiteRT'
export const segmentationRevision = '007f5a7a0be0b6cb502aba5425a068fb7c5dfc51'
export const segmentationModelSize = 'about 176 MiB'
export const segmentationConsentKey = 'pranav-archive-local-segmentation-v1'
export const segmentationWidth = 768
export const segmentationLabels = ['Background', 'Upper-body clothing', 'Lower-body clothing', 'Full-body clothing'] as const

export type GarmentTarget = 1 | 2 | 3
export type SegmentationResult = { labels: Uint8Array; areas: [number, number, number] }
export type SegmentationProgress = {
  status: 'loading' | 'ready'
  stage?: 'runtime' | 'model' | 'analysis'
  progress?: number
  message?: string
}

export function selectGarmentTarget(areas: readonly number[]): GarmentTarget | undefined {
  let target: GarmentTarget | undefined
  let largest = 0
  for (let index = 0; index < 3; index++) {
    if (areas[index]! > largest) {
      largest = areas[index]!
      target = (index + 1) as GarmentTarget
    }
  }
  return target
}
