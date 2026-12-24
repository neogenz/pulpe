import { PageShell } from "@/components/PageShell";
import type { Metadata } from "next";
import { Container } from "@/components/ui";
import { GITHUB_URL } from "@/lib/config";
import { DEFAULT_LOCALE } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { ABOUT_ROUTE } from "@/lib/routes";

const title = "À propos de Pulpe";
const description =
  "Découvre pourquoi Maxime a créé Pulpe, comment le projet est financé aujourd’hui et ce que son code source public permet de vérifier.";

export const generateMetadata = (): Promise<Metadata> =>
  pageMetadata({
    locale: DEFAULT_LOCALE,
    title,
    description,
    alternates: { canonical: ABOUT_ROUTE },
    alternateLocale: ["fr_FR"],
  });

export default function AboutPage() {
  return (
    <PageShell
      locale={DEFAULT_LOCALE}
      route={null}
      mainClassName="pb-16 pt-[9rem] md:pb-24 md:pt-[10rem]"
    >
      <Container>
        <article className="mx-auto max-w-3xl">
          <header className="mb-14 md:mb-18">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">
              Une note du créateur
            </p>
            <h1 className="mt-4 text-4xl font-bold leading-[1.05] tracking-[-0.035em] text-text sm:text-5xl lg:text-6xl">
              {title}
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-text-secondary sm:text-xl">
              Pulpe est une application de budget créée depuis la Suisse par
              Maxime. Elle aide à préparer l’année et à voir ce qu’une décision
              change dans les mois suivants, sans connecter de compte bancaire.
            </p>
          </header>

          <div className="space-y-12 leading-relaxed text-text-secondary">
            <section aria-labelledby="origin-heading">
              <h2
                id="origin-heading"
                className="text-2xl font-bold tracking-[-0.025em] text-text sm:text-3xl"
              >
                Pourquoi Pulpe existe
              </h2>
              <p className="mt-4">
                J’ai créé Pulpe après avoir passé trop de temps à tenir mes
                tableurs à jour. Je voulais savoir ce qu’une décision changerait
                dans les mois suivants, pas seulement comprendre où mon argent
                était parti.
              </p>
              <p className="mt-4">
                Le projet est gratuit aujourd’hui, sans publicité ni abonnement.
                Son code reste public pour que tu puisses vérifier son
                fonctionnement.
              </p>
            </section>

            <section aria-labelledby="model-heading">
              <h2
                id="model-heading"
                className="text-2xl font-bold tracking-[-0.025em] text-text sm:text-3xl"
              >
                Un projet personnel au code public
              </h2>
              <p className="mt-4">
                Pulpe est aujourd’hui gratuit, sans publicité ni abonnement. Le
                code source peut être consulté publiquement sur GitHub pour
                examiner le fonctionnement du projet ou proposer une
                amélioration. Les données personnelles des utilisateurs ne font
                pas partie du dépôt public.
              </p>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex min-h-11 items-center rounded-sm font-medium text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Voir le code source
              </a>
            </section>

            <section aria-labelledby="choices-heading">
              <h2
                id="choices-heading"
                className="text-2xl font-bold tracking-[-0.025em] text-text sm:text-3xl"
              >
                Des choix adaptés à un petit projet
              </h2>
              <p className="mt-4">
                La saisie bancaire reste manuelle. Une synchronisation fiable en
                Suisse et en France demanderait des prestataires externes, des
                coûts et des contraintes réglementaires que ce projet développé
                seul ne peut pas porter aujourd’hui. Les montants enregistrés
                sont chiffrés avec AES-256-GCM et ne sont pas revendus.
              </p>
            </section>
          </div>
        </article>
      </Container>
    </PageShell>
  );
}
