import assert from 'node:assert/strict'
import test from 'node:test'
import { isAudioOnlySource, matteRatio, previewPositionFor, previewSecondsFor, previewVolumeAt, previewVolumeFor, runtimeLabelOf, runtimeSourceOf, serializeMediaTrack, toMediaTrackDraft } from '../theme/src/lib/media-track.js'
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

test('custom caption settings survive the media-track editor round trip', () => {
  const captions = { mode: 'overlay' as const, renderer: 'dharma', language: 'en', options: { tone: 'warm' } }
  const track = { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', type: 'video', captions }
  const draft = toMediaTrackDraft(track)

  assert.deepEqual(draft.captions, captions)
  assert.deepEqual(serializeMediaTrack(draft).captions, captions)
  assert.equal(toMediaTrackDraft({ src: track.src, type: track.type }).captions, undefined)
})

test('visualizer settings survive the media-track editor round trip', () => {
  const visualizer = { background: 'video' as const, video: '/video/loop.mp4' }
  const track = { src: '/audio/talk.mp3', type: 'audio', captions: { src: '/audio/talk.vtt' }, visualizer }
  const draft = toMediaTrackDraft(track)
  assert.deepEqual(serializeMediaTrack(draft).visualizer, visualizer)
  assert.deepEqual(serializeMediaTrack(draft).captions, { src: '/audio/talk.vtt' })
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

test('a volume chosen during the preview is used, fades in proportion, and returns after unlocking', () => {
  const media = new FakeVideoMedia()
  media.paused = false
  const preview = createVideoPreviewController(media, 30, () => {})

  /* the reader turns it down to 0.4 early in the preview: that is what plays */
  media.currentTime = 5
  media.volume = 0.4
  media.dispatchEvent(new Event('volumechange'))
  media.dispatchEvent(new Event('timeupdate'))
  assert.ok(Math.abs(media.volume - 0.4) < 0.0001)

  /* halfway through the fade it is half of what they chose, not half of full */
  media.currentTime = 28.75
  media.dispatchEvent(new Event('timeupdate'))
  assert.ok(Math.abs(media.volume - 0.2) < 0.0001)
  /* the audio players' fade is the same sum (WaveAudio, ProviderAudio) */
  assert.ok(Math.abs(previewVolumeFor(0.4, 28.75, 30) - 0.2) < 0.0001)

  /* the gate, then access: full playback at the volume they chose */
  media.currentTime = 30
  media.dispatchEvent(new Event('timeupdate'))
  assert.equal(media.volume, 0)
  preview.release()
  assert.ok(Math.abs(media.volume - 0.4) < 0.0001)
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

test('a matte names an aspect ratio and survives the media-track editor round trip', () => {
  assert.equal(matteRatio(2.35), 2.35)
  assert.equal(matteRatio('2.35:1'), 2.35)
  assert.equal(matteRatio('21:9'), 21 / 9)
  assert.equal(matteRatio(' 4 / 3 '), 4 / 3)
  for (const bad of [0, -1, Number.NaN, '', 'wide', '2.35:0', '1:2:3', null, undefined, {}]) assert.equal(matteRatio(bad), null, String(bad))
  const draft = toMediaTrackDraft({ src: 'https://youtu.be/dQw4w9WgXcQ', type: 'video', matte: '2.35:1' })
  assert.equal(draft.matte, '2.35:1')
  assert.equal(serializeMediaTrack(draft).matte, '2.35:1')
  assert.equal(serializeMediaTrack(toMediaTrackDraft({ src: '/video/a.mp4', type: 'video' })).matte, undefined)
})

test('a piece with media gives its running time: every track added, only once all are known', async () => {
  const { lengthSeconds, totalSeconds, runtimeText } = await import('../theme/src/lib/media-runtime.js')
  assert.equal(lengthSeconds('5:50'), 350)
  assert.equal(lengthSeconds('1:02:03'), 3723)
  assert.equal(lengthSeconds('12'), 720)
  for (const bad of ['', 'long', '5:5', '0:00', null, undefined]) assert.equal(lengthSeconds(bad), null, String(bad))
  const playlist = [{ src: '/audio/a.mp3', length: '5:50' }, { src: 'https://youtu.be/x', length: '5:31' }, { src: 'https://youtu.be/y' }]
  assert.equal(totalSeconds(playlist, {}), null, 'a track still unknown: no total')
  assert.equal(totalSeconds(playlist, { 'https://youtu.be/y': 3000 }), 350 + 331 + 3000)
  assert.equal(totalSeconds({ src: '/audio/a.mp3', length: '45:00' }, {}), 2700)
  assert.equal(totalSeconds(null, {}), null)
  const units = { hours: 'hr', minutes: 'min' }
  assert.equal(runtimeText(3681, units), '1 hr 1 min')
  assert.equal(runtimeText(3600, units), '1 hr')
  assert.equal(runtimeText(350, units), '6 min')
  assert.equal(runtimeText(20, units), '1 min')
})
