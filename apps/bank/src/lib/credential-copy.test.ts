import { describe, expect, it } from "vitest";
import {
  BADGE_CLASS,
  DIALOG_COPY,
  FACE_COPY,
  dialogCopy,
  faceCopy,
  walletActionLabel,
  type CredentialKind,
  type IssuanceFlavour,
} from "./credential-copy.js";
import { stateCopy, type CardFaceState } from "./card-state.js";
import { MESSAGES } from "./i18n/messages.js";

const STATES: CardFaceState[] = ["none", "offered", "active"];
const KINDS: CredentialKind[] = [
  "card",
  "age",
  "wero",
  "authenticator",
  "creditworthiness",
];
const FLAVOURS: IssuanceFlavour[] = [
  "card-eudi",
  "card-google",
  "age-eudi",
  "age-google",
  "wero-eudi",
  "authenticator-eudi",
  "creditworthiness-eudi",
];

describe("FACE_COPY", () => {
  it("covers every face state for every credential kind", () => {
    for (const kind of KINDS) {
      for (const state of STATES) {
        const copy = faceCopy("de", kind, state);
        expect(copy.badge.length).toBeGreaterThan(0);
        expect(copy.explain.length).toBeGreaterThan(0);
      }
    }
  });

  it("is what card-state's stateCopy still exposes for the card", () => {
    // stateCopy is the card's own accessor and predates this module; it must
    // keep returning the same object rather than a parallel copy of it.
    for (const state of STATES) {
      expect(stateCopy("de", state)).toEqual(FACE_COPY.de.card[state]);
    }
  });

  it("is keyed by kind, not by credential type id", () => {
    // The girocard is issued in two formats behind ONE tile with ONE badge.
    // Keying this by type id would duplicate every card string and let the two
    // formats' copy drift apart for no reason a user could ever observe.
    expect(Object.keys(FACE_COPY.de).sort()).toEqual([...KINDS].sort());
    expect(Object.keys(FACE_COPY.en).sort()).toEqual([...KINDS].sort());
  });

  it("describes Wero as its own instrument, not as a card", () => {
    // Wero is not a girocard format — it has its own tile — so sharing the
    // card's copy would name the wrong instrument on the wrong artwork.
    for (const state of ["none", "active"] as const) {
      for (const locale of ["de", "en"] as const) {
        expect(faceCopy(locale, "wero", state).explain).not.toBe(
          faceCopy(locale, "card", state).explain,
        );
        expect(faceCopy(locale, "wero", state).explain).not.toBe(
          faceCopy(locale, "age", state).explain,
        );
      }
    }
  });

  it("names Wero in its own explanations, in both languages", () => {
    for (const state of ["none", "active"] as const) {
      for (const locale of ["de", "en"] as const) {
        expect(faceCopy(locale, "wero", state).explain).toMatch(/Wero/);
      }
    }
  });

  it("describes the authenticator as neither a card nor an age credential", () => {
    // The nearest miss is the age credential: both attest the person and
    // neither can pay. One asserts an age and the other an identity, so a
    // shared sentence would be wrong about one of them.
    for (const state of ["none", "active"] as const) {
      for (const locale of ["de", "en"] as const) {
        for (const other of ["card", "age", "wero"] as const) {
          expect(faceCopy(locale, "authenticator", state).explain).not.toBe(
            faceCopy(locale, other, state).explain,
          );
        }
      }
    }
  });

  it("names the Sparkassen Authenticator in its own explanations, in both languages", () => {
    for (const state of ["none", "active"] as const) {
      for (const locale of ["de", "en"] as const) {
        expect(faceCopy(locale, "authenticator", state).explain).toMatch(
          /Sparkassen Authenticator/,
        );
      }
    }
  });

  it("shares the offered instruction with the authenticator too", () => {
    // A fourth copy of a sentence that does not name its subject would be
    // pointless drift waiting to happen.
    expect(faceCopy("en", "authenticator", "offered").explain).toBe(
      "Confirm the offer in your wallet app.",
    );
    expect(faceCopy("de", "authenticator", "offered").explain).toBe(
      "Bestätigen Sie das Angebot in Ihrer Wallet-App.",
    );
  });

  it("reuses the shared badges for the authenticator as well", () => {
    for (const state of STATES) {
      for (const locale of ["de", "en"] as const) {
        expect(faceCopy(locale, "authenticator", state).badge).toBe(
          faceCopy(locale, "card", state).badge,
        );
      }
    }
  });

  it("reuses the shared badges for Wero rather than inventing new ones", () => {
    // The badge answers "is it in a wallet", which is the same question for
    // every credential. A third wording would be drift, not information.
    for (const state of STATES) {
      for (const locale of ["de", "en"] as const) {
        expect(faceCopy(locale, "wero", state).badge).toBe(
          faceCopy(locale, "card", state).badge,
        );
      }
    }
  });

  it("explains the two credentials differently wherever the subject differs", () => {
    // The 'offered' instruction is deliberately shared -- see below -- so the
    // distinction is asserted on the two states that describe the subject.
    for (const state of ["none", "active"] as const) {
      expect(faceCopy("de", "age", state).explain).not.toBe(
        faceCopy("de", "card", state).explain,
      );
    }
  });

  it("shares the offered instruction between both credentials, on purpose", () => {
    // Both say "confirm the offer in your wallet app" -- the sentence does not
    // name its subject, so duplicating it per kind would be pointless drift
    // waiting to happen. Asserted so a future edit to one is a failing test
    // rather than a silent divergence.
    expect(faceCopy("de", "card", "offered").explain).toBe(
      "Bestätigen Sie das Angebot in Ihrer Wallet-App.",
    );
    expect(faceCopy("de", "age", "offered").explain).toBe(
      "Bestätigen Sie das Angebot in Ihrer Wallet-App.",
    );
  });

  it("shares the offered instruction in English too", () => {
    expect(faceCopy("en", "card", "offered").explain).toBe(
      "Confirm the offer in your wallet app.",
    );
    expect(faceCopy("en", "age", "offered").explain).toBe(
      "Confirm the offer in your wallet app.",
    );
  });

  it("shares that same offered instruction with Wero, in both languages", () => {
    // The sentence does not name its subject, so a third copy of it would be
    // pointless drift waiting to happen.
    expect(faceCopy("en", "wero", "offered").explain).toBe(
      "Confirm the offer in your wallet app.",
    );
    expect(faceCopy("de", "wero", "offered").explain).toBe(
      "Bestätigen Sie das Angebot in Ihrer Wallet-App.",
    );
  });

  it("invites a re-add from the active state, in both languages", () => {
    // The active tile is not a dead end: the button offers "add again", so the
    // explanation must not read as though the credential is now untouchable.
    for (const kind of KINDS) {
      expect(faceCopy("en", kind, "active").explain).toMatch(/again/i);
      expect(faceCopy("de", kind, "active").explain).toMatch(/erneut/i);
    }
  });

  it("uses the German the card tile shipped with", () => {
    expect(faceCopy("de", "card", "none").explain).toBe(
      "Fügen Sie diese Karte Ihrem Wallet hinzu, um online zu bezahlen.",
    );
    expect(faceCopy("de", "card", "active").badge).toBe("Im Wallet");
  });

  it("does not name a single wallet in either credential's active state", () => {
    // Both credentials can reach a wallet through either of their tile's two
    // buttons, and each tile shows one badge for both. Saying "EUDI Wallet"
    // here would be wrong half the time.
    for (const kind of KINDS) {
      expect(faceCopy("en", kind, "active").explain).not.toMatch(/EUDI/);
      expect(faceCopy("de", kind, "active").explain).not.toMatch(/EUDI/);
    }
  });

  it("names no wallet scheme in ANY state, not just the active one", () => {
    // The exclusion above is about which of a tile's two buttons delivered the
    // credential, and so only ever covered `active`. This one is about
    // vocabulary: the tiles say "your wallet" and never name a scheme, so the
    // `none` state — which used to read "your EUDI Wallet" — cannot drift back.
    for (const locale of ["de", "en"] as const) {
      for (const kind of KINDS) {
        for (const state of STATES) {
          const { explain } = faceCopy(locale, kind, state);
          expect(explain, `${locale}/${kind}/${state}`).not.toMatch(/EUDI/);
          expect(explain, `${locale}/${kind}/${state}`).not.toMatch(/Google/);
        }
      }
    }
  });
});

