import { initPhoton, PhotonImage, resize, SamplingFilter } from 'npm:@cf-wasm/photon@0.4.0/others'
import wasm from '../vendor/photon_rs_bg.wasm.inline.js'

const ready = initPhoton(wasm)

export function initializeSocialImageBranding() {
  return ready
}

export function shouldBrandSocialImage(required: boolean, includeLogo: boolean, logoConfigured: boolean) {
  return logoConfigured && (required || includeLogo)
}

function brandingError(message: string) {
  return Object.assign(new Error(message), { code: 'branding_image_invalid' })
}

export async function validateSocialLogo(bytes: Uint8Array) {
  await ready
  try {
    const logo = PhotonImage.new_from_byteslice(bytes)
    if (logo.get_width() < 1 || logo.get_height() < 1) throw new Error('Empty image')
  } catch {
    throw brandingError('The branding logo could not be decoded.')
  }
}

export async function brandSocialImage(
  source: Uint8Array,
  mimeType: 'image/jpeg' | 'image/png',
  logoBytes: Uint8Array,
) {
  await ready
  const [image, logo] = (() => {
    try {
      return [
        PhotonImage.new_from_byteslice(source),
        PhotonImage.new_from_byteslice(logoBytes),
      ] as const
    } catch {
      throw brandingError('The social image or branding logo could not be decoded.')
    }
  })()

  const width = image.get_width()
  const height = image.get_height()
  const maxLogoWidth = Math.max(1, Math.round(width * 0.2))
  const maxLogoHeight = Math.max(1, Math.round(height * 0.2))
  const scale = Math.min(maxLogoWidth / logo.get_width(), maxLogoHeight / logo.get_height())
  const logoWidth = Math.max(1, Math.round(logo.get_width() * scale))
  const logoHeight = Math.max(1, Math.round(logo.get_height() * scale))
  const scaledLogo = resize(logo, logoWidth, logoHeight, SamplingFilter.Lanczos3)
  const sourcePixels = new Uint8Array(image.get_raw_pixels())
  const logoPixels = scaledLogo.get_raw_pixels()
  const margin = Math.floor(Math.min(width, height) * 0.04)
  const left = Math.max(0, width - logoWidth - margin)
  const top = Math.max(0, height - logoHeight - margin)

  for (let y = 0; y < logoHeight; y++) {
    for (let x = 0; x < logoWidth; x++) {
      const sourceIndex = (y * logoWidth + x) * 4
      const targetIndex = ((top + y) * width + left + x) * 4
      const overlayAlpha = logoPixels[sourceIndex + 3] / 255
      if (overlayAlpha === 0) continue
      const targetAlpha = sourcePixels[targetIndex + 3] / 255
      const outputAlpha = overlayAlpha + targetAlpha * (1 - overlayAlpha)
      for (let channel = 0; channel < 3; channel++) {
        sourcePixels[targetIndex + channel] = Math.round(
          (logoPixels[sourceIndex + channel] * overlayAlpha +
            sourcePixels[targetIndex + channel] * targetAlpha * (1 - overlayAlpha)) /
            outputAlpha,
        )
      }
      sourcePixels[targetIndex + 3] = Math.round(outputAlpha * 255)
    }
  }

  const branded = new PhotonImage(sourcePixels, width, height)
  const bytes = mimeType === 'image/jpeg' ? branded.get_bytes_jpeg(90) : branded.get_bytes()
  if (!bytes.length) throw brandingError('The social image could not be encoded after branding.')
  return bytes
}

export async function brandSocialAttachment(
  source: Uint8Array,
  kind: string,
  mimeType: string,
  applyBranding: boolean,
  logoBytes: Uint8Array | null,
) {
  if (!applyBranding || kind !== 'image') return source
  if (mimeType !== 'image/jpeg' && mimeType !== 'image/png')
    throw brandingError('The social image type cannot be branded.')
  if (!logoBytes)
    throw Object.assign(new Error('The configured social branding logo is unavailable.'), { code: 'branding_logo_missing' })
  return brandSocialImage(source, mimeType, logoBytes)
}

export async function inspectSocialImage(bytes: Uint8Array) {
  await ready
  try {
    const image = PhotonImage.new_from_byteslice(bytes)
    return {
      width: image.get_width(),
      height: image.get_height(),
      pixels: new Uint8Array(image.get_raw_pixels()),
    }
  } catch {
    throw brandingError('The social image could not be decoded.')
  }
}
