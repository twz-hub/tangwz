-- Private books for the Nest. Existing records are not changed.
CREATE TABLE IF NOT EXISTS nest_journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book TEXT NOT NULL CHECK (book IN ('diary', 'daily', 'album')),
  title TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  mood TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]',
  photo_count INTEGER NOT NULL DEFAULT 0,
  author TEXT NOT NULL CHECK (author IN ('tangwz', 'lixq')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_nest_journal_book_date ON nest_journal (book, entry_date DESC, id DESC);
