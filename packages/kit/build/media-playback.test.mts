import assert from 'node:assert/strict'
import test from 'node:test'
import { isAudioOnlySource, previewPositionFor, previewSecondsFor, previewVolumeAt, previewVolumeFor, runtimeLabelOf, runtimeSourceOf, serializeMediaTrack, toMediaTrackDraft } from '../theme/src/lib/media-track.js'
import { createVideoPreviewController } from '../theme/src/lib/video-preview.js'

class FakeVideoMedia extends EventTarget {
  currentTime = 0
  paused = true
  volume = 0.6
  error: unknown = null
  pauseCount = 0

  pause() {
    this.paused = true
    this.pauseCount += 1
  }
}

test('audio-only presentation is retained only for recognized YouTube and Vimeo tracks', () => {
  const youtube = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  const vimeo = 'https://vimeo.com/76979871'
  const unsupported = 'https://example.com/audio.mp3'

  assert.equal(isAudioOnlySource(youtube), true)
  assert.equal(isAudioOnlySource(vimeo), true)
  assert.equal(isAudioOnlySource('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ'), false)

  const oldTrack = toMediaTrackDraft({ src: youtube, type: 'video', title: 'Track' })
  assert.equal(oldTrack.audioOnly, false)
  assert.equal(oldTrack.waveform, false)
  assert.equal(serializeMediaTrack(oldTrack).audioOnly, undefined)
  assert.equal(serializeMediaTrack(oldTrack).waveform, undefined)

  const marked = toMediaTrackDraft({ src: youtube, type: 'video', title: 'Track', audioOnly: true })
  assert.equal(marked.audioOnly, true)
  assert.deepEqual(serializeMediaTrack(marked), {
    type: 'video',
    src: youtube,
    title: 'Track',
    audioOnly: true,
  })

  const markedVimeo = toMediaTrackDraft({ src: vimeo, type: 'video', audioOnly: true })
  assert.equal(serializeMediaTrack(markedVimeo).audioOnly, true)

  const changedSource = toMediaTrackDraft({ src: unsupported, type: 'audio', audioOnly: true })
  assert.equal(changedSource.audioOnly, false)
  assert.equal(serializeMediaTrack(changedSource).audioOnly, undefined)

  const nativeAudio = 'https://example.com/episode.mp3'
  const nativeTrack = toMediaTrackDraft({ src: nativeAudio, type: 'audio' })
  assert.equal(nativeTrack.waveform, false)
  assert.equal(serializeMediaTrack(nativeTrack).waveform, undefined)

  const waveformTrack = toMediaTrackDraft({ src: nativeAudio, type: 'audio', waveform: true })
  assert.equal(waveformTrack.waveform, true)
  assert.equal(serializeMediaTrack(waveformTrack).waveform, true)
  assert.equal(serializeMediaTrack(waveformTrack, { allowWaveform: false }).waveform, undefined)

  const providerWaveform = toMediaTrackDraft({ src: youtube, type: 'video', waveform: true })
  assert.equal(providerWaveform.waveform, false)
  assert.equal(serializeMediaTrack(providerWaveform).waveform, undefined)
})

test('preview duration survives the media-track editor round trip', () => {
  const track = { src: '/audio/episode.mp3', type: 'audio', previewSeconds: 30 }
  const draft = toMediaTrackDraft(track)

  assert.equal(draft.previewSeconds, 30)
  assert.equal(serializeMediaTrack(draft).previewSeconds, 30)
  assert.equal(toMediaTrackDraft({ src: track.src, type: track.type }).previewSeconds, undefined)
})

test('an authored playlist runtime survives the media-track editor round trip', () => {
  const track = { src: '/audio/episode.mp3', type: 'audio', length: '5:50' }
  const draft = toMediaTrackDraft(track)

  assert.equal(draft.length, '5:50')
  assert.equal(serializeMediaTrack(draft).length, '5:50')
  assert.equal(toMediaTrackDraft({ src: track.src, type: track.type }).length, undefined)
})

test('authored runtimes are authoritative and provider lookup is only a fallback', () => {
  const source = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  const labels = { audio: 'audio', video: 'video' }

  assert.equal(runtimeSourceOf({ src: source, length: '5:50' }), null)
  assert.equal(runtimeLabelOf({ src: source, length: '5:50' }, '5:31', labels), '5:50')
  assert.equal(runtimeSourceOf({ src: source }), source)
  assert.equal(runtimeLabelOf({ src: source }, '5:31', labels), '5:31')
  assert.equal(runtimeLabelOf({ src: source, type: 'audio' }, undefined, labels), 'audio')
})

test('locked tracks default to 10 seconds, honor an override, and give readers with access full playback', () => {
  assert.equal(previewSecondsFor({}, false), 10)
  assert.equal(previewSecondsFor({ previewSeconds: 30 }, false), 30)
  assert.equal(previewSecondsFor({ previewSeconds: 30 }, true), 0)
  assert.throws(() => previewSecondsFor({ previewSeconds: 0 }, false), /finite number greater than zero/)
  assert.throws(() => previewSecondsFor({ previewSeconds: Number.NaN }, false), /finite number greater than zero/)
})

test('provider preview fade reaches silence and seeks cannot cross the preview boundary', () => {
  assert.equal(previewVolumeAt(27.5, 30), 1)
  assert.equal(previewVolumeAt(28.75, 30), 0.5)
  assert.equal(previewVolumeAt(30, 30), 0)
  assert.equal(previewVolumeFor(0.5, 27.5, 30), 0.5)
  assert.equal(previewVolumeFor(0.5, 28.75, 30), 0.25)
  assert.equal(previewVolumeFor(0.5, 30, 30), 0)
  assert.equal(previewPositionFor(35, 332, 30), 30)
  assert.equal(previewPositionFor(-4, 332, 30), 0)
  assert.equal(previewPositionFor(35, 332, 0), 35)
})

test('standard video fades to silence and locks at the preview boundary', () => {
  const media = new FakeVideoMedia()
  media.paused = false
  let locks = 0
  const preview = createVideoPreviewController(media, 30, () => { locks += 1 })

  media.currentTime = 28.75
  media.dispatchEvent(new Event('timeupdate'))
  assert.ok(Math.abs(media.volume - 0.3) < 0.0001)

  media.currentTime = 30
  media.dispatchEvent(new Event('timeupdate'))
  assert.equal(media.volume, 0)
  assert.equal(media.paused, true)
  assert.equal(locks, 1)
  assert.equal(preview.release(), true)
  assert.equal(media.volume, 0.6)
  preview.dispose()
})

test('seeking a standard video past its preview locks it without a corrective seek', () => {
  const media = new FakeVideoMedia()
  let locks = 0
  const preview = createVideoPreviewController(media, 30, () => { locks += 1 })

  media.currentTime = 35
  media.dispatchEvent(new Event('seeking'))
  assert.equal(media.currentTime, 35)
  assert.equal(media.paused, true)
  assert.equal(media.volume, 0)
  assert.equal(locks, 1)
  assert.equal(preview.release(), false)
  preview.dispose()
})

test('a standard video preview still pauses a provider with a reported error', () => {
  const media = new FakeVideoMedia()
  media.paused = false
  media.error = new Error('provider error')
  let locks = 0
  const preview = createVideoPreviewController(media, 30, () => { locks += 1 })

  media.currentTime = 30
  media.dispatchEvent(new Event('timeupdate'))
  assert.equal(media.paused, true)
  assert.equal(locks, 1)
  assert.equal(preview.release(), false)
  preview.dispose()
})
