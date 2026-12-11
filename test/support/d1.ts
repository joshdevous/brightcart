// A small stand-in for Cloudflare D1, backed by an in-memory SQLite database.
//
// It keeps the two properties of D1 that the race-condition code depends on:
//  - every statement is a separate asynchronous round trip, so other requests can run in between;
//  - a batch runs as one transaction that nothing can interleave with.
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { env } from './env';

type Param = string | number | null;

// Four call sites must yield the same way, or the interleaving the race tests rely on changes.
const roundTrip = () => Bun.sleep(0);

class Statement {
	constructor(
		private db: Database,
		private sql: string,
		private params: Param[] = []
	) {}

	bind(...params: Param[]) {
		return new Statement(this.db, this.sql, params);
	}

	/** Runs immediately, with no round trip. Only `batch` and the methods below call this. */
	execute() {
		const query = this.db.query(this.sql);
		if (/^\s*SELECT/i.test(this.sql)) return { results: query.all(...this.params), meta: { changes: 0 } };
		return { results: [], meta: { changes: query.run(...this.params).changes } };
	}

	async first<T>(): Promise<T | null> {
		await roundTrip();
		return (this.execute().results[0] as T | undefined) ?? null;
	}

	async all<T>(): Promise<{ results: T[] }> {
		await roundTrip();
		return { results: this.execute().results as T[] };
	}

	async run() {
		await roundTrip();
		return this.execute();
	}
}

class FakeD1 {
	constructor(readonly sqlite: Database) {}

	prepare(sql: string) {
		return new Statement(this.sqlite, sql);
	}

	async batch(statements: Statement[]) {
		await roundTrip();
		return this.sqlite.transaction(() => statements.map((s) => s.execute()))();
	}
}

/** Installs a fresh, empty database (schema only) as `env.DB` and returns the SQLite handle. */
export function freshDatabase(): Database {
	const sqlite = new Database(':memory:');
	sqlite.exec(readFileSync(new URL('../../migrations/0001_init.sql', import.meta.url), 'utf8'));
	env.DB = new FakeD1(sqlite);
	return sqlite;
}