describe("DIALOG_COPY", () => {
  it("uses the card dialog's German strings for the wallet handover", () => {
    expect(dialogCopy("de", "card-eudi")).toEqual({
      title: "Karte zum Wallet hinzufügen",
      successTitle: "Karte hinzugefügt",
      successBody: "Ihre Karte ist jetzt in Ihrem Wallet.",
      failureBody: "Die Karte konnte nicht hinzugefügt werden.",
    });
  });

  it("names no wallet scheme in ANY flavour's success body", () => {
    // Generalises what used to hold for the `-google` flavours alone, and the
    // reason was never about Google: an OpenID4VCI offer is answered by
    // whichever wallet the device hands it to, so no success body can name the
    // recipient. The `-eudi` flavours were the exception contradicting that.
    for (const locale of ["de", "en"] as const) {
      for (const flavour of FLAVOURS) {
        const { successBody } = dialogCopy(locale, flavour);
        expect(successBody, `${locale}/${flavour}`).not.toMatch(/EUDI/);
        expect(successBody, `${locale}/${flavour}`).not.toMatch(/Google/);
      }
    }
  });

  it("names Google Wallet in the Google flavour's title, in both languages", () => {
    // The whole reason this dimension exists: a dialog reading "Add card to
    // EUDI Wallet" over a handover started from a Google Wallet badge is wrong.
    expect(dialogCopy("en", "card-google").title).toBe(
      "Add card to Google Wallet",
    );
    expect(dialogCopy("de", "card-google").title).toBe(
      "Karte zu Google Wallet hinzufügen",
    );
  });

  it("never claims a specific wallet received the credential", () => {
    // An OpenID4VCI offer can be answered by any wallet on the device. The
    // title states an intent, which is knowable; the success body would be
    // stating an outcome, which is not.
    for (const locale of ["de", "en"] as const) {
      expect(dialogCopy(locale, "card-google").successBody).not.toMatch(
        /Google/,
      );
    }
  });

  it("gives the two card flavours different titles but the same failure", () => {
    for (const locale of ["de", "en"] as const) {
      const eudi = dialogCopy(locale, "card-eudi");
      const google = dialogCopy(locale, "card-google");
      expect(eudi.title).not.toBe(google.title);
      // Both failed to add the same card. A different sentence would imply a
      // difference the user has no way to act on.
      expect(eudi.failureBody).toBe(google.failureBody);
    }
  });

  it("names Google Wallet in the age credential's Google title too", () => {
    expect(dialogCopy("en", "age-google").title).toBe(
      "Add age verification to Google Wallet",
    );
    expect(dialogCopy("de", "age-google").title).toBe(
      "Altersnachweis zu Google Wallet hinzufügen",
    );
  });

  it("gives the two age flavours different titles but the same failure", () => {
    for (const locale of ["de", "en"] as const) {
      const eudi = dialogCopy(locale, "age-eudi");
      const google = dialogCopy(locale, "age-google");
      expect(eudi.title).not.toBe(google.title);
      expect(eudi.failureBody).toBe(google.failureBody);
    }
  });

  it("never claims a specific wallet received the age credential either", () => {
    // Same reason as the card: an OpenID4VCI offer can be answered by any
    // wallet on the device, so the success body cannot name one.
    for (const locale of ["de", "en"] as const) {
      expect(dialogCopy(locale, "age-google").successBody).not.toMatch(
        /Google/,
      );
      expect(dialogCopy(locale, "age-google").successBody).not.toMatch(/EUDI/);
    }
  });

  it("keeps the age and card subjects distinct in every Google-flavour string", () => {
    for (const locale of ["de", "en"] as const) {
      const card = DIALOG_COPY[locale]["card-google"];
      const age = DIALOG_COPY[locale]["age-google"];
      for (const key of Object.keys(card) as (keyof typeof card)[]) {
        expect(card[key]).not.toBe(age[key]);
      }
    }
  });

  it("names a plain wallet in Wero's title, in both languages", () => {
    // Wero has ONE button, so naming the scheme here would have been
    // defensible — the title states an intent the bank does have. It says
    // "wallet" anyway, so the whole app speaks one vocabulary.
    expect(dialogCopy("en", "wero-eudi").title).toBe("Add Wero to wallet");
    expect(dialogCopy("de", "wero-eudi").title).toBe(
      "Wero zum Wallet hinzufügen",
    );
  });

  it("gives Wero its own subject in every dialog string", () => {
    for (const locale of ["de", "en"] as const) {
      const wero = DIALOG_COPY[locale]["wero-eudi"];
      for (const other of ["card-eudi", "age-eudi"] as const) {
        const copy = DIALOG_COPY[locale][other];
        for (const key of Object.keys(wero) as (keyof typeof wero)[]) {
          expect(wero[key]).not.toBe(copy[key]);
        }
      }
    }
  });

  it("names a plain wallet in the authenticator's title, in both languages", () => {
    expect(dialogCopy("en", "authenticator-eudi").title).toBe(
      "Add Sparkassen Authenticator to wallet",
    );
    expect(dialogCopy("de", "authenticator-eudi").title).toBe(
      "Sparkassen Authenticator zum Wallet hinzufügen",
    );
  });

  it("gives the authenticator its own subject in every dialog string", () => {
    for (const locale of ["de", "en"] as const) {
      const auth = DIALOG_COPY[locale]["authenticator-eudi"];
      for (const other of ["card-eudi", "age-eudi", "wero-eudi"] as const) {
        const copy = DIALOG_COPY[locale][other];
        for (const key of Object.keys(auth) as (keyof typeof auth)[]) {
          expect(auth[key]).not.toBe(copy[key]);
        }
      }
    }
  });

  it("has no Google flavour for the authenticator either", () => {
    // Offered for the EUDI Wallet only, so a second flavour would be copy for
    // a button that does not exist.
    for (const locale of ["de", "en"] as const) {
      expect(Object.keys(DIALOG_COPY[locale])).not.toContain(
        "authenticator-google",
      );
    }
  });

  it("has no Google flavour for Wero at all", () => {
    // Wero is offered for the EUDI Wallet only, so a wero-google flavour would
    // be copy for a button that does not exist.
    for (const locale of ["de", "en"] as const) {
      expect(Object.keys(DIALOG_COPY[locale])).not.toContain("wero-google");
    }
  });

  it("covers every flavour in both locales", () => {
    for (const locale of ["de", "en"] as const) {
      expect(Object.keys(DIALOG_COPY[locale]).sort()).toEqual(
        [...FLAVOURS].sort(),
      );
    }
  });

  it("never reuses a face string for either age dialog", () => {
    const faceStrings = new Set(
      STATES.flatMap((state) => [
        faceCopy("de", "age", state).badge,
        faceCopy("de", "age", state).explain,
      ]),
    );
    // A dialog string equal to a face string would mean one of them is wrong.
    for (const flavour of ["age-eudi", "age-google"] as const) {
      for (const value of Object.values(dialogCopy("de", flavour))) {
        expect(faceStrings.has(value)).toBe(false);
      }
    }
  });

  it("distinguishes the card and age subjects in every dialog string", () => {
    for (const locale of ["de", "en"] as const) {
      const card = DIALOG_COPY[locale]["card-eudi"];
      const age = DIALOG_COPY[locale]["age-eudi"];
      for (const key of Object.keys(card) as (keyof typeof card)[]) {
        expect(card[key]).not.toBe(age[key]);
      }
    }
  });
});

