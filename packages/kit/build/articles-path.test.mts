import assert from 'node:assert/strict'
import test from 'node:test'
import { articlesOf, loadSite } from './site.mjs'
import { ARTICLES_SEGMENT, ARTICLES_BASE, articleHref, kindOfSegment } from '../src/lib/articles-path.js'

const SITE = await loadSite()

test('a site names the articles\' address segment, articles when it names none', () => {
  assert.deepEqual(articlesOf({}), { path: 'articles' })
  assert.deepEqual(articlesOf({ articles: { path: 'media' } }), { path: 'media' })
})

test('a segment that is not one lowercase word, or is another kind\'s, is refused', () => {
  assert.throws(() => articlesOf({ articles: { path: 'Media Library' } }), /one lowercase word/)
  assert.throws(() => articlesOf({ articles: { path: '/media' } }), /one lowercase word/)
  assert.throws(() => articlesOf({ articles: { path: 'wiki' } }), /another library kind/)
})

test('every address comes from the site\'s segment, and only that segment reads as the articles', () => {
  assert.equal(ARTICLES_SEGMENT, articlesOf(SITE).path)
  assert.equal(ARTICLES_BASE, '/content/' + ARTICLES_SEGMENT)
  assert.equal(articleHref('x'), ARTICLES_BASE + '/x')
  assert.equal(kindOfSegment(ARTICLES_SEGMENT), 'articles')
  assert.equal(kindOfSegment('wiki'), 'wiki')
  if (ARTICLES_SEGMENT !== 'articles') assert.equal(kindOfSegment('articles'), '')   /* the old address is not kept */
})
