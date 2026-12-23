-- Record sync store (D1). One row per record: exam:<id>, bm:<n>, check:<tid>, run.
-- v is the record as JSON text (NULL = deleted), t the client edit time in ms (newest wins),
-- seq a server change counter that devices use as their pull cursor.
CREATE TABLE IF NOT EXISTS docs (
  k   TEXT PRIMARY KEY,
  v   TEXT,
  t   INTEGER NOT NULL,
  seq INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS docs_seq ON docs (seq);
