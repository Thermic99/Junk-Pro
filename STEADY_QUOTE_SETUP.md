# Steady Flame quote delivery

The homepage and contact page offer a dialer, a prefilled Messages draft
(customer taps Send), and a first-party quote form whose server sends an email.
Photos are attached by the visitor in Messages, not uploaded to the site.

Use Steady Flame's separately approved, verified mail sender and customer
inbox. Never borrow another client's sender, token, or inbox. In Vercel, configure
the following values for the intended environment; keep secrets server-only:

- STEADY_QUOTE_TO: Phillip's approved destination inbox
- STEADY_QUOTE_FROM: verified sending address on the authorized mail domain
- STEADY_RESEND_API_KEY: restricted send-only API key
- STEADY_TURNSTILE_SITE_KEY / STEADY_TURNSTILE_SECRET_KEY: Turnstile widget keys.
  Allow the intended hostname; the backend verifies hostname and action.
- STEADY_QUOTE_ONLINE: set to 1 only after correct inbox and sender are verified.
  Leave disabled or use a dedicated test inbox/sender on previews.

Run `node --test test/steady-quote.test.cjs` for fake provider integration tests
(no networks, secrets, or recipients involved). Before release, manually test a
real test inbox and the SMS composer on iOS and Android without sending a text.
Check that the online error state never shows a success message; do not log
contact information or set the analytics event as a conversion without approval.
