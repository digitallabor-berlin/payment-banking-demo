import { SITE } from "@/lib/check-copy.js";

/**
 * The property manager's logo: a roof-and-door mark beside the two-line
 * wordmark. Exposed to assistive technology as one image named after the
 * company, so the mark and the wordmark are not read twice.
 *
 * The mark is drawn in `currentColor`, the roof's accent in `--color-accent`.
 */
export function Logo() {
  return (
    <span className="logo" role="img" aria-label={SITE.company}>
      <svg className="logo-mark" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="1" y="1" width="38" height="38" rx="10" fill="currentColor" />
        <path
          d="M9 19.5 20 10l11 9.5"
          stroke="var(--color-accent)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M12.5 18v12h15V18" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M17.5 30v-6.5h5V30" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
      <span className="logo-wordmark" aria-hidden="true">
        <span className="logo-word-small">{SITE.wordmark[0]}</span>
        <span className="logo-word-large">{SITE.wordmark[1]}</span>
      </span>
    </span>
  );
}
