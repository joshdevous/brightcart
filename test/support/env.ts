// Stands in for the `env` that `cloudflare:workers` exports. Each test fills in the bindings it needs.
export const env: { DB?: unknown; BACKOFFICE?: unknown; AI?: unknown } = {};
