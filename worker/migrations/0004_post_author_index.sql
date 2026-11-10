-- 旧库补充：后台文章列表按作者过滤（情侣口令登录时 WHERE author = ? ORDER BY updated_at DESC, id DESC）
-- 此前 0003 只建了 status 前缀索引，author 过滤走不上；可重复执行。
CREATE INDEX IF NOT EXISTS idx_posts_author_updated ON posts (author, updated_at DESC, id DESC);
