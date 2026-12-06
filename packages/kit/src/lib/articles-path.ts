/*
 * WHERE THE ARTICLES ARE ADDRESSED: /content/<segment>, the segment the site names (articles.path in
 * platformkit.config.js) and `articles` when it names none. A site whose pieces are mostly video and
 * audio may call them media. Every address the kit writes for an article comes from here; the
 * collection, its folder and the admin keep the name articles (openspec: articles-address-segment).
 */
import site from '#site'

export const ARTICLES_SEGMENT: string = (site && (site as any).articles && (site as any).articles.path) || 'articles'
export const ARTICLES_BASE = '/content/' + ARTICLES_SEGMENT
export const articleHref = (id: string) => ARTICLES_BASE + '/' + id
/* the kind a /content/<segment> path names: the articles' segment reads as `articles` */
export const kindOfSegment = (segment: string) => (segment === ARTICLES_SEGMENT ? 'articles' : segment === 'articles' ? '' : segment)
