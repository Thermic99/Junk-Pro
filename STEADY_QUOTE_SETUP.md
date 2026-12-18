# Steady Flame quote delivery

The homepage and contact page retain their existing layout and public fields.
Call and text buttons still open the visitor’s dialer or Messages. The separate
online form sends an email only after a the provider accepts it. The server validates fields, discards the hidden spam
field, and limits repeat submissions per IP within each running function instance.
This is a basic control, not a shared rate limit; no CAPTCHA or Cloudflare needed.
Photos are still shared through Messages, not uploaded through the form.

Use Steady Flame's separately approved, verified mail sender and customer
inbox. Never borrow another client's sender, token, or inbox. In Vercel, configure
the following values for the intended environment; keep secrets server-only:

- STEADY_QUOTE_TO: Phillip's approved destination inbox
- STEADY_QUOTE_FROM: verified sending address on the authorized mail domain
- STEADY_RESEND_API_KEY: restricted send-only API key
- STEADY_QUOTE_ONLINE: set to 1 only after correct inbox and sender are verified.
  Leave disabled or use a dedicated test inbox/sender on previews.

Run `node --test test/steady-quote.test.cjs` for fake provider integration tests
(no networks, secrets, or recipients involved). Before release, manually test a
real test inbox and check existing call and text links without calling or sending a text.
Check that the online error state never shows a success message; do not log
contact information or set the analytics event as a conversion without approval.
