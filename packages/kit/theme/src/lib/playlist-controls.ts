export type RepeatMode = 'off' | 'all' | 'one'

export function createPlaylistOrder(
  trackCount: number,
  currentIndex: number,
  shuffle: boolean,
  random: () => number = Math.random,
): number[] {
  if (!Number.isInteger(trackCount) || trackCount < 0) {
    throw new RangeError('trackCount must be a non-negative integer.')
  }
  if (trackCount === 0) return []
  if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= trackCount) {
    throw new RangeError('currentIndex must identify a track in the playlist.')
  }

  const order = Array.from({ length: trackCount }, (_, index) => index)
  if (!shuffle) return order

  order.splice(currentIndex, 1)
  for (let index = order.length - 1; index > 0; index -= 1) {
    const value = random()
    if (!Number.isFinite(value) || value < 0 || value >= 1) {
      throw new RangeError('random must return a number from zero up to, but not including, one.')
    }
    const swapIndex = Math.floor(value * (index + 1))
    const current = order[index]
    order[index] = order[swapIndex]
    order[swapIndex] = current
  }
  return [currentIndex, ...order]
}

function currentPosition(order: number[], currentIndex: number): number {
  const position = order.indexOf(currentIndex)
  if (position === -1) throw new RangeError('currentIndex must appear in the playlist order.')
  return position
}

export function previousTrackIndex(order: number[], currentIndex: number): number {
  const position = currentPosition(order, currentIndex)
  return position > 0 ? order[position - 1] : currentIndex
}

export function nextTrackIndex(
  order: number[],
  currentIndex: number,
  repeat: RepeatMode,
): number | null {
  const position = currentPosition(order, currentIndex)
  if (position < order.length - 1) return order[position + 1]
  return repeat === 'all' ? order[0] : null
}

export function trackAfterEnd(
  order: number[],
  currentIndex: number,
  autoplay: boolean,
  repeat: RepeatMode,
): number | null {
  if (!autoplay) return null
  if (repeat === 'one') return currentIndex
  return nextTrackIndex(order, currentIndex, repeat)
}
