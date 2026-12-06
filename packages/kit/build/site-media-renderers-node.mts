/* Under Node, and for a server whose plugin predates the module, a site registers no caption renderers:
   every custom-caption track uses the kit's CaptionLayer (openspec: media-captions). */
export const CAPTION_RENDERERS: Record<string, any> = {}
export const CAPTION_RENDERER_KEYS: string[] = []
