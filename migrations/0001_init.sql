-- Brightcart: a deliberately vulnerable demo shop for DT6010.
-- Seed data is inserted by src/lib/server/seed.ts (it needs runtime password hashing).

CREATE TABLE users (
	id INTEGER PRIMARY KEY,
	email TEXT NOT NULL UNIQUE,
	name TEXT NOT NULL,
	password_hash TEXT NOT NULL,
	address TEXT NOT NULL,
	phone TEXT NOT NULL,
	balance_pence INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
	token_hash TEXT PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
);

CREATE TABLE products (
	id INTEGER PRIMARY KEY,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	price_pence INTEGER NOT NULL
);

CREATE TABLE reviews (
	id INTEGER PRIMARY KEY,
	product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
	body TEXT NOT NULL,
	created_at INTEGER NOT NULL
);

CREATE TABLE orders (
	id INTEGER PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	product_id INTEGER NOT NULL REFERENCES products(id),
	quantity INTEGER NOT NULL,
	total_pence INTEGER NOT NULL,
	ship_address TEXT NOT NULL,
	card_last4 TEXT NOT NULL,
	status TEXT NOT NULL,
	internal_note TEXT,
	created_at INTEGER NOT NULL
);

-- No UNIQUE constraint on redemptions by design: the race-condition fix lives in
-- application logic (claim_id), and a constraint here would hide the vulnerable mode.
CREATE TABLE vouchers (
	code TEXT PRIMARY KEY,
	amount_pence INTEGER NOT NULL,
	redeemed_by INTEGER REFERENCES users(id),
	redeemed_at INTEGER,
	claim_id TEXT
);

CREATE TABLE voucher_redemptions (
	id INTEGER PRIMARY KEY,
	code TEXT NOT NULL,
	user_id INTEGER NOT NULL,
	amount_pence INTEGER NOT NULL,
	created_at INTEGER NOT NULL
);

-- Which implementation each vulnerability runs: 'vulnerable' | 'naive' | 'fixed'.
CREATE TABLE lab_settings (
	key TEXT PRIMARY KEY,
	mode TEXT NOT NULL CHECK (mode IN ('vulnerable', 'naive', 'fixed'))
);

CREATE TABLE audit_log (
	id INTEGER PRIMARY KEY,
	at INTEGER NOT NULL,
	user_id INTEGER,
	event TEXT NOT NULL,
	detail TEXT
);
