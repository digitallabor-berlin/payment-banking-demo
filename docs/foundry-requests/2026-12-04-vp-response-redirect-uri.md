# foundry: send the wallet back to the browser after a same-device presentation

A request to foundry's maintainers, written from `payment-banking-demo`
on 2026-12-04. Nothing here is implemented. foundry is a separate repository.

## The problem

Here is a same-device presentation over `request_uri`, the deep link or QR path:

1. The page opens the wallet on the same phone.
2. The wallet POSTs its answer to foundry's `/vp/response/{id}` (`direct_post.jwt`).
3. The wallet stays open. Nothing sends the user back to the browser.

The person has to switch back by hand. The page should then show the result,
because the relying party (RP) polls foundry's admin API anyway. That is
expected from the code, not observed.

Observed 2026-12-04 with s-you on iOS against ardav (port 3002) and a local
foundry. s-you can follow a redirect: its send step reports a redirect URL
when the response carries one. foundry never sends one.

## Why foundry cannot do it today

- `post_response_handler` (`crates/foundry/src/server.rs`, `/vp/response/{id}`)
  answers 200 with the `VerificationResult` as JSON. The body never contains a
  `redirect_uri`.
- `CreateVerificationRequest` (admin API) has `dcql_query`, `named_query_ref`,
  `transaction_data` and `transport`. Nothing lets the RP say where the user
  should land.

## What OpenID4VP 1.0 says

Line numbers refer to foundry's vendored
`docs/specs/openid-4-verifiable-presentations-1_0.md`.

- **L1276–1301, Response Mode `direct_post`:**
  - The Response URI answers 200 with a JSON object.
  - The object MAY carry `redirect_uri`. When present, "the Wallet MUST redirect
    the user agent to this URI".
  - The redirect URI MUST contain "a fresh, cryptographically random value", 128
    bits or more recommended, so that only the receiver of the redirect can fetch
    the response.
  - "The Wallet MUST ignore any unrecognized parameters", so adding a member to
    the existing body is compatible.
- **L1848–1862, Session Fixation:** `direct_post` without a redirect is open to
  session fixation. An attacker relays a request to a victim's wallet and
  collects the result on their own verifier. The defence: the Response URI puts a
  fresh **Response Code** into the redirect URI, and the RP's frontend must
  present that code before the result is released. The defence does not apply
  cross-device, because there is no browser session on the phone.
- **L1668ff, implementation considerations (steps 6–8):** the Response URI
  creates the `response_code`, returns `redirect_uri` with it, and the RP backend
  later passes the `response_code` together with its transaction id to fetch the
  response.

## Proposed change

1. **Admin API:** an optional `redirect_uri` on `CreateVerificationRequest`.
   - Stored with the transaction.
   - Rejected for the DC API transports (`dc_api`, `dc_api_signed`), where the
     browser gets the answer directly and nothing redirects.
   - Absent means today's behaviour exactly.
2. **Wallet-facing response:** when the transaction has a `redirect_uri`,
   `/vp/response/{id}` generates a fresh `response_code` (128 bits or more),
   stores it with the transaction, and adds this to the 200 body:
   ```json
   { "redirect_uri": "<the RP's redirect_uri>#response_code=<code>" }
   ```
   - Do it for errors too: §8.2 allows it, and the user should land back on the
     page either way.
   - Keeping the existing `VerificationResult` members beside it is compatible.
     The note below questions whether they should be there at all.
3. **Binding the result to the code:** the admin status read
   (`GET /admin/verification/requests/{id}`) exposes the stored `response_code`,
   or accepts one and reports whether it matches. The RP backend then releases
   the verdict to the browser only when the browser presents the code it was
   redirected with.

## Open questions for foundry

- **Opt-in or mandatory:** should the RP be able to require the Response Code
  check, or is exposing the code enough and enforcement left to the RP?
  Cross-device flows cannot present a code, so it cannot be mandatory per
  verifier.
- **Allowed `redirect_uri` values:** the admin API is trusted, but an allowlist
  in config (`verifier.allowed_redirect_uris` or similar) would stop a
  misconfigured RP from sending wallets to an arbitrary site.
- **Fragment or query:** where the code goes. The spec's example uses the
  fragment, which keeps it out of server logs and `Referer`.
- **The current response body:** today the wallet receives the full
  `VerificationResult`, including the disclosed claims. The wallet holds those
  already, but spec §8.2 asks only for a JSON object, so the body could shrink
  to `{}` or `{ "redirect_uri": … }`.

## What the RPs here would do with it

- **ardav** would pass a landing URL such as
  `https://<ardav-origin>/?age_check=<id>`, then read the `response_code` from
  the fragment and forward it with its next poll. The in-memory session already
  keys on foundry's verification id.
- **The bank and the shop** have the same gap on their same-device deep-link
  paths and would adopt it the same way.

None of this is built until foundry offers it. Until then a same-device
presentation over `request_uri` ends in the wallet, and the person switches back
to the browser by hand.
