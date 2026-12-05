import assert from 'node:assert/strict'
import test from 'node:test'
import { isAudioOnlySource, serializeMediaTrack, toMediaTrackDraft } from '../theme/src/lib/media-track.js'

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
