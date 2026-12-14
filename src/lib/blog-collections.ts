/** Compatibility entry point for existing internal callers and test harnesses. */
export { parseBlogCollectionTag, extractBlogCollections, type BlogCollection } from './blog-collections-minimal.ts'
export { browseBlogCollections, loadedBlogCollectionDirectory } from './blog-collection-browser.ts'
export { rankLoadedBlogRecommendations } from './blog-recommendations.ts'
