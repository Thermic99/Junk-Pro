const { isIP } = require('node:net');
const allowedHosts = env => new Set([
  'www.kerrvillejunk.com', 'kerrvillejunk.com',
  ...(env.VERCEL_ENV === 'preview' && env.VERCEL_URL ? [env.VERCEL_URL] : [])
]);
const isEmail = value => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const config = env => Boolean(env.STEADY_QUOTE_ONLINE === '1' &&
  isEmail(env.STEADY_QUOTE_TO || '') && isEmail(env.STEADY_QUOTE_FROM || '') &&
  env.STEADY_RESEND_API_KEY);

function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const limits = { name: 80, phone: 24, email: 160, address: 180, details: 1200, service: 24, timeline: 16, contactMethod: 5, source: 12, fax: 32, requestId: 36 };
  const result = {};
  for (const [key, max] of Object.entries(limits)) {
    const v = body[key] ?? '';
    if (typeof v !== 'string' || v.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)) return null;
    result[key] = v.trim();
  }
  if (!result.name || /[\r\n]/.test(result.name) || !result.details ||
      !result.address || !['home','contact'].includes(result.source) ||
      !result.phone || result.fax ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result.requestId)) return null;
  if (result.email && !isEmail(result.email)) return null;
  if (result.phone && (!/^[\d() +.-]+$/.test(result.phone) || !/^1?\d{10}$/.test(result.phone.replace(/\D/g,'')))) return null;
  const services = ['furniture','appliance','hot-tub','construction','estate','garage','commercial','other'];
  const timelines = ['same-day','tomorrow','this-week','next-week','flexible'];
  if (result.source === 'contact' &&
      (!services.includes(result.service) || !timelines.includes(result.timeline) ||
       !['phone','text','email'].includes(result.contactMethod))) return null;
  if (result.contactMethod === 'email' && !result.email) return null;
  if (result.source === 'home' && (result.service || result.timeline || result.contactMethod)) return null;
  return result;
}

// Lightweight per-instance protection. No IPs are persisted or logged.
function makeRateLimiter(now = Date.now) {
  const buckets = new Map();
  const interval = 10 * 60 * 1000;
  const cap = 1024;
  return req => {
    const value = req.headers['x-vercel-forwarded-for'];
    const ip = typeof value === 'string' && isIP(value) ? value : 'unknown';
    const time = now();
    let bucket = buckets.get(ip);
    if (!bucket || bucket.until <= time) {
      if (buckets.size >= cap) {
        for (const [key, entry] of buckets) if (entry.until <= time) buckets.delete(key);
        if (buckets.size >= cap) return 60;
      }
      bucket = { until: time + interval, count: 0 };
      buckets.set(ip, bucket);
    }
    if (bucket.count >= 5) return Math.ceil((bucket.until - time) / 1000);
    bucket.count++;
    return 0;
  };
}

function createHandler(env = process.env, fetcher = fetch, rateLimit = makeRateLimiter()) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') return res.status(200).json({ enabled:config(env) });
    if (req.method !== 'POST') { res.setHeader('Allow','GET, POST'); return res.status(405).json({ error:'Method not allowed.' }); }
    if (!config(env)) return res.status(503).json({ error:'Online quotes are unavailable. Please call or text.' });
    const hosts = allowedHosts(env);
    let origin;
    try { origin = new URL(req.headers.origin || ''); } catch { return res.status(403).json({ error:'Please use the quote form on our website.' }); }
    if (origin.protocol !== 'https:' || origin.port || !hosts.has(origin.hostname) || origin.hostname !== req.headers.host) return res.status(403).json({ error:'Please use the quote form on our website.' });
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') return res.status(415).json({ error:'Please use the quote form on our website.' });
    if (Number(req.headers['content-length']) > 8000) return res.status(413).json({ error:'Your message is too long.' });
    let body = req.body;
    if (typeof body === 'string') {
      if (Buffer.byteLength(body) > 8000) return res.status(413).json({ error:'Your message is too long.' });
      try { body = JSON.parse(body); } catch { return res.status(400).json({ error:'Check the quote details and try again.' }); }
    }
    if (!body || Buffer.byteLength(JSON.stringify(body)) > 8000) return res.status(400).json({ error:'Check the quote details and try again.' });
    const lead = validate(body);
    if (!lead) return res.status(400).json({ error:'Check the quote details and try again.' });
    const retryAfter = rateLimit(req);
    if (retryAfter) {
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({error:'Too many quote requests. Try again in a few minutes, or call or text us.'});
    }
    try {
      const text = ['New Steady Flame website quote','',`Name: ${lead.name}`,`Phone: ${lead.phone || 'Not provided'}`,`Email: ${lead.email || 'Not provided'}`,`Service address: ${lead.address}`,`Page: ${lead.source === 'home' ? 'Homepage' : 'Contact'}`,...(lead.service ? [`Service: ${lead.service}`,`Timing: ${lead.timeline}`,`Preferred reply: ${lead.contactMethod}`] : []),'','Items to remove:',lead.details].join('\n');
      const delivery = await fetcher('https://api.resend.com/emails',{
        method:'POST', headers:{Authorization:`Bearer ${env.STEADY_RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`steady-quote-${lead.requestId}`},
        body:JSON.stringify({from:env.STEADY_QUOTE_FROM,to:[env.STEADY_QUOTE_TO],subject:'New Steady Flame website quote',text,...(lead.email ? {reply_to:lead.email} : {})}),
        signal:AbortSignal.timeout(7500)
      });
      const acknowledgement = delivery.ok ? await delivery.json() : null;
      if (typeof acknowledgement?.id !== 'string' || !acknowledgement.id) return res.status(502).json({error:'We could not confirm receipt. Try again, or call or text us.'});
      return res.status(200).json({submitted:true});
    } catch {
      return res.status(502).json({error:'We could not confirm receipt. Try again, or call or text us.'});
    }
  };
}
module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.validate = validate;
module.exports.makeRateLimiter = makeRateLimiter;
