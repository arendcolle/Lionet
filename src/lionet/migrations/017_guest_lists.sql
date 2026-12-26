CREATE TABLE guest_lists (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    day TEXT NOT NULL,
    places INTEGER NOT NULL,
    search_id TEXT NOT NULL REFERENCES searches (id),
    created_at TEXT NOT NULL,
    keep_until TEXT NOT NULL
);

CREATE TABLE guests (
    list_id TEXT NOT NULL REFERENCES guest_lists (id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES persons (id),
    rank INTEGER NOT NULL,
    fit TEXT NOT NULL,
    reason TEXT NOT NULL,
    role TEXT,
    employer TEXT,
    place TEXT,
    lat REAL,
    lon REAL,
    tie TEXT,
    source TEXT,
    source_href TEXT,
    source_date TEXT,
    status TEXT NOT NULL DEFAULT 'to_ask',
    in_place_of TEXT,
    chosen TEXT,
    PRIMARY KEY (list_id, person_id)
);
CREATE INDEX guests_person ON guests (person_id);

CREATE TABLE guest_changes (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL,
    person_id TEXT NOT NULL,
    at TEXT NOT NULL,
    before TEXT NOT NULL,
    after TEXT NOT NULL,
    undone_at TEXT,
    FOREIGN KEY (list_id, person_id) REFERENCES guests (list_id, person_id) ON DELETE CASCADE
);
CREATE INDEX guest_changes_guest ON guest_changes (list_id, person_id);

CREATE TABLE guest_searches (
    list_id TEXT NOT NULL REFERENCES guest_lists (id) ON DELETE CASCADE,
    search_id TEXT NOT NULL REFERENCES searches (id),
    PRIMARY KEY (list_id, search_id)
);
