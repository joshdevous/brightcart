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

export async function redeemVoucher(userId: number, code: string): Promise<RedeemResult> {
    const db = env.DB;
    const claimId = crypto.randomUUID();
    const now = Date.now();
    const [claim] = await db.batch([
        db
            .prepare('UPDATE vouchers SET redeemed_by = ?, redeemed_at = ?, claim_id = ? WHERE code = ? AND redeemed_by IS NULL')
            .bind(userId, now, claimId, code),
        db
            .prepare(`UPDATE users SET balance_pence = balance_pence +
				   COALESCE((SELECT amount_pence FROM vouchers WHERE code = ? AND claim_id = ?), 0)
				 WHERE id = ?`)
            .bind(code, claimId, userId),
        db
            .prepare(`INSERT INTO voucher_redemptions (code, user_id, amount_pence, created_at)
				 SELECT code, ?, amount_pence, ? FROM vouchers WHERE code = ? AND claim_id = ?`)
            .bind(userId, now, code, claimId)
    ]);
    if (claim.meta.changes === 1) {
        const v = await db
            .prepare('SELECT amount_pence FROM vouchers WHERE code = ?')
            .bind(code)
            .first<{
            amount_pence: number;
        }>();
        return { ok: true, credited_pence: v!.amount_pence };
    }
    const exists = await db.prepare('SELECT 1 FROM vouchers WHERE code = ?').bind(code).first();
    return exists
        ? { ok: false, status: 409, error: 'Voucher already used' }
        : { ok: false, status: 404, error: 'Voucher not found' };
}
```
