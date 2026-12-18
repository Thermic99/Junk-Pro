(() => {
  const quote = window.SteadyQuote = {
    smsURL(data, isiOS) {
      const message = [
        'Hi! I’d like a junk removal quote.', `Name: ${data.name}`, `Pickup ZIP: ${data.zip}`,
        ...(data.phone ? [`Phone: ${data.phone}`] : []), ...(data.email ? [`Email: ${data.email}`] : []),
        `Items: ${data.details}`
      ].join('\n');
      return `sms:+18302854281${isiOS ? '&' : '?'}body=${encodeURIComponent(message)}`;
    }
  };
  let script;
  function turnstile() {
    if (!script) script = new Promise((resolve, reject) => {
      if (window.turnstile) return resolve(window.turnstile);
      const tag = document.createElement('script');
      tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      tag.async = true;
      tag.onload = () => window.turnstile.ready(() => resolve(window.turnstile));
      tag.onerror = () => { tag.remove(); script = null; reject(Error('Spam check unavailable.')); };
      document.head.append(tag);
    });
    return script;
  }
  const clean = form => Object.fromEntries([...new FormData(form)].map(([k,v]) => [k,String(v).trim()]));
  document.querySelectorAll('[data-steady-quote]').forEach(form => {
    const field = name => form.elements.namedItem(name);
    const text = form.querySelector('[value="sms"]');
    const online = form.querySelector('[value="online"]');
    const status = form.querySelector('[data-quote-status]');
    const say = message => { status.textContent = message; };
    const check = form.querySelector('[data-quote-check]');
    let siteKey, widget, requestId, lastPayload, busy = false;
    text.disabled = false;
    fetch('/api/quote',{cache:'no-store',signal:AbortSignal.timeout(5000)})
      .then(r => r.ok ? r.json() : null)
      .then(c => {
        if (c?.enabled && typeof c.siteKey === 'string') { siteKey = c.siteKey; online.disabled = false; }
        else say('Online requests aren’t available right now. You can still call or text.');
      }).catch(() => say('Online requests aren’t available right now. You can still call or text.'));
    function payload(method) {
      const data = clean(form);
      field('name').setCustomValidity(data.name ? '' : 'Please enter your name.');
      field('details').setCustomValidity(data.details ? '' : 'Please describe what needs to be removed.');
      field('phone').setCustomValidity(method === 'online' && !data.phone && !data.email
        ? 'Enter a phone number or email address.' : data.phone && (!/^[\d() +.-]+$/.test(data.phone) ||
          !/^1?\d{10}$/.test(data.phone.replace(/\D/g,''))) ? 'Enter a valid phone number.' : '');
      return form.reportValidity() ? data : null;
    }
    form.addEventListener('input', () => ['phone','name','details'].forEach(k => field(k).setCustomValidity('')));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !event.submitter) return;
      const method = event.submitter.value;
      const data = payload(method);
      if (!data) return;
      if (method === 'sms') {
        say('Tap Send in Messages to send the text. You can attach photos there.');
        window.gtag?.('event','quote_sms_open',{page_source:form.dataset.source});
        const isiOS = /iP(?:hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        window.location.href = quote.smsURL(data,isiOS);
        return;
      }
      if (method !== 'online' || !siteKey) return;
      busy = true;
      online.disabled = true;
      say('Completing a quick spam check…');
      let api, timeout;
      try {
        const limit = new Promise((_, reject) => { timeout = setTimeout(() => reject(Error('Spam check timed out.')), 75000); });
        api = await Promise.race([turnstile(),limit]);
        if (widget !== undefined) { api.remove(widget); widget = undefined; }
        const token = await Promise.race([new Promise((resolve, reject) => {
          widget = api.render(check,{
            sitekey:siteKey,action:'steady_quote',execution:'execute',appearance:'interaction-only',
            callback:resolve,'error-callback':() => reject(Error('Spam check failed.')),
            'expired-callback':() => reject(Error('Spam check expired.')),
            'timeout-callback':() => reject(Error('Spam check timed out.'))
          });
          api.execute(widget);
        }),limit]);
        clearTimeout(timeout);
        const fingerprint = JSON.stringify(data);
        if (fingerprint !== lastPayload) { requestId = crypto.randomUUID(); lastPayload = fingerprint; }
        say('Sending your quote request…');
        const response = await fetch('/api/quote',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...data,source:form.dataset.source,token,requestId}),signal:AbortSignal.timeout(17000)
        });
        const result = await response.json();
        if (!response.ok || result.submitted !== true) throw Error(result.error || 'We could not confirm receipt. Please try again, call or text.');
        form.reset(); lastPayload = undefined; requestId = undefined;
        say('Your request was sent. We’ll get back to you using the contact details you provided.');
        window.gtag?.('event','quote_online_submitted',{page_source:form.dataset.source});
      } catch (err) {
        say(err instanceof Error && !['AbortError','TimeoutError'].includes(err.name) && err.message
          ? err.message + ' You can also call or text us.' : 'We could not confirm receipt. Please try again, call or text.');
      } finally {
        clearTimeout(timeout);
        if (api && widget !== undefined) { api.remove(widget); widget = undefined; }
        busy = false; online.disabled = false;
      }
    });
  });
})();
