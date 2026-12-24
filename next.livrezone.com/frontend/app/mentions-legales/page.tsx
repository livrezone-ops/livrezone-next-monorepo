import type { Metadata } from "next";
import Link from "next/link";
import InfoPage from "@/components/InfoPage";
import { Building2, Server, Copyright, Scale, ShieldCheck, Mail } from "lucide-react";

export const metadata: Metadata = {
  title: "Mentions légales | LivreZone",
  description:
    "Mentions légales de la plateforme LivreZone (livrezone.com et application Android LivreZone) : éditeur, hébergement, propriété intellectuelle et droit applicable.",
};

export default function MentionsLegalesPage() {
  return (
    <InfoPage
      title="Mentions légales"
      badge="Dernière mise à jour : Décembre 2026"
      description="Informations légales relatives à l'édition et à l'exploitation du site web LivreZone (livrezone.com) et de l'application mobile Android LivreZone."
    >
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Building2 className="w-5 h-5 text-violet-700 shrink-0" />
          1. Éditeur de la plateforme
        </h2>
        <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 text-sm text-gray-700 space-y-1.5">
          <p>
            <strong className="text-gray-900">Plateforme :</strong> LivreZone — site web{" "}
            <strong className="text-gray-900">livrezone.com</strong> et application Android{" "}
            <strong className="text-gray-900">LivreZone</strong> (package{" "}
            <code className="text-xs bg-white px-1.5 py-0.5 rounded border border-gray-200">
              com.livrezone.mobile
            </code>
            )
          </p>
          <p>
            <strong className="text-gray-900">E-mail de contact :</strong>{" "}
            <a href="mailto:contact@livrezone.com" className="text-violet-700 font-semibold hover:underline">
              contact@livrezone.com
            </a>
          </p>
          <p>
            <strong className="text-gray-900">Téléphone / WhatsApp :</strong>{" "}
            <a href="https://wa.me/212711214131" target="_blank" rel="noopener noreferrer" className="text-violet-700 font-semibold hover:underline">
              +212 7 11 21 41 31
            </a>
          </p>
          <p>
            <strong className="text-gray-900">Pays d&apos;exploitation :</strong> Royaume du Maroc
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Server className="w-5 h-5 text-violet-700 shrink-0" />
          2. Nature du service et hébergement
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          LivreZone fournit une plateforme numérique d&apos;intermédiation technique permettant aux lecteurs, particuliers et librairies de publier des annonces et des recherches de livres neufs et d&apos;occasion. L&apos;ensemble des services est accessible via des protocoles chiffrés HTTPS/TLS. Les règles d&apos;utilisation et les responsabilités des utilisateurs sont détaillées dans nos{" "}
          <Link href="/cgv" className="text-violet-700 font-semibold hover:underline">
            Conditions Générales d&apos;Utilisation et de Vente
          </Link>
          .
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Copyright className="w-5 h-5 text-violet-700 shrink-0" />
          3. Propriété intellectuelle
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          La marque <strong className="text-gray-900">LivreZone</strong>, les logos, les interfaces graphiques, les textes, ainsi que le code source du site web et des applications mobiles sont la propriété exclusive de LivreZone. Toute reproduction, extraction automatisée (scraping) ou utilisation non autorisée sans accord écrit préalable est strictement interdite.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <ShieldCheck className="w-5 h-5 text-violet-700 shrink-0" />
          4. Protection des données personnelles
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          Le traitement des données collectées est conforme à la loi marocaine n° 09-08. Vous pouvez consulter à tout moment notre{" "}
          <Link href="/confidentialite" className="text-violet-700 font-semibold hover:underline">
            Politique de confidentialité
          </Link>{" "}
          pour connaître vos droits d&apos;accès, de rectification et de suppression de compte.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Scale className="w-5 h-5 text-violet-700 shrink-0" />
          5. Droit applicable et signalement
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          Les présentes mentions légales sont régies par le droit marocain. Pour signaler une annonce ou tout contenu non conforme, utilisez notre{" "}
          <Link href="/contact" className="text-violet-700 font-semibold hover:underline">
            page de contact
          </Link>
          .
        </p>
      </section>

      <div className="p-4 rounded-xl bg-violet-50 border border-violet-200 flex items-center gap-3 text-sm text-violet-950">
        <Mail className="w-5 h-5 text-violet-700 shrink-0" />
        <span>
          Contact officiel :{" "}
          <a href="mailto:contact@livrezone.com" className="font-semibold underline">
            contact@livrezone.com
          </a>
        </span>
      </div>
    </InfoPage>
  );
}
