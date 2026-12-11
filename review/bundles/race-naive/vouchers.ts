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
