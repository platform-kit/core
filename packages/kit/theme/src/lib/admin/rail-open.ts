/*
 * THE ADMIN RAIL'S OPEN GROUP, kept here rather than in the page. The app draws the admin again when live content is put in
 * place (lib/content-live.ts); a group the person opened stays open through that. AdminPage clears it when they leave the admin.
 */
import { ref } from 'vue'
export const railOpen = ref('')
