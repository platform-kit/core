import { previewVolumeAt, previewVolumeFor } from './media-track.js'

export interface PreviewVideoElement extends EventTarget {
  currentTime: number
  paused: boolean
  volume: number
  error?: unknown
  pause(): void
}

export interface VideoPreviewController {
  lock(): void
  release(): boolean
  dispose(): void
}

export function createVideoPreviewController(
  media: PreviewVideoElement,
  preview: number,
  onLock: () => void,
): VideoPreviewController {
  let locked = false
  let wasPlaying = false
  let baseVolume = Number.isFinite(media.volume) ? media.volume : 1

  function setVolume(volume: number) {
    const value = Math.max(0, Math.min(1, volume))
    if (Math.abs(media.volume - value) > 0.01) media.volume = value
  }

  function pauseIfPlaying() {
    if (!media.paused) media.pause()
  }

  function lock() {
    if (locked) {
      pauseIfPlaying()
      return
    }
    locked = true
    wasPlaying = !media.paused && !media.error
    setVolume(0)
    pauseIfPlaying()
    onLock()
  }

  function update() {
    if (locked) {
      pauseIfPlaying()
      return
    }
    const time = Number.isFinite(media.currentTime) ? media.currentTime : 0
    if (time >= preview) {
      lock()
      return
    }
    setVolume(previewVolumeFor(baseVolume, time, preview))
  }

  function onSeeking() {
    if (media.currentTime >= preview) lock()
  }

  function onSeeked() {
    if (locked) {
      setVolume(0)
      pauseIfPlaying()
    }
  }

  function onPlay() {
    if (locked || media.currentTime >= preview) {
      lock()
      return
    }
    update()
  }

  function onVolumeChange() {
    if (locked) return
    const gain = previewVolumeAt(media.currentTime, preview)
    if (gain > 0) baseVolume = Math.max(0, Math.min(1, media.volume / gain))
  }

  media.addEventListener('timeupdate', update)
  media.addEventListener('seeking', onSeeking)
  media.addEventListener('seeked', onSeeked)
  media.addEventListener('play', onPlay)
  media.addEventListener('volumechange', onVolumeChange)
  update()

  function dispose() {
    media.removeEventListener('timeupdate', update)
    media.removeEventListener('seeking', onSeeking)
    media.removeEventListener('seeked', onSeeked)
    media.removeEventListener('play', onPlay)
    media.removeEventListener('volumechange', onVolumeChange)
  }

  return {
    lock,
    release() {
      const resume = wasPlaying
      wasPlaying = false
      locked = false
      media.volume = baseVolume
      dispose()
      return resume
    },
    dispose,
  }
}
