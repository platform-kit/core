/* heatmap.js ships no types; the admin's heatmap layer (components/AnalyticsAdmin.vue) loads its published script by
   address and calls window.h337.create() and setData() */
declare module 'heatmap.js/build/heatmap.min.js?url' {
  const url: string
  export default url
}
