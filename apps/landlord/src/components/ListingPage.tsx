"use client";

import { useState } from "react";
import { CHECK_COPY, LISTING } from "@/lib/check-copy.js";
import type { DcApiForm } from "@/lib/transport.js";
import { CreditworthinessCheck } from "./CreditworthinessCheck.js";

/**
 * The landlord's flat listing: company header with the demo notice, the flat's
 * title and facts, then the creditworthiness check. Once the check reports
 * `verified` the panel is replaced by the confirmation with both confirmed
 * statements; the agreement step attaches to the same `onVerified` seam later.
 *
 * @param dcApiForm which DC API request form the check asks for, from `?dcapi=`.
 */
export const ListingPage = ({ dcApiForm }: { dcApiForm: DcApiForm }) => {
  const [verified, setVerified] = useState(false);

  return (
    <div className="page">
      <header className="page-header">
        <p className="company">{LISTING.company}</p>
        <p className="demo-notice">{LISTING.demoNotice}</p>
      </header>
      <main className="page-main">
        <h1 className="flat-title">{LISTING.title}</h1>
        <ul className="flat-facts">
          {LISTING.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
        {verified ? (
          <section className="panel panel-confirmed" role="status">
            <h2>{CHECK_COPY.confirmedHeading}</h2>
            <ul>
              {CHECK_COPY.confirmedStatements.map((statement) => (
                <li key={statement}>{statement}</li>
              ))}
            </ul>
          </section>
        ) : (
          <CreditworthinessCheck dcApiForm={dcApiForm} onVerified={() => setVerified(true)} />
        )}
      </main>
    </div>
  );
};
