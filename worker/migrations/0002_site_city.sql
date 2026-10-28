-- Existing D1 databases need explicit columns; CREATE TABLE IF NOT EXISTS does not alter them.
ALTER TABLE site_settings ADD COLUMN tangwz_city TEXT NOT NULL DEFAULT '';
ALTER TABLE site_settings ADD COLUMN lixq_city TEXT NOT NULL DEFAULT '';
