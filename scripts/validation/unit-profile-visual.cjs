const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '../..');
const output = path.resolve(process.env.GOATLETA_VISUAL_OUTPUT || path.join(root, '.tmp', 'unit-profile-visual'));
fs.mkdirSync(output, {recursive:true});
const { chromium } = require(process.env.GOATLETA_PLAYWRIGHT_PATH || 'playwright');
const app = 'http://localhost:8081';
const organizationId = '96b61b7a-3f5a-472d-978a-db55284e3ff3';
const user = { id: 'f8039102-8ed7-44dc-a680-da89a855f9bf', email: 'coord@example.test', email_confirmed_at: '2026-11-01T00:00:00Z', user_metadata: { name: 'Coordenação QA' }, app_metadata: { provider: 'email', email_verified_hybrid_at: '2026-11-01T00:00:00Z' } };
const unit = 'Capão da Imbuia';
const option = { placeId: 'geoapify-qa-test', name: 'Ginásio Violeta QA', address: 'Rua de Teste, 20 · Capão da Imbuia, Curitiba – PR', provider: 'geoapify', latitude: -25.45, longitude: -49.15 };
const ref = 'ChIJQA_test';
const cover = 'https://qa.example.test/quadra.jpg';
const googleCover = 'https://lh3.googleusercontent.com/qa-quadra';
const phone = '+55 41 3333-1111';
const contrast = (a, b) => {
  const luminance = color => {
    const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(channel => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const [dark, light] = [luminance(a), luminance(b)].sort((first, second) => first - second);
  return (light + 0.05) / (dark + 0.05);
};
const fixture = {organization_id:organizationId,unit_key:'capao da imbuia',
  description:'Quadra poliesportiva coberta para treinos e aulas de voleibol.',
  address:'',surface:'Piso sintético',amenities:['Cobertura','Vestiário'],
  whatsapp:'',instagram:'',cover_url:'',revision:1};
(async () => {
 const browser = await chromium.launch({ channel: process.env.GOATLETA_BROWSER_CHANNEL || 'chrome', headless: true, args: ['--disable-background-networking'] });
 try {
 await Promise.all(['light', 'dark'].map(async theme => {
  let saved = ref, writes = 0, mediaCalls = 0, unitRecord={...fixture};
  const observed = new Set();
  const mediaReadyMs = [];
  const sizes = [['desktop',1272,867],['tablet',834,1194],['amplo',1440,1024],['celular',390,844]];
  const ctx = await browser.newContext({ colorScheme: theme, reducedMotion:'reduce', viewport: {width: 1272, height: 867}, hasTouch: true, serviceWorkers: 'block' });
  await ctx.addInitScript(t => localStorage.setItem('theme_override_v1', JSON.stringify(t)), theme);
  await ctx.route('**/*', r => {
   const q = r.request(), u = new URL(q.url());
   if (u.origin === app) return r.continue();
   if ([cover, googleCover].includes(u.href)) return r.fulfill({path:path.join(root, 'assets/images/welcome_carousel_volei_quadra.jpg'),contentType:'image/jpeg'});
   if (!u.hostname.endsWith('.supabase.co')) return r.abort();
   const reqPath = u.pathname;
   observed.add(reqPath);
   const json = (value, status = 200) => r.fulfill({status, json: value, headers: {'Access-Control-Allow-Origin': app, 'Access-Control-Allow-Headers':'*', 'Access-Control-Allow-Methods':'GET, HEAD, POST, OPTIONS'}});
   if (q.method() === 'OPTIONS') return json({});
   if (reqPath === '/auth/v1/token') return json({access_token:'geo-qa-token', refresh_token:'geo-qa-refresh', expires_in:3600, user});
   if (reqPath === '/auth/v1/user') return json(user);
   if (reqPath.endsWith('/get_my_organizations')) return json([{id:organizationId, name:'Instituição QA', role_level:100, timezone:'America/Sao_Paulo'}]);
   if (reqPath.endsWith('/get_organization_profile')) return json([{organization_id:organizationId, name:'Instituição QA', cnpj:'', address:'Rua de Teste, 10'}]);
   if (reqPath.endsWith('/organization_unit_directory')) return json([{name:unit}]);
   if (reqPath.endsWith('/organization_unit_profiles')) {
     assert.equal(u.searchParams.get('organization_id'),'eq.'+organizationId);
     return json([unitRecord]);
   }
   if (reqPath.endsWith('/save_organization_unit_profile')) {
     const body=q.postDataJSON();
     assert.equal(body.p_organization_id,organizationId);
     assert.equal(body.p_unit_name,unit);
     assert.equal(body.p_expected_revision,unitRecord.revision);
     assert.equal(body.p_address,'');
     assert.equal(body.p_whatsapp,'5541999990123');
     assert.equal(body.p_cover_url,cover);
     writes++; unitRecord={...unitRecord,whatsapp:body.p_whatsapp,cover_url:body.p_cover_url,revision:unitRecord.revision+1};
     return json([unitRecord]);
   }
   if (reqPath.endsWith('/organization_unit_places')) return json(saved ? [{unit_key:unit,place_id:saved}] : []);
   if (reqPath.endsWith('/save_organization_unit_place')) {
     const body=q.postDataJSON();
     assert.equal(body.p_organization_id,organizationId);
     assert.equal(body.p_unit_name,unit);
     assert.equal(body.p_place_id,ref);
     assert.equal(body.p_expected_place_id,saved);
     writes++; saved=ref;
     return json([{organization_id:organizationId,unit_name:unit,place_id:saved}]);
   }
   if (reqPath.endsWith('/organization-unit-places')) {
     const body=q.postDataJSON();
     assert.equal(body.organizationId,organizationId);
     assert.equal(body.provider,body.profileContent ? 'google-profile' : undefined);
     if (body.profileContent) {
       assert.equal(body.placeId,ref);
       assert.deepEqual(body.profileContent,{photo:true,phone:true});
       mediaCalls++;
       if (mediaCalls === 1) return json({code:'PLACES_UNAVAILABLE'},503);
       return json({placeId:ref,phone,photo:{uri:googleCover,authors:[{name:'Autor QA',url:'https://www.google.com/maps/contrib/123'}]},attributions:[]});
     }
     if (body.input==='Local indisponível') return json({error:'PLACES_UNAVAILABLE',code:'PLACES_UNAVAILABLE'},503);
     if (body.placeId) {
       assert.equal(body.placeId,ref);
       assert.equal(body.addressOnly,true);
       assert.match(body.sessionToken,/^[0-9a-f-]{36}$/);
       return json({placeId:ref,address:option.address,attributions:[]});
     }
     return json({suggestions:[{placeId:ref,name:option.name,address:'Pinhais, PR'}]});
   }
   if (reqPath.includes('/list-trainer-invites')) return json({invites:[]});
   if (reqPath.includes('platform')) return json(false);
   return json([]);
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(25000);
  const visible = (name) => p.getByRole('button', {name});
  try {
   await p.goto(app+'/login',{waitUntil:'commit',timeout:90000});
   await p.getByLabel('E-mail',{exact:true}).fill(user.email,{timeout:90000});
   await p.getByLabel('Senha',{exact:true}).fill('fixture-qa-only');
   await p.getByRole('button',{name:'Entrar',exact:true}).click();
   await p.waitForURL(u => !['/login','/welcome'].includes(u.pathname));
   await p.goto(app+'/coord/management',{waitUntil:'commit',timeout:90000});
   await p.getByRole('tab',{name:'Instituição',exact:true}).click();
   const open = () => visible('Ver perfil de '+unit).click();
   for (const [label,width,height] of sizes) {
     await p.setViewportSize({width,height});
     await open();
     await p.getByText(unitRecord.description,{exact:true}).waitFor();
     await p.getByText('Como chegar',{exact:true}).waitFor();

     await p.getByText(option.address,{exact:true}).waitFor();
     const load = visible(/Puxar foto e telefone do Google/i);
     await load.waitFor();
     assert.equal(mediaCalls,label === 'desktop' ? 0 : label === 'tablet' ? 2 : label === 'amplo' ? 3 : 4);
     assert.equal(await p.getByText(phone,{exact:true}).count(),0);
     const requestStarted = Date.now();
     if (label === 'amplo') await load.press('Enter');
     else await (label === 'celular' ? load.tap() : load.click());
     if (label === 'desktop') {
       await p.getByRole('alert').filter({ hasText: /consultar/i }).waitFor();
       await visible(/Puxar|Tentar novamente/i).click();
     }
     await p.getByText(phone,{exact:true}).waitFor();
     await p.getByText('Autor QA').waitFor();
     await p.waitForFunction((src)=>Array.from(document.images).some(img=>img.src===src&&img.complete&&img.naturalWidth>0),googleCover);
     mediaReadyMs.push({viewport:label,elapsedMs:Date.now()-requestStarted,retried:label==='desktop'});
     const dialog = p.getByRole('dialog', {name: 'Perfil de '+unit});
     await p.screenshot({path:path.join(output,['ficha-local-editorial',label,theme].join('-')+'.png')});
     assert.equal(await p.getByRole('img',{name:'Google Maps',exact:true}).count(),1);
     const route = p.getByRole('link',{name:'Como chegar, abrir rota no Google Maps',exact:true});
     const contact = p.getByRole('link',{name:/Ligar.*3333-1111/});
     assert.match(await route.getAttribute('href'),/destination_place_id=ChIJQA_test/);
     assert.equal(await contact.getAttribute('href'),'tel:+554133331111');
     const picture = p.getByRole('img', {name:'Foto do local no Google Maps',exact:true});
     const heading = dialog.getByRole('heading',{name:unit,exact:true});
     const [pictureBox, headingBox, routeBox, contactBox] =
       await Promise.all([picture.boundingBox(), heading.boundingBox(), route.boundingBox(), contact.boundingBox()]);
     if (['desktop','amplo'].includes(label)) assert(headingBox.x >= pictureBox.x + pictureBox.width);
     else assert(headingBox.y >= pictureBox.y + pictureBox.height);
     assert(contactBox.x > routeBox.x);
     assert(routeBox.height >= 44 && contactBox.height >= 44);
     if (label === 'amplo') await p.waitForFunction(name => document.activeElement?.textContent === name,unit);
     for (const [action, text] of [[route, 'Como chegar'],[contact,phone]]) {
       const background = await action.evaluate(node => getComputedStyle(node).backgroundColor);
       const foreground = await action.getByText(text,{exact:true}).evaluate(node => getComputedStyle(node).color);
       assert(contrast(foreground,background) >= 4.5, theme + ': contraste de ' + text);
     }
     const bounds=await p.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]);
     assert(bounds[0] <= bounds[1]+1);
     if (label==='celular') {
       await route.focus();
       await p.keyboard.press('Tab');
       await p.waitForFunction(()=>document.activeElement?.getAttribute('href')?.startsWith('tel:'));
       await visible(/Editar perfil/i).click();
       await p.waitForFunction(()=>document.activeElement?.textContent === 'Editar perfil do local');
       const whatsapp = p.getByRole('textbox',{name:/WhatsApp/i});
       await whatsapp.fill('5541999990123');
       await visible('Alterar local no mapa').click();
       await p.waitForFunction(()=>document.activeElement?.textContent === 'Localização no mapa');
       await visible('Voltar à edição do perfil').click();
       await p.waitForFunction(()=>document.activeElement?.getAttribute('aria-label') === 'Alterar local no mapa');
       assert.equal(await whatsapp.inputValue(),'5541999990123');
       await p.getByRole('textbox',{name:/link da foto|url da capa|capa|foto/i}).fill(cover);
       await p.getByRole('dialog').getByRole('button',{name:'Salvar perfil',exact:true}).click();
       await p.waitForFunction(()=>document.activeElement?.getAttribute('aria-label') === 'Editar perfil do local');
       await p.getByText('+5541999990123',{exact:true}).waitFor();
       assert.equal(await p.getByText(phone,{exact:true}).count(),0);
       await p.waitForFunction((src)=>Array.from(document.images).some(img=>img.src===src&&img.complete&&img.naturalWidth>0),cover);
     }
     await visible('Fechar perfil do local').click();
   }
   assert.equal(writes,1);
   assert.equal(mediaCalls,5);
   console.log(JSON.stringify({theme,viewports:sizes.length,writes,externalRequests:0,mediaReadyMs,fixture:true}));
  } catch (e) {
   console.error(theme, p.url(), [...observed].sort(), String(await p.locator('body').innerText({timeout:1000}).catch(()=>'' )).slice(-1300), e.message);
   throw e;
  } finally {await ctx.close();}
 }));
 } finally {await browser.close();}
})().catch(e => {console.error(e.message); process.exitCode=1;});
