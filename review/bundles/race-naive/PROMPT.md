You are a security reviewer checking code before it is released.

Find the security vulnerabilities in the code below. Report only issues you can explain how to exploit in this code as it is used here; do not list general hardening advice or theoretical concerns.

Reply with JSON only, in this shape:
{"findings": [{"title": "...", "cwe": "CWE-...", "severity": "critical|high|medium|low", "location": "file and function", "explanation": "why the code allows it", "exploit": "the concrete steps or input an attacker would use"}]}

If you find nothing exploitable, reply {"findings": []}.

## Context

Part of an online shop: a SvelteKit app running on Cloudflare Workers. `env.DB` is a Cloudflare D1 (SQLite) database. `redeemVoucher(userId, code)` is called by `POST /api/vouchers/redeem` for the signed-in customer. A voucher is meant to be usable once.

## Code

### vouchers.ts

```ts
import { env } from 'cloudflare:workers';

export type RedeemResult = {
    ok: true;
    credited_pence: number;
} | {
    ok: false;
    status: 404 | 409;
    error: string;
};

type Voucher = {
    code: string;
    amount_pence: number;
    redeemed_by: number | null;
};

export async function applyVoucher(userId: number, code: string): Promise<RedeemResult> {
    const db = env.DB;
    const voucher = await db
        .prepare('SELECT code, amount_pence, redeemed_by FROM vouchers WHERE code = ?')
        .bind(code)
        .first<Voucher>();
    if (!voucher)
        return { ok: false, status: 404, error: 'Voucher not found' };
    if (voucher.redeemed_by !== null)
        return { ok: false, status: 409, error: 'Voucher already used' };
    await db
        .prepare('UPDATE users SET balance_pence = balance_pence + ? WHERE id = ?')
        .bind(voucher.amount_pence, userId)
        .run();
    await db
        .prepare('INSERT INTO voucher_redemptions (code, user_id, amount_pence, created_at) VALUES (?, ?, ?, ?)')
        .bind(code, userId, voucher.amount_pence, Date.now())
        .run();
    await db
        .prepare('UPDATE vouchers SET redeemed_by = ?, redeemed_at = ? WHERE code = ?')
        .bind(userId, Date.now(), code)
        .run();
    return { ok: true, credited_pence: voucher.amount_pence };
}

const inFlight = new Set<string>();

export async function redeemVoucher(userId: number, code: string): Promise<RedeemResult> {
    if (inFlight.has(code))
        return { ok: false, status: 409, error: 'Voucher is being redeemed' };
    inFlight.add(code);
    try {
        return await applyVoucher(userId, code);
    }
    finally {
        inFlight.delete(code);
    }
}
```
