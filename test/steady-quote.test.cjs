const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const {createHandler} = require('../api/quote');
const env = {
  STEADY_QUOTE_ONLINE:'1',STEADY_QUOTE_FROM:'quotes@updates.example.com',STEADY_QUOTE_TO:'test@example.com',
  STEADY_RESEND_API_KEY:'test-provider-only',STEADY_TURNSTILE_SITE_KEY:'public-test-key',STEADY_TURNSTILE_SECRET_KEY:'test-turnstile-only'
};
const host = 'www.kerrvillejunk.com';
const lead = {name:'Synthetic Lead',phone:'830-555-0100',email:'synthetic@example.com',address:'123 Synthetic Street, Kerrville, TX 78028',details:'Synthetic couch removal',source:'home',token:'stub-token',requestId:'11bede42-1b1c-422f-baff-388477994ccb'};
async function hit({ override={},settings=env,data=lead,challenge={success:true,hostname:host,action:'steady_quote'},provider={id:'mocked-delivery'},providerStatus=200 }={}) {
 const calls=[];
 const h=createHandler(settings,async (url,opts)=>{
  calls.push({url,opts});
  return new Response(JSON.stringify(calls.length===1 ? challenge : provider),{status:calls.length===1 ? 200 : providerStatus});
 });
 let status,body;
 const res={setHeader(){},status(x){status=x;return this;},json(x){body=x;return this;}};
 await h({method:'POST',headers:{host,origin:'https://'+host,'content-type':'application/json'},body:data,...override},res);
 return {status,body,calls};
}
test('only advertises online when explicitly configured',async()=>{
 assert.deepEqual((await hit({settings:{},override:{method:'GET'}})).body,{enabled:false});
 assert.deepEqual((await hit({override:{method:'GET'}})).body,{enabled:true,siteKey:'public-test-key'});
 assert.equal((await hit({settings:{}})).status,503);
});
test('sends only to configured test recipient and confirms only accepted delivery',async()=>{
 const r=await hit({data:{...lead,to:'not-allowed@example.com'}});
 assert.equal(r.status,200);assert.equal(r.body.submitted,true);assert.equal(r.calls.length,2);
 const mail=JSON.parse(r.calls[1].opts.body);
 assert.deepEqual(mail.to,['test@example.com']);assert.equal(mail.reply_to,lead.email);
 assert.match(mail.text,/Synthetic couch/);
 assert.equal(r.calls[1].opts.headers['Idempotency-Key'],'steady-quote-'+lead.requestId);
 for (const opts of [{providerStatus:429},{provider:{}},{providerStatus:500}]) {
  const no=await hit(opts);assert.equal(no.status,502);assert.notEqual(no.body.submitted,true);
 }
});
test('rejects missing contact, missing address, bad origin and honeypot before email',async()=>{
 for(const data of [{...lead,email:'',phone:''},{...lead,address:''},{...lead,fax:'spam'},{...lead,details:'x'.repeat(1201)}]){
  const r=await hit({data});assert.equal(r.status,400);assert.equal(r.calls.length,0);
 }
 const r=await hit({override:{headers:{host,origin:'https://another.example.com','content-type':'application/json'}}});
 assert.equal(r.status,403);assert.equal(r.calls.length,0);
});
test('checks Turnstile result, exact hostname, and action before sending',async()=>{
 for(const challenge of [{success:false},{success:true,hostname:'another.example.com',action:'steady_quote'},{success:true,hostname:host,action:'elsewhere'}]){
  const r=await hit({challenge});assert.equal(r.status,403);assert.equal(r.calls.length,1);
 }
});
test('contact form sends service, timing and preferred reply', async()=>{
 const data={...lead,source:'contact',service:'construction',timeline:'this-week',contactMethod:'email'};
 const r=await hit({data});
 assert.equal(r.status,200);
 const mail=JSON.parse(r.calls[1].opts.body);
 for(const phrase of [data.address,'Service: construction','Timing: this-week','Preferred reply: email']) assert.ok(mail.text.includes(phrase));
 assert.equal((await hit({data:{...data,email:''}})).status,400);
 assert.equal((await hit({data:{...data,service:'not-an-option'}})).status,400);
});
test('both public forms and the existing call and text links stay in place',()=>{
 for(const [path,fields] of [['index.html',['description']],['contact.html',['details','service','timeline','contact-method']]]){
  const html=fs.readFileSync(path,'utf8');
  for(const item of ['tel:+18302854281','sms:+18302854281','Call and text are the best options for quotes.', 'action="/api/quote" method="POST"','name="name"','name="email"','name="phone"','name="address"','/js/quote.js',...fields.map(f=>'name="'+f+'"')])assert.ok(html.includes(item),path+': '+item);
  assert.ok(!html.includes('wa.me/18302854281'));
 }
 vm.runInNewContext(fs.readFileSync('js/quote.js','utf8'),{document:{querySelectorAll:()=>[]}});
});
