/**
 * Wrapper minimal autour du tracker Umami (script chargé dans layout.tsx).
 *
 * Le script est en `afterInteractive` : il peut ne pas encore exister quand un
 * composant veut émettre un événement juste après l'hydratation — d'où les
 * gardes et les quelques tentatives espacées. `data-domains=livrezone.com`
 * fait que rien ne part hors prod ; ici on ne fait que tenter, sans jamais
 * bloquer ni lever.
 */

type UmamiTracker = {
    track: (name?: string, data?: Record<string, unknown>) => void;
};

declare global {
    interface Window {
        umami?: UmamiTracker;
    }
}

export function trackEvent(name: string, data?: Record<string, unknown>): void {
    if (typeof window === 'undefined') return;

    const fire = (): boolean => {
        try {
            const umami = window.umami;
            if (umami?.track) {
                umami.track(name, data);
                return true;
            }
        } catch {}
        return false;
    };

    if (fire()) return;

    let tries = 0;
    const timer = setInterval(() => {
        if (fire() || ++tries >= 10) clearInterval(timer);
    }, 500);
}
