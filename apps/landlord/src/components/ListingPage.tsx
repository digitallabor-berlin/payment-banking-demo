"use client";

import { useState } from "react";
import { Building2, CalendarCheck, Check, CircleCheck, Euro, Ruler } from "lucide-react";
import { CHECK_COPY, LISTING, SITE, STEPS } from "@/lib/check-copy.js";
import type { DcApiForm } from "@/lib/transport.js";
import { CreditworthinessCheck } from "./CreditworthinessCheck.js";
import { FlatIllustration } from "./FlatIllustration.js";
import { Logo } from "./Logo.js";

/** One icon per entry of `LISTING.facts`, in the same order. */
const FACT_ICONS = [Ruler, Building2, Euro, CalendarCheck] as const;

/**
 * The landlord's flat listing: a header with the logo, a hero with a drawing of
 * the building, the flat's title and facts, the description, the check card
 * beside a "so geht's" step list, and a footer. Once the check reports
 * `verified` the card is replaced by the confirmation with both confirmed
 * statements; the agreement step attaches to the same `onVerified` seam later.
 *
 * @param dcApiForm which DC API request form the check asks for, from `?dcapi=`.
 */
export const ListingPage = ({ dcApiForm }: { dcApiForm: DcApiForm }) => {
  const [verified, setVerified] = useState(false);

  return (
    <div className="page">
      <header className="site-header">
        <div className="site-header-inner">
          <Logo />
          <ul className="site-nav">
            {SITE.nav.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </header>

      <main className="page-main">
        <section className="hero" aria-labelledby="flat-title">
          <div className="hero-picture">
            <FlatIllustration />
          </div>
          <div className="hero-text">
            <p className="eyebrow">{LISTING.eyebrow}</p>
            <h1 id="flat-title" className="flat-title">
              {LISTING.title}
            </h1>
            <ul className="fact-chips">
              {LISTING.facts.map((fact, index) => {
                const Icon = FACT_ICONS[index] ?? Check;
                return (
                  <li key={fact} className="fact-chip">
                    <Icon aria-hidden="true" />
                    {fact}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <div className="content-grid">
          <div className="check-column">
            {verified ? (
              <section className="check-card check-card-confirmed" role="status" aria-labelledby="confirmed-heading">
                <div className="check-card-head">
                  <span className="check-icon">
                    <CircleCheck aria-hidden="true" />
                  </span>
                  <h2 id="confirmed-heading">{CHECK_COPY.confirmedHeading}</h2>
                </div>
                <p>{CHECK_COPY.confirmedLead}</p>
                <ul className="confirmed-list">
                  {CHECK_COPY.confirmedStatements.map((statement) => (
                    <li key={statement}>
                      <Check aria-hidden="true" />
                      {statement}
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <CreditworthinessCheck dcApiForm={dcApiForm} onVerified={() => setVerified(true)} />
            )}
          </div>

          <aside className="info-column">
            <section className="info-card" aria-labelledby="steps-heading">
              <h2 id="steps-heading">{STEPS.heading}</h2>
              <ol className="steps">
                {STEPS.items.map((step) => (
                  <li key={step.title}>
                    <span className="step-title">{step.title}</span>
                    <span className="step-text">{step.text}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="info-card" aria-labelledby="flat-description-heading">
              <h2 id="flat-description-heading">{LISTING.featuresHeading}</h2>
              <p>{LISTING.description}</p>
              <ul className="feature-list">
                {LISTING.features.map((feature) => (
                  <li key={feature}>
                    <Check aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <span className="footer-company">{SITE.company}</span>
          <span>{SITE.footerAddress}</span>
          <span>{SITE.footerHours}</span>
        </div>
      </footer>
    </div>
  );
};