describe("English copy", () => {
  it("uses the English badge for the card", () => {
    expect(faceCopy("en", "card", "none").badge).toBe("Not in wallet");
  });

  it("uses the English badge for the age credential", () => {
    expect(faceCopy("en", "age", "active").badge).toBe("In wallet");
  });

  it("uses the English dialog title for the card", () => {
    expect(dialogCopy("en", "card-eudi").title).toBe("Add card to wallet");
  });

  it("distinguishes the two subjects in the English dialog", () => {
    expect(dialogCopy("en", "card-eudi").successTitle).not.toBe(
      dialogCopy("en", "age-eudi").successTitle,
    );
  });
});

describe("BADGE_CLASS", () => {
  it("has a class for every face state", () => {
    for (const state of STATES) {
      expect(BADGE_CLASS[state].length).toBeGreaterThan(0);
    }
  });
});

describe("walletActionLabel", () => {
  it("offers to add when nothing is in the wallet", () => {
    expect(walletActionLabel("en", "none", false)).toBe(
      MESSAGES.en.issuance.addToWallet,
    );
  });

  it("offers to add again once the credential is live", () => {
    // Re-issuance is permitted everywhere behind the UI, so an active
    // credential gets its own label rather than a disabled button.
    expect(walletActionLabel("en", "active", false)).toBe(
      MESSAGES.en.issuance.addAgain,
    );
  });

  it("reports progress while a request is in flight, whatever the state", () => {
    for (const state of STATES) {
      expect(walletActionLabel("de", state, true)).toBe(
        MESSAGES.de.issuance.preparing,
      );
    }
  });

  it("is translated", () => {
    expect(walletActionLabel("de", "none", false)).not.toBe(
      walletActionLabel("en", "none", false),
    );
  });
});

