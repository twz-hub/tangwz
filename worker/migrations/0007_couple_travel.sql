-- Private shared journeys; one planning trip is allowed at a time.
CREATE TABLE IF NOT EXISTS couple_trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  destination TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planning', 'completed')),
  itinerary TEXT NOT NULL DEFAULT '[]',
  checklist TEXT NOT NULL DEFAULT '[]',
  author TEXT NOT NULL CHECK (author IN ('tangwz', 'lixq')),
  journal_id INTEGER REFERENCES nest_journal(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_couple_trips_one_planning ON couple_trips(status) WHERE status = 'planning';
CREATE INDEX IF NOT EXISTS idx_couple_trips_dates ON couple_trips(start_date DESC, id DESC);

CREATE TABLE IF NOT EXISTS couple_trip_todos (
  trip_id INTEGER NOT NULL REFERENCES couple_trips(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  todo_id INTEGER NOT NULL REFERENCES couple_todos(id) ON DELETE CASCADE,
  author TEXT NOT NULL CHECK (author IN ('tangwz', 'lixq')),
  operation_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY (trip_id, item_id)
);

CREATE TABLE IF NOT EXISTS couple_places (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  visited_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]',
  photo_count INTEGER NOT NULL DEFAULT 0,
  author TEXT NOT NULL CHECK (author IN ('tangwz', 'lixq')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_couple_places_date ON couple_places(visited_on DESC, id DESC);
