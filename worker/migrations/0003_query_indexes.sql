-- Safe to re-run on existing databases; does not alter content or table columns.
CREATE INDEX IF NOT EXISTS idx_posts_status_created ON posts (status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_updated ON posts (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_guestbook_ip_created ON guestbook (ip, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_guestbook_created ON guestbook (created_at DESC, id DESC);
