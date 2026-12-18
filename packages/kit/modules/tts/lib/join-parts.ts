/*
 * A recording's parts joined into one file, with mediabunny, whatever format they are in (openspec: article-tts).
 * Run in the reader's browser (lib/join.ts), never in the speech function, so no request's cost grows with an item's
 * length. mediabunny is handed in, so a test can run it under Node with no browser.
 *
 * Parts that share a codec, sample rate and channel count are copied packet by packet into one container of that
 * codec, each part's timestamps run on from where the one before ended: nothing is decoded, nothing is lost, and it
 * runs where there is no WebCodecs. Parts that differ are decoded and encoded again as AAC
 * in MP4 (`transcode`): only where the runtime can decode and encode audio (a browser with WebCodecs, or the kit's AAC encoder).
 */
type Mb = any

/* the container a codec is copied into: its own where it has one */
function formatFor(mb: Mb, codec: string) {
  if (codec === 'mp3') return new mb.Mp3OutputFormat()
  if (codec === 'aac') return new mb.AdtsOutputFormat()
  if (codec === 'opus' || codec === 'vorbis') return new mb.OggOutputFormat()
  if (codec === 'flac') return new mb.FlacOutputFormat()
  if (String(codec).startsWith('pcm-')) return new mb.WavOutputFormat()
  return new mb.Mp4OutputFormat()
}

export type Joined = { bytes: Uint8Array, mimeType: string, extension: string, seconds: number }

const sourceOf = (mb: Mb, part: Uint8Array | Blob) => (part instanceof Uint8Array ? new mb.BufferSource(part) : new mb.BlobSource(part))

export async function joinParts(mb: Mb, parts: (Uint8Array | Blob)[], { transcode = false } = {}): Promise<Joined> {
  if (!parts.length) throw new Error('join: no parts')
  const inputs = parts.map((p) => new mb.Input({ source: sourceOf(mb, p), formats: mb.ALL_FORMATS }))
  try {
    const tracks = []
    for (const input of inputs) {
      const t = await input.getPrimaryAudioTrack()
      if (!t) throw new Error('join: a part has no audio')
      tracks.push(t)
    }
    const first = tracks[0]
    const same = tracks.every((t) => t.codec && t.codec === first.codec && t.sampleRate === first.sampleRate && t.numberOfChannels === first.numberOfChannels)
    if (same) return await copy(mb, tracks)
    if (!transcode) throw new Error('join: the parts differ in format and this runtime cannot re-encode them')
    return await reencode(mb, tracks)
  } finally {
    for (const input of inputs) input.dispose?.()
  }
}

/* the same codec throughout: packets copied, timestamps run on */
async function copy(mb: Mb, tracks: any[]): Promise<Joined> {
  const codec = tracks[0].codec
  const output = new mb.Output({ format: formatFor(mb, codec), target: new mb.BufferTarget() })
  const source = new mb.EncodedAudioPacketSource(codec)
  output.addAudioTrack(source)
  await output.start()
  const decoderConfig = await tracks[0].getDecoderConfig()
  let offset = 0, firstPacket = true
  for (const track of tracks) {
    let end = 0
    for await (const packet of new mb.EncodedPacketSink(track).packets()) {
      await source.add(packet.clone({ timestamp: offset + packet.timestamp }), firstPacket ? { decoderConfig } : undefined)
      firstPacket = false
      end = Math.max(end, packet.timestamp + packet.duration)
    }
    offset += end
  }
  source.close()
  await output.finalize()
  return { bytes: new Uint8Array(output.target.buffer), mimeType: output.format.mimeType, extension: output.format.fileExtension, seconds: offset }
}

/* the formats differ: decoded and encoded again as AAC in MP4, at the first part's rate and channels */
async function reencode(mb: Mb, tracks: any[]): Promise<Joined> {
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() })
  const source = new mb.AudioSampleSource({ codec: 'aac', bitrate: 128e3 })
  output.addAudioTrack(source)
  await output.start()
  let offset = 0
  for (const track of tracks) {
    let end = 0
    for await (const sample of new mb.AudioSampleSink(track).samples()) {
      sample.setTimestamp(offset + sample.timestamp)
      end = Math.max(end, sample.timestamp - offset + sample.duration)
      await source.add(sample)
      sample.close()
    }
    offset += end
  }
  source.close()
  await output.finalize()
  return { bytes: new Uint8Array(output.target.buffer), mimeType: output.format.mimeType, extension: output.format.fileExtension, seconds: offset }
}
