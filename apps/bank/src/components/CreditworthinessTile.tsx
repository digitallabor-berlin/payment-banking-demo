"use client";

import { useState } from "react";
import { cardFaceState } from "@/lib/card-state.js";
import {
 BADGE_CLASS,
 dialogCopy,
 faceCopy,
 walletActionLabel,
} from "@/lib/credential-copy.js";
import type { Locale } from "@/lib/i18n/locale.js";
import { MESSAGES } from "@/lib/i18n/messages.js";
import type { CardCredentialState } from "@/lib/queries.js";
import { AddToWalletButton } from "./AddToWalletButton.js";
import { IssuanceDialog } from "./IssuanceDialog.js";
import { SparkasseLogo } from "./SparkasseLogo.js";

interface IssuanceSession {
 sessionId: string;
 offerUri: string;
 dcApiOffer: unknown;
}

/**
 * The creditworthiness proof, drawn as an object like the authenticator.
 *
 * ONE button, for the EUDI Wallet only, so no FLAVOUR lookup and no per-format
 * machinery. `walletActionLabel` owns the label choice in `.ts` because no
 * vitest project matches `.tsx`.
 *
 * It posts to its OWN route, `/api/credentials/creditworthiness`: the credential
 * has no card, so the card route would reject it.
 *
 * The face is the authenticator's flat #EA0016 ground (`card-object-auth`, which
 * states the hex literally; it is not `--color-primary`) with `SparkasseLogo`
 * top right and the localized wordmark top left. Nothing else is drawn but the
 * holder's name: the claim values are deliberately not shown, the wallet is
 * where the holder reviews them.
 *
 * The "Wird hinzugefügt…" state is scoped to this browser session and never
 * read back from the database; see lib/card-state.ts.
 */
export function CreditworthinessTile({
 credentialState,
 holder,
 locale,
}: {
 credentialState: CardCredentialState;
 holder?: string;
 locale: Locale;
}) {
 const t = MESSAGES[locale];
 const [session, setSession] = useState<IssuanceSession | null>(null);
 const [pending, setPending] = useState(false);
 const [error, setError] = useState<string | null>(null);

 // An offer is in flight from the moment the button is pressed until the
 // dialog closes, so the face changes on the click rather than a round trip
 // later.
 const issuing = pending || session !== null;
 const faceState = cardFaceState(credentialState, issuing);
 const copy = faceCopy(locale, "creditworthiness", faceState);

 async function start() {
  setPending(true);
  setError(null);
  try {
   const response = await fetch("/api/credentials/creditworthiness", {
    method: "POST",
   });
   if (!response.ok) {
    setError(t.errors.offerNotCreated);
    return;
   }
   setSession((await response.json()) as IssuanceSession);
  } catch {
   setError(t.errors.connectionFailed);
  } finally {
   setPending(false);
  }
 }

 return (
  <div className="panel flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:gap-7">
   <div
    className="card-object card-object-auth shrink-0 p-5"
    data-state={faceState}
   >
    {/* The only motion in the app, and only while something is happening. */}
    {faceState === "offered" ? <span className="card-sheen" /> : null}

    {/* Decorative: the tile's heading below is already the credential's
            accessible name, and SparkasseLogo is aria-hidden by construction. */}
    <SparkasseLogo className="card-brand h-6 w-auto" />

    <p className="card-wordmark">{t.credentialTiles.creditworthiness}</p>

    <div className="relative z-10 flex h-full flex-col justify-end">
     <p className="card-value truncate">{holder ?? ""}</p>
    </div>
   </div>

   <div className="min-w-0 flex-1">
    <div className="flex flex-wrap items-center gap-2.5">
     {/* .card-object is a CSS background with no alt text, so this heading
              is the credential's only accessible name. */}
     <h3 className="panel-title">{t.credentialTiles.creditworthiness}</h3>
     <span className={`badge ${BADGE_CLASS[faceState]} px-2.5 py-1`}>
      {copy.badge}
     </span>
    </div>

    <p className="mt-2 max-w-sm text-sm leading-relaxed text-[var(--color-muted-foreground)]">
     {copy.explain}
    </p>

    <div className="mt-4 flex flex-col items-start gap-3">
     <AddToWalletButton
      onStart={start}
      pending={pending}
      error={error}
      label={walletActionLabel(locale, faceState, pending)}
     />
    </div>
   </div>

   {session ? (
    <IssuanceDialog
     sessionId={session.sessionId}
     offerUri={session.offerUri}
     dcApiOffer={session.dcApiOffer}
     copy={dialogCopy(locale, "creditworthiness-eudi")}
     locale={locale}
     onClose={() => setSession(null)}
    />
   ) : null}
  </div>
 );
}
