/** The fictional flat on offer; every value is invented for the demo. */
export const LISTING = {
  company: "Hausverwaltung Musterstadt",
  demoNotice: "Demo – keine echte Bonitätsprüfung. Alle Angaben sind erfunden.",
  title: "3-Zimmer-Wohnung, Lindenstraße 12, Musterstadt",
  facts: ["78 m²", "2. Obergeschoss", "Kaltmiete 950 €", "frei ab sofort"],
} as const;

/** German texts of the creditworthiness check panel. */
export const CHECK_COPY = {
  heading: "Bonität nachweisen",
  intro:
    "Bevor wir Ihnen den Mietvertrag schicken, benötigen wir nur zwei Angaben aus Ihrer Wallet: dass keine Negativmerkmale vorliegen und dass Ihr monatliches Nettoeinkommen über 2.000 € liegt.",
  preparing: "Nachweis wird vorbereitet…",
  verifying: "Wird verifiziert…",
  dcButton: "Bonität nachweisen",
  scanQr: "Scannen Sie diesen Code mit der Wallet-App auf Ihrem Smartphone.",
  openInWallet: "In Wallet öffnen",
  showQr: "QR-Code anzeigen",
  waiting: "Warte auf Ihre Wallet…",
  qrAlt: "QR-Code für den Bonitätsnachweis",
  confirmedHeading: "Bonität bestätigt",
  confirmedStatements: ["Keine Negativmerkmale", "Monatliches Nettoeinkommen über 2.000 €"],
  failedHeading: "Nachweis nicht bestätigt",
  retry: "Erneut versuchen",
} as const;

const GENERIC = "Ihr Nachweis konnte nicht bestätigt werden.";

/**
 * Turns a failure reason into the German sentence the failed panel shows.
 *
 * @param reason the status's `failureReason`, or undefined when none is known.
 * @returns a sentence that never contains the internal reason name; an unknown
 *   or missing reason yields the generic "could not be confirmed" text.
 */
export function checkFailureMessage(reason: string | undefined): string {
  switch (reason) {
    case "not_confirmed":
      return "Ihr Nachweis bestätigt die geforderten Angaben nicht.";
    case "expired":
      return "Die Anfrage ist abgelaufen. Bitte versuchen Sie es erneut.";
    case "foundry_unavailable":
      return "Der Nachweis ist gerade nicht erreichbar. Bitte versuchen Sie es später erneut.";
    default:
      return GENERIC;
  }
}
