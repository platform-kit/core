/*
 * A COURSE'S SHARE CARD (core's share-record slot): its title, the first paragraph of what it is about, and its picture
 * where it has one, drawn by the kit's one card (theme/src/pages/SharePage.vue). Read through the same call the
 * course's own page makes, so the card says what the page says.
 */
import { rpc, leadOf } from '../ui/course-ui.js'

export async function courseCard(slug: string) {
  const s = await rpc('course_state', { p_course: slug })
  return s && s.title ? { title: s.title, description: leadOf(s.about), image: s.image || '' } : null
}
