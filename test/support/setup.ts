// Preloaded by `bun test` (see bunfig.toml). The app reads its bindings from `cloudflare:workers`,
// which only exists inside the Workers runtime, so tests swap in a plain object.
import { mock } from 'bun:test';
import { env } from './env';

mock.module('cloudflare:workers', () => ({ env }));
