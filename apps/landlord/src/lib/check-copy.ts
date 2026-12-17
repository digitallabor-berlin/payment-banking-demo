/** The fictional property manager's header, footer and page title texts. */
export const SITE = {
  company: "Hausverwaltung Musterstadt",
  /** The company name as the logo sets it, in two lines. */
  wordmark: ["Hausverwaltung", "Musterstadt"],
  pageTitle: "3-Zimmer-Wohnung, Lindenstraße 12 – Hausverwaltung Musterstadt",
  nav: ["Mietangebote", "Über uns", "Kontakt"],
  footerAddress: "Marktplatz 3 · Musterstadt",
  footerHours: "Sprechzeiten Mo–Fr 9–17 Uhr",
} as const;

/** The fictional flat on offer; every value is invented. */
export const LISTING = {
  eyebrow: "Mietangebot · Musterstadt",
  title: "3-Zimmer-Wohnung, Lindenstraße 12, Musterstadt",
  facts: ["78 m²", "2. Obergeschoss", "Kaltmiete 950 €", "frei ab sofort"],
  description:
    "Helle Altbauwohnung in einer ruhigen Seitenstraße, mit Balkon zum begrünten Innenhof. Bäckerei, Grundschule und Straßenbahn erreichen Sie in wenigen Gehminuten.",
  featuresHeading: "Ausstattung",
  features: ["Balkon zum Innenhof", "Einbauküche", "Tageslichtbad mit Wanne", "Kellerabteil"],
} as const;

/** The "so geht's" step list beside the check. */
export const STEPS = {
  heading: "So geht’s",
  items: [
    { title: "Bonität nachweisen", text: "Direkt aus Ihrer Wallet, ohne Unterlagen hochzuladen." },
    { title: "Mietvertrag erhalten", text: "Danach geht es mit dem Mietvertrag weiter." },
    { title: "Einziehen", text: "Die Wohnung ist frei ab sofort." },
  ],
} as const;

/** German texts of the creditworthiness check panel. */
export const CHECK_COPY = {
  heading: "Bonität nachweisen",
  lead: "Weisen Sie Ihre Bonität direkt mit Ihrer Wallet nach – ganz ohne Papierkram.",
  start: "Bonität nachweisen",
  privacyNote: "Ihre Wallet zeigt Ihnen vorher genau, welche Angaben geteilt werden.",
  preparing: "Nachweis wird vorbereitet…",
  verifying: "Wird verifiziert…",
  dcButton: "Wallet öffnen",
  scanQr: "Scannen Sie diesen Code mit der Wallet-App auf Ihrem Smartphone.",
  openInWallet: "In Wallet öffnen",
  showQr: "QR-Code anzeigen",
  waiting: "Warte auf Ihre Wallet…",
  qrAlt: "QR-Code für den Bonitätsnachweis",
  confirmedHeading: "Bonität bestätigt",
  confirmedLead: "Vielen Dank – Ihr Nachweis liegt uns vor.",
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
