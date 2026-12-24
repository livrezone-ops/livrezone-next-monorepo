'use client'

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { trackReferralVisit } from '@/lib/referral-api';
import { trackEvent } from '@/lib/analytics';
import {
    markReferralAnalyticsSentInSession,
    markReferralTrackedInSession,
    normalizeReferralCode,
    saveReferralCode,
    wasReferralAnalyticsSentInSession,
    wasReferralTrackedInSession,
} from '@/lib/referral-storage';

/**
 * Tracking parrainage : si l'URL porte ?ref=CODE (landing partagée par un
 * parrain), on mémorise le code en localStorage (expiration 30 j, repli envoyé
 * à l'inscription email ET Google OAuth) et on appelle l'API pour poser le
 * cookie d'attribution et compter la visite.
 *
 * On conserve volontairement ?ref= dans l'URL (le SEO est déjà couvert par la
 * balise canonical "/" dans layout.tsx) afin de ne pas perdre l'attribution si
 * un visiteur quitte un WebView Facebook/Instagram vers son navigateur externe.
 * sessionStorage évite de re-déclencher le tracking au rafraîchissement.
 */
export default function ReferralTracker() {
    const pathname = usePathname();
    const inFlightRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        const code = normalizeReferralCode(params.get('ref'));
        if (!code) return;

        saveReferralCode(code);

        if (!wasReferralAnalyticsSentInSession(code)) {
            markReferralAnalyticsSentInSession(code);
            // Même visite côté audience (Umami, panneau Événements) : permet de
            // comparer le parrainage aux autres canaux d'acquisition.
            trackEvent('referral-visit', { code });
        }

        if (wasReferralTrackedInSession(code) || inFlightRef.current.has(code)) {
            return;
        }

        inFlightRef.current.add(code);
        // Fire and forget : jamais de blocage de la navigation pour le tracking.
        trackReferralVisit(code, pathname)
            .then(() => {
                markReferralTrackedInSession(code);
            })
            .catch(() => {})
            .finally(() => {
                inFlightRef.current.delete(code);
            });
    }, [pathname]);

    return null;
}
