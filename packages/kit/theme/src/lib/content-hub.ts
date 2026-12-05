type HubBook = { slug: string }

export function hubBooksOf<T extends HubBook>(books: T[], configuredSlugs: unknown): T[] {
  if (!Array.isArray(configuredSlugs)) return books
  const bySlug = new Map(books.map((book) => [book.slug, book]))
  const seen = new Set<string>()
  return configuredSlugs.flatMap((slug: unknown) => {
    if (typeof slug !== 'string' || seen.has(slug)) return []
    const book = bySlug.get(slug)
    if (!book) return []
    seen.add(slug)
    return [book]
  })
}

export function recommendedHubBooks<T>(books: T[]): T[] {
  return books.slice(0, 4)
}