describe("the Google Wallet badge's accessible name", () => {
  it("exists in both locales", () => {
    // The badge is artwork whose text is drawn as SVG paths, so this string is
    // never rendered — it is the button's accessible name and nothing else.
    expect(MESSAGES.en.issuance.addToGoogleWallet).toBe("Add to Google Wallet");
    expect(MESSAGES.de.issuance.addToGoogleWallet).toBe(
      "Zu Google Wallet hinzufügen",
    );
  });

  it("names Google Wallet rather than the EUDI Wallet", () => {
    for (const locale of ["de", "en"] as const) {
      expect(MESSAGES[locale].issuance.addToGoogleWallet).toMatch(/Google/);
      expect(MESSAGES[locale].issuance.addToGoogleWallet).not.toMatch(/EUDI/);
    }
  });
});

describe("the wallet button's own label", () => {
  // The Google badge above is the ONE place a scheme is named, because that
  // badge is Google's artwork and its proportions and wording are Google's to
  // set. Every other handover string says "wallet" and nothing more.
  const HANDOVER_KEYS = [
    "addToWallet",
    "addAgain",
    "confirmInApp",
    "openInWallet",
    "scanCode",
  ] as const;

  it("names no wallet scheme, in either locale", () => {
    for (const locale of ["de", "en"] as const) {
      for (const key of HANDOVER_KEYS) {
        expect(
          MESSAGES[locale].issuance[key],
          `${locale}:issuance.${key}`,
        ).not.toMatch(/EUDI/);
      }
    }
  });

  it("names no wallet scheme on the wallet sign-in button either", () => {
    // The dialog this button opens already said "your wallet" throughout, so
    // the button was the last string on that path still naming a scheme.
    for (const locale of ["de", "en"] as const) {
      expect(MESSAGES[locale].login.walletSubmit).not.toMatch(/EUDI/);
    }
  });

  it("still names the scheme in the login chrome, which is deliberate", () => {
    // The footer and the page description name the SCHEME rather than
    // instructing anyone, and the transaction badge sits beside the twelve EU
    // stars. Those are not buttons and they keep the full name on purpose.
    for (const locale of ["de", "en"] as const) {
      expect(MESSAGES[locale].login.walletFooter).toMatch(/EUDI/);
      expect(MESSAGES[locale].meta.description).toMatch(/EUDI/);
    }
  });
});

describe("creditworthiness copy", () => {
  it("names the Bonitätsnachweis in the German face explanation", () => {
    expect(faceCopy("de", "creditworthiness", "none").explain).toMatch(
      /Bonitätsnachweis/,
    );
  });

  it("titles the dialog in both languages", () => {
    expect(dialogCopy("de", "creditworthiness-eudi").title).toBe(
      "Bonitätsnachweis zum Wallet hinzufügen",
    );
    expect(dialogCopy("en", "creditworthiness-eudi").title).toBe(
      "Add proof of creditworthiness to wallet",
    );
  });

  it("gives the credential its own explanation, distinct from the authenticator's", () => {
    for (const state of ["none", "active"] as const) {
      for (const locale of ["de", "en"] as const) {
        expect(faceCopy(locale, "creditworthiness", state).explain).not.toBe(
          faceCopy(locale, "authenticator", state).explain,
        );
      }
    }
  });
});
