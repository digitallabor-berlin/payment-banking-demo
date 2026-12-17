import { describe, expect, it } from "vitest";
import { CHECK_COPY, LISTING, SITE, STEPS, checkFailureMessage } from "./check-copy.js";

describe("checkFailureMessage", () => {
  it("explains each failure in German, never with an internal reason name", () => {
    expect(checkFailureMessage("not_confirmed")).toBe("Ihr Nachweis bestätigt die geforderten Angaben nicht.");
    expect(checkFailureMessage("expired")).toBe("Die Anfrage ist abgelaufen. Bitte versuchen Sie es erneut.");
    expect(checkFailureMessage("foundry_unavailable")).toBe(
      "Der Nachweis ist gerade nicht erreichbar. Bitte versuchen Sie es später erneut.",
    );
    expect(checkFailureMessage("not_verified")).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
    expect(checkFailureMessage(undefined)).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
    expect(checkFailureMessage("whatever")).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
  });
});

describe("fixed copy", () => {
  it("names the fictional company and its header and footer texts", () => {
    expect(SITE).toEqual({
      company: "Hausverwaltung Musterstadt",
      wordmark: ["Hausverwaltung", "Musterstadt"],
      pageTitle: "3-Zimmer-Wohnung, Lindenstraße 12 – Hausverwaltung Musterstadt",
      nav: ["Mietangebote", "Über uns", "Kontakt"],
      footerAddress: "Marktplatz 3 · Musterstadt",
      footerHours: "Sprechzeiten Mo–Fr 9–17 Uhr",
    });
  });
  it("describes the fictional flat", () => {
    expect(LISTING).toEqual({
      eyebrow: "Mietangebot · Musterstadt",
      title: "3-Zimmer-Wohnung, Lindenstraße 12, Musterstadt",
      facts: ["78 m²", "2. Obergeschoss", "Kaltmiete 950 €", "frei ab sofort"],
      description:
        "Helle Altbauwohnung in einer ruhigen Seitenstraße, mit Balkon zum begrünten Innenhof. Bäckerei, Grundschule und Straßenbahn erreichen Sie in wenigen Gehminuten.",
      featuresHeading: "Ausstattung",
      features: ["Balkon zum Innenhof", "Einbauküche", "Tageslichtbad mit Wanne", "Kellerabteil"],
    });
  });
  it("lists the three steps to moving in", () => {
    expect(STEPS).toEqual({
      heading: "So geht’s",
      items: [
        { title: "Bonität nachweisen", text: "Direkt aus Ihrer Wallet, ohne Unterlagen hochzuladen." },
        { title: "Mietvertrag erhalten", text: "Danach geht es mit dem Mietvertrag weiter." },
        { title: "Einziehen", text: "Die Wohnung ist frei ab sofort." },
      ],
    });
  });
  it("words every state of the check panel", () => {
    expect(CHECK_COPY).toEqual({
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
    });
  });
  it("carries neither the demo notice nor the removed intro sentence", () => {
    const strings = JSON.stringify([SITE, LISTING, STEPS, CHECK_COPY]);
    expect(strings).not.toMatch(/Demo/i);
    expect(strings).not.toContain("keine echte Bonitätsprüfung");
    expect(strings).not.toContain("Bevor wir Ihnen den Mietvertrag schicken");
  });
});

describe("CHECK_COPY.verifying", () => {
  it("is the German busy label shown while the wallet is open", () => {
    expect(CHECK_COPY.verifying).toBe("Wird verifiziert…");
  });
});
