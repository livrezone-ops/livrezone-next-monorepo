<?php

namespace App\Support;

final class Isbn
{
    /**
     * Supprime séparateurs/espaces et tout caractère hors [0-9Xx], met X en majuscule.
     */
    public static function compact(mixed $raw): string
    {
        return strtoupper((string) preg_replace('/[^0-9Xx]/', '', (string) $raw));
    }

    /**
     * Vrai si la chaîne ressemble à une saisie ISBN (chiffres, espaces, tirets, éventuel X final).
     */
    public static function looksLikeIsbnInput(string $input): bool
    {
        return preg_match('/^\d[\d\s-]*[0-9Xx]?$/', trim($input)) === 1;
    }

    /**
     * Vrai si la chaîne compacte est un ISBN-13 (13 chiffres commençant par 978 ou 979).
     */
    public static function isIsbn13(string $compact): bool
    {
        return preg_match('/^(978|979)\d{10}$/', $compact) === 1;
    }

    /**
     * Convertit un ISBN-10 valide (10 caractères, checksum modulo 11) en ISBN-13.
     */
    public static function isbn10To13(string $compact): ?string
    {
        if (preg_match('/^\d{9}[\dX]$/', $compact) !== 1) {
            return null;
        }

        $sum = 0;
        for ($i = 0; $i < 9; $i++) {
            $sum += ((int) $compact[$i]) * (10 - $i);
        }
        $check = $compact[9] === 'X' ? 10 : (int) $compact[9];
        if (($sum + $check) % 11 !== 0) {
            return null;
        }

        return self::computeIsbn13FromCore('978'.substr($compact, 0, 9));
    }

    /**
     * Normalise une saisie en ISBN-13 (nettoyage séparateurs + conversion ISBN-10 valide -> 13).
     * Retourne null si la saisie ne correspond ni à un ISBN-13 ni à un ISBN-10 valide.
     */
    public static function normalizeTo13(mixed $raw, bool $requirePrefix978Or979 = false): ?string
    {
        $compact = self::compact($raw);
        if ($compact === '') {
            return null;
        }

        if ($requirePrefix978Or979) {
            if (self::isIsbn13($compact)) {
                return $compact;
            }
        } elseif (preg_match('/^\d{13}$/', $compact) === 1) {
            return $compact;
        }

        if (strlen($compact) === 10) {
            return self::isbn10To13($compact);
        }

        return null;
    }

    /**
     * Prépare une requête de recherche pour gérer ISBN-13, ISBN-10 complet
     * et préfixes ISBN-10 (ajout automatique de '978' si la saisie ne commence pas par 978/979).
     *
     * @return array{mode: 'exact'|'prefix'|'text', value: string}
     */
    public static function resolveSearchQuery(string $query): array
    {
        $trimmed = trim($query);
        if ($trimmed === '' || ! self::looksLikeIsbnInput($trimmed)) {
            return ['mode' => 'text', 'value' => $trimmed];
        }

        $compact = strtoupper((string) preg_replace('/[\s-]+/', '', $trimmed));

        if (preg_match('/^\d{13}$/', $compact) === 1) {
            return ['mode' => 'exact', 'value' => $compact];
        }

        if (strlen($compact) === 10 && ($isbn13 = self::isbn10To13($compact)) !== null) {
            return ['mode' => 'exact', 'value' => $isbn13];
        }

        // Préfixe ISBN-13 explicite (978/979 + 1 à 9 chiffres)
        if (preg_match('/^97[89]\d{1,9}$/', $compact) === 1) {
            return ['mode' => 'prefix', 'value' => $compact];
        }

        // Préfixe ISBN-10 (5 à 9 chiffres ne commençant pas par 978/979) :
        // préfixage automatique par '978' pour matcher les `isbn_13` indexés.
        // (< 5 chiffres conservé en recherche texte pour les titres courts ex. "1984".)
        if (preg_match('/^\d{5,9}$/', $compact) === 1) {
            return ['mode' => 'prefix', 'value' => '978'.$compact];
        }

        return ['mode' => 'text', 'value' => $trimmed];
    }

    /**
     * Calcule la clé de contrôle modulo 10 d'un cœur ISBN-13 (12 chiffres).
     */
    private static function computeIsbn13FromCore(string $core12): string
    {
        $sum = 0;
        for ($i = 0; $i < 12; $i++) {
            $sum += ((int) $core12[$i]) * ($i % 2 === 0 ? 1 : 3);
        }
        $check = (10 - ($sum % 10)) % 10;

        return $core12.(string) $check;
    }
}
