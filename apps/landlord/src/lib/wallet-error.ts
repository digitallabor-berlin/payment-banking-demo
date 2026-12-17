/** Message of the error thrown when the browser has no `navigator.credentials.get`. */
export const DC_NOT_SUPPORTED = "DC_NOT_SUPPORTED";

interface ErrorLike {
  name?: string;
  message?: string;
  code?: string | number;
  stack?: string;
}

/**
 * Turns whatever the wallet step threw into the German text shown in the
 * recovery area above "QR-Code anzeigen" (not on the failed face): browser
 * unsupported, cancelled or refused by the wallet, or a generic failure. Every variant ends with the error's name, message, code and stack.
 *
 * @param err the thrown value; need not be an Error
 * @returns the message for the recovery area
 */
export function describeWalletError(err: unknown): string {
  const e: ErrorLike = typeof err === "object" && err !== null ? err : {};
  const name = e.name || "Unknown";
  const message = e.message || "Kein Detail verfügbar";
  const code = e.code || "";
  const stack = e.stack || "";
  const detail = `[${name}] ${message}${code ? `\nCode: ${code}` : ""}${stack ? `\nStack: ${stack}` : ""}`;

  if (e.message === DC_NOT_SUPPORTED) {
    return `Ihr Browser unterstützt die Digital Credentials API nicht. Bitte verwenden Sie Chrome 141+ auf einem kompatiblen Gerät.\n\nDetails: ${detail}`;
  }
  if (
    e.name === "NotAllowedError" ||
    e.message?.includes("cancel") ||
    (e.name === "NetworkError" && e.message?.includes("Error retrieving a token"))
  ) {
    return `Der Bonitätsnachweis wurde abgebrochen oder das Wallet hat die Anfrage abgelehnt.\n\nDetails: ${detail}`;
  }
  return `Ein Fehler ist aufgetreten.\n\nDetails: ${detail}`;
}
