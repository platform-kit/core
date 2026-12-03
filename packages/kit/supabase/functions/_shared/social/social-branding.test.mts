import { PhotonImage } from 'npm:@cf-wasm/photon@0.4.0/others'
import {
  brandSocialAttachment,
  brandSocialImage,
  initializeSocialImageBranding,
  inspectSocialImage,
  shouldBrandSocialImage,
} from './image-branding.mts'

Deno.test('required branding overrides opt-out while optional branding honors the post choice', () => {
  if (!shouldBrandSocialImage(true, false, true)) throw new Error('Required branding was not applied')
  if (!shouldBrandSocialImage(false, true, true)) throw new Error('Optional branding opt-in was ignored')
  if (shouldBrandSocialImage(false, false, true)) throw new Error('Optional branding was applied without opt-in')
  if (shouldBrandSocialImage(true, true, false)) throw new Error('Branding was applied without a logo')
})

Deno.test('composites a transparent logo at bottom-right without changing the source', async () => {
  await initializeSocialImageBranding()
  const sourcePixels = new Uint8Array(10 * 10 * 4)
  for (let pixel = 0; pixel < 100; pixel++) {
    sourcePixels.set([255, 0, 0, 255], pixel * 4)
  }
  const source = new PhotonImage(sourcePixels, 10, 10).get_bytes()
  const logo = new PhotonImage(new Uint8Array([0, 0, 255, 128]), 1, 1).get_bytes()

  const branded = await brandSocialImage(source, 'image/png', logo)
  const output = await inspectSocialImage(branded)
  const sourceImage = await inspectSocialImage(source)
  const corner = (9 * output.width + 9) * 4
  const originalCorner = (9 * sourceImage.width + 9) * 4

  if (output.width !== 10 || output.height !== 10) throw new Error('The image dimensions changed')
  if (output.pixels[corner] <= 100 || output.pixels[corner + 2] <= 100) {
    throw new Error('The semi-transparent logo was not alpha-composited at the bottom-right')
  }
  if (output.pixels[0] !== 255 || output.pixels[2] !== 0) {
    throw new Error('The image outside the logo was changed')
  }
  if (sourceImage.pixels[originalCorner] !== 255 || sourceImage.pixels[originalCorner + 2] !== 0) {
    throw new Error('The source image was modified')
  }
})

Deno.test('leaves unbranded images and videos unchanged and fails closed on invalid image data', async () => {
  const media = new Uint8Array([1, 2, 3])
  const logo = new Uint8Array([4, 5, 6])
  const video = await brandSocialAttachment(media, 'video', 'video/mp4', true, logo)
  const optedOutImage = await brandSocialAttachment(media, 'image', 'image/png', false, logo)

  if (video !== media || optedOutImage !== media)
    throw new Error('Unbranded media must pass through unchanged')

  let failedClosed = false
  try {
    await brandSocialAttachment(media, 'image', 'image/png', true, logo)
  } catch (error) {
    failedClosed = error instanceof Error && 'code' in error && error.code === 'branding_image_invalid'
  }
  if (!failedClosed) throw new Error('Invalid image data must fail delivery instead of passing through')
})
