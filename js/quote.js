(() => {
  const clean = form => Object.fromEntries([...new FormData(form)].map(([k,v]) => [k,String(v).trim()]));
  document.querySelectorAll('[data-steady-quote]').forEach(form => {
    const online = form.querySelector('[value="online"]');
    const status = form.querySelector('[data-quote-status]');
    const say = message => { status.textContent = message; };
    let enabled = false, requestId, lastPayload, busy = false;
    fetch('/api/quote',{cache:'no-store',signal:AbortSignal.timeout(5000)})
      .then(r => r.ok ? r.json() : null)
      .then(c => {
        if (c?.enabled === true) { enabled = true; online.disabled = false; }
        else say('Online requests aren’t available right now. You can still call or text.');
      }).catch(() => say('Online requests aren’t available right now. You can still call or text.'));
    function payload() {
      const f = clean(form);
      return { name:f.name, phone:f.phone, email:f.email, address:f.address,
        details:f.details || f.description, service:f.service || '', timeline:f.timeline || '',
        contactMethod:f['contact-method'] || '', fax:f.fax };
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !enabled || !form.reportValidity()) return;
      const data = payload();
      if (!data.name || !data.details || !data.address ||
          !/^[\d() +.-]+$/.test(data.phone) || !/^1?\d{10}$/.test(data.phone.replace(/\D/g,'')) ||
          (data.contactMethod === 'email' && !data.email)) {
        say('Check your name, address, phone number, job details and preferred contact information.');
        return;
      }
      busy = true;
      online.disabled = true;
      try {
        const fingerprint = JSON.stringify(data);
        if (fingerprint !== lastPayload) { requestId = crypto.randomUUID(); lastPayload = fingerprint; }
        say('Sending your quote request…');
        const response = await fetch('/api/quote',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...data,source:form.dataset.source,requestId}),signal:AbortSignal.timeout(12000)
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.submitted !== true) throw Error(result.error || 'We could not confirm receipt. Please try again, call or text.');
        form.reset(); lastPayload = undefined; requestId = undefined;
        say('Your request was sent. We’ll get back to you using the contact details you provided.');
        window.gtag?.('event','quote_online_submitted',{page_source:form.dataset.source});
      } catch (err) {
        say(err instanceof Error && !['AbortError','TimeoutError'].includes(err.name) && err.message
          ? err.message : 'We could not confirm receipt. Please try again, call or text.');
      } finally {
        busy = false; online.disabled = false;
      }
    });
  });
})();
