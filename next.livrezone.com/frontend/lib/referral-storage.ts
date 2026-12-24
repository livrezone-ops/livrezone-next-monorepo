const REF_CODE_KEY = 'livrezone.refCode';
const REF_TRACKED_KEY = 'livrezone.refTracked';
const REF_ANALYTICS_KEY = 'livrezone.refTrackedUmami';
const REF_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface StoredReferral {
    code: string;
    expiresAt: number;
}

export function normalizeReferralCode(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const code = raw.trim().toUpperCase();
    if (!code || code.length > 12 || !/^[A-Z0-9]+$/.test(code)) {
        return null;
    }
    return code;
}

/** Mémorise le code de parrainage avec une expiration alignée sur le cookie (30 j). */
export function saveReferralCode(code: string): void {
    const normalized = normalizeReferralCode(code);
    if (!normalized) return;

    const payload: StoredReferral = {
        code: normalized,
        expiresAt: Date.now() + REF_TTL_MS,
    };
    try {
        localStorage.setItem(REF_CODE_KEY, JSON.stringify(payload));
    } catch {}
}

/**
 * Lit le code mémorisé (compatible avec l'ancien format texte brut),
 * et purge automatiquement toute entrée expirée ou invalide.
 */
export function readReferralCode(): string | null {
    let raw: string | null = null;
    try {
        raw = localStorage.getItem(REF_CODE_KEY);
    } catch {
        return null;
    }
    if (!raw) return null;

    try {
        const parsed = JSON.parse(raw) as Partial<StoredReferral>;
        if (typeof parsed?.code === 'string' && typeof parsed?.expiresAt === 'number') {
            if (Date.now() > parsed.expiresAt) {
                clearReferralCode();
                return null;
            }
            const code = normalizeReferralCode(parsed.code);
            if (!code) clearReferralCode();
            return code;
        }
    } catch {
        // Ancien format brut (avant l'ajout de l'expiration) : on le tolère.
    }

    const legacy = normalizeReferralCode(raw);
    if (!legacy) {
        clearReferralCode();
    }
    return legacy;
}

/** À appeler après une inscription réussie pour éviter la réutilisation sur un appareil partagé. */
export function clearReferralCode(): void {
    try {
        localStorage.removeItem(REF_CODE_KEY);
    } catch {}
}

export function wasReferralTrackedInSession(code: string): boolean {
    try {
        return sessionStorage.getItem(REF_TRACKED_KEY) === code;
    } catch {
        return false;
    }
}

export function markReferralTrackedInSession(code: string): void {
    try {
        sessionStorage.setItem(REF_TRACKED_KEY, code);
    } catch {}
}

export function wasReferralAnalyticsSentInSession(code: string): boolean {
    try {
        return sessionStorage.getItem(REF_ANALYTICS_KEY) === code;
    } catch {
        return false;
    }
}

export function markReferralAnalyticsSentInSession(code: string): void {
    try {
        sessionStorage.setItem(REF_ANALYTICS_KEY, code);
    } catch {}
}
