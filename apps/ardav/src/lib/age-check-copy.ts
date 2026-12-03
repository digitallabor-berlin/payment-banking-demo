/** Fixed German strings of the age-check sheet. */
export const AGE_CHECK_COPY = {
  preparing: "Altersnachweis wird vorbereitet…",
  scanQr: "Scannen Sie diesen Code mit der Wallet-App auf Ihrem Smartphone.",
  waiting: "Warte auf Ihre Wallet…",
  openInWallet: "In Wallet öffnen",
  showQr: "QR-Code anzeigen",
  qrAlt: "QR-Code für den Altersnachweis",
} as const;

/**
 * Explains a failed age check to the holder.
 *
 * @param reason the session's failure reason, if any.
 * @param requiredAge the age the film needs, 16 or 18; only used in the
 *   `age_not_confirmed` text.
 * @returns the German message; unknown reasons, `not_verified` and undefined
 *   give the generic one so internal reason names never reach the screen.
 */
export function ageCheckFailureMessage(reason: string | undefined, requiredAge: number): string {
  switch (reason) {
    case "age_not_confirmed":
      return `Ihr Nachweis bestätigt nicht, dass Sie mindestens ${requiredAge} Jahre alt sind.`;
    case "expired":
      return "Die Anfrage ist abgelaufen. Bitte versuchen Sie es erneut.";
    case "foundry_unavailable":
      return "Der Altersnachweis ist gerade nicht erreichbar. Bitte versuchen Sie es später erneut.";
    default:
      return "Ihr Nachweis konnte nicht bestätigt werden.";
  }
}
