# Test end-to-end di Ritmo v2. Avvio: dalla cartella del repo, "python -m http.server 8765" in un terminale, poi "python tests/e2e.py" in un altro.
# Richiede: pip install playwright && python -m playwright install chromium
import asyncio, json, base64, sys, re, os
from playwright.async_api import async_playwright
BASE='http://localhost:8765/'
PASS='lampone viola treno settembre 42'
SHOTS='tests/shots/'
os.makedirs(SHOTS, exist_ok=True)
remote={'content':None,'sha':0}
errors=[]
fails=[]

def check(name, ok, info=''):
    print(('OK   ' if ok else 'FAIL ') + name + (f' ({info})' if info else ''))
    if not ok: fails.append(name)

SCREENS=[('oggi','oggi'),('diario','diario'),('guida','guida'),('statistiche','stats'),('altro','altro'),('altro/benessere','benessere'),
         ('altro/salute','salute'),('altro/idee','idee'),('altro/trofei','trofei'),('altro/sicurezza','impostazioni'),('guida/tecniche','tecniche'),('altro/toy','toy'),('altro/libreria','libreria'),('altro/fantasie','fantasie')]

async def screens(p, suffix):
    for tab,fn in SCREENS:
        await p.evaluate(f"location.hash='#/{tab}'"); await p.wait_for_timeout(450)
        await p.screenshot(path=f'{SHOTS}{suffix}-{fn}.png', full_page=True)

async def vault(p, expr):
    return await p.evaluate("(async()=>{ const V=await import('./js/vault.js'); return (" + expr + "); })()")

async def refresh(p, hash=None):
    js = (f"location.hash='#/{hash}';" if hash else '') + "(await import('./js/app.js')).App.refresh();"
    await p.evaluate("(async()=>{" + js + "})()"); await p.wait_for_timeout(400)

async def gh(route):
    req=route.request; url=req.url
    if url.endswith('/repos/Alex-2407/ritmo-dati'):
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'private':True}))
    if '/contents/' in url:
        if req.method=='GET':
            if remote['content'] is None: return await route.fulfill(status=404, body='{"message":"Not Found"}', content_type='application/json')
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'sha':str(remote['sha']),'content':base64.b64encode(remote['content'].encode()).decode()}))
        if req.method=='PUT':
            b=json.loads(req.post_data)
            if remote['content'] is not None and b.get('sha')!=str(remote['sha']):
                return await route.fulfill(status=409, body='{}', content_type='application/json')
            remote['content']=base64.b64decode(b['content']).decode(); remote['sha']+=1
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'content':{'sha':str(remote['sha'])}}))
    await route.fulfill(status=500, body='unexpected')

async def device(br, name):
    ctx=await br.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='it-IT')
    await ctx.route('https://api.github.com/**', gh)
    p=await ctx.new_page()
    # Il 404 dell'API GitHub finta al primo sync è previsto; i 4xx/5xx dei file dell'app no.
    p.on('console', lambda m: errors.append(f'{name} console {m.type}: {m.text}') if m.type in ('error','warning') and 'Failed to load resource' not in m.text else None)
    p.on('response', lambda r: errors.append(f'{name} http {r.status}: {r.url}') if r.status >= 400 and r.url.startswith(BASE) else None)
    p.on('pageerror', lambda e: errors.append(f'{name} pageerror: {e}'))
    await p.goto(BASE); await p.wait_for_timeout(600)
    return ctx,p

SEED = r"""
async () => {
  const V = await import('./js/vault.js');
  const day = n => { const d=new Date(); d.setDate(d.getDate()-n); return d; };
  const key = d => d.toISOString().slice(0,10);
  const protos=['breve','classico','lungo','maratona','lento','respiro'];
  const techs=['squeeze','start-stop',null,'dita','respiro-46'];
  for (let i=0;i<70;i++){
    const n = Math.floor(i*1.6 + Math.random()*1.5); const d=day(n); d.setHours([8,15,21,23][i%4], 10);
    const g = i%3===0;
    await V.put('sessions',{id:'s'+i,kind:i%11===0?'partner':'solo',date:d.toISOString(),durationMin:10+(i*7)%40,pace:['calma','normale','intensa'][i%3],orgasm:i%13!==0,intensity:4+(i*5)%7,satisfaction:5+(i*3)%6,edgeCycles:g?(i%5):0,stimuli:['Mani','Lubrificante','Fantasia','Respirazione'].slice(0,1+i%4),notes:'',protocolId:g?protos[i%6]:undefined,techniqueId:g?techs[i%5]:undefined,partner:''});
  }
  for (let i=0;i<24;i++){ const k=key(day(i)); await V.put('checkins',{id:k,day:k,desire:Math.max(1,Math.min(10,Math.round(2+(5.5+(i%5)*0.5-5)*2+Math.random()*2-(i%2)))),energy:4+(i%6),mood:5+(i%4),stress:2+(i*3)%7,sleep:5.5+(i%5)*0.5,training:['pesi','riposo','cardio'][i%3],diet:i%2?'deficit':'mantenimento',alcohol:i%9===0,morningErection:['si','parziale','si','no'][i%4],notes:''}); }
  for (let i=0;i<9;i++) await V.put('kegel',{id:'k'+i,date:day(i).toISOString(),level:1,durationSec:200});
  await V.put('health',{id:'h1',type:'test',title:'Pannello IST completo',date:key(day(340)),result:'negativo',everyMonths:12,notes:''});
  await V.put('health',{id:'h2',type:'scadenza',title:'Preservativi',date:key(day(-20)),notes:''});
  await V.saveSettings({weightKg:84});
  // fase 3: toy, libreria, una voce v1 con il chip "Giocattolo"
  await V.put('toys',{id:'t1',nome:'Masturbatore TPE',tipo:'masturbatore',materiale:'TPE / TPR',prezzo:59.9,acquistato:key(day(200)),voto:8,note:'',pulitoIl:new Date().toISOString(),attivo:true,stato:'attivo'});
  await V.put('toys',{id:'t2',nome:'Anello in silicone',tipo:'anello',materiale:'Silicone',prezzo:12,acquistato:key(day(90)),voto:6,note:'',pulitoIl:new Date().toISOString(),attivo:true,stato:'attivo'});
  await V.put('toys',{id:'t3',nome:'Vibratore per prostata',tipo:'prostata',materiale:'Silicone',prezzo:89,attivo:false,stato:'da comprare',note:'con base svasata'});
  const libs=[['Video lento, pov','video',['pov','lento']],['Audio guidato','audio',['voce','lento']],['Raccolta preferita','sito',['amatoriale']],['Clip coppia','video',['coppia','pov']]];
  for (let j=0;j<libs.length;j++) await V.put('library',{id:'l'+j,titolo:libs[j][0],url:'https://example.com/'+j,tipo:libs[j][1],tag:libs[j][2],voto:6+j,note:'',preferito:j===0,usi:j*3,ultimoUso:null});
  for (let i=0;i<70;i+=4){ const s=V.getRec('sessions','s'+i); await V.put('sessions',{...s,toyIds:i%8===0?['t1']:['t2'],libraryIds:['l'+(i%4)]}); }
  const fants=[['In doccia, acqua calda','Scena scritta dall\'utente: doccia, luce bassa.',['doccia','lento'],8,'solo fantasia'],['Hotel dopo cena','Testo personale di prova.',['coppia','hotel'],9,'idea'],['Mattina presto','Appunto breve.',['mattina'],6,'provata con partner']];
  for (let j=0;j<fants.length;j++) await V.put('fantasies',{id:'f'+j,titolo:fants[j][0],testo:fants[j][1],tag:fants[j][2],voto:fants[j][3],stato:fants[j][4],creata:day(j*9).toISOString()});
  for (let i=2;i<70;i+=6){ const s=V.getRec('sessions','s'+i); await V.put('sessions',{...s,fantasyIds:['f'+(i%3)]}); }
  const s1=V.getRec('sessions','s1'); await V.put('sessions',{...s1,stimuli:['Mani','Giocattolo']});
  return V.list('sessions').length;
}
"""

# Controlli della logica (fase 2) eseguiti nel browser: catalogo e prior condiviso protocollo × tecnica.
UNIT_ALGO = r"""
async () => {
  const A = await import('./js/algo.js'), T = await import('./js/techniques.js');
  const out = [], ok = (n, c, i='') => out.push([n, !!c, String(i)]);
  const ids = T.GUIDED_TECHS.map(t => t.id), cats = new Set(T.CATEGORIE.map(c => c.id));
  ok('catalogo: almeno 17 tecniche complete', T.TECHNIQUES.length >= 17 && T.TECHNIQUES.every(t => t.id && t.nome && cats.has(t.categoria) && t.passi.length >= 3 && t.passi.length <= 6 && t.durata && T.LIVELLI[t.livello]), T.TECHNIQUES.length);
  const need = ['start-stop','squeeze','edging-lungo','respiro-46','presa-piena','dita','rovesciata','lento-veloce','onde','frenulo-glande','lubrificanti','prostata','senza-mani','anello','rovinato','trattenuta','reverse-kegel'];
  ok('catalogo: tutte le tecniche richieste', need.every(T.techById), need.filter(x => !T.techById(x)).join(','));
  ok('prior neutro senza dati', A.pairArms([], ids).every(a => a.a === 1 && a.b === 1));
  const S = [], mk = (p, t, i) => ({ protocolId: p, techniqueId: t, intensity: i });
  for (let i = 0; i < 8; i++) S.push(mk('classico','squeeze',10), mk('lungo',null,6), mk('breve','dita',3));
  const arms = A.pairArms(S, ids), g = (p, t) => arms.find(a => a.protocolId === p && a.techId === t), e = a => 1 + 9*a.a/(a.a+a.b);
  ok('coppia mai provata eredita il prior', g('lungo','squeeze').n === 0 && e(g('lungo','squeeze')) > e(g('lungo','dita')) + 1, `${e(g('lungo','squeeze')).toFixed(2)} vs ${e(g('lungo','dita')).toFixed(2)}`);
  ok('peso del prior limitato', arms.every(a => a.a + a.b - 2 - a.n <= A.PRIOR_MAX + 1e-9));
  ok('consigli: niente avanzate né toy che non hai', !T.suggestableTechIds([], []).some(id => ['prostata','rovinato','anello','senza-mani'].includes(id))
     && T.suggestableTechIds([], [{tipo:'anello'}]).includes('anello') && T.suggestableTechIds([{techniqueId:'prostata'}], []).includes('prostata'));
  ok('i dati della coppia dominano', e(g('classico','squeeze')) > 8.5, e(g('classico','squeeze')).toFixed(2));
  return out;
}
"""

UNIT_URL = r"""
async () => {
  const U = await import('./js/util.js'), V = await import('./js/vault.js');
  const out = [], ok = (n, c, i='') => out.push([n, !!c, String(i)]);
  const good = ['https://example.com/v?id=1', 'http://a.b/c', '  https://example.com/x  '];
  const bad = ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', 'file:///etc/passwd',
               'blob:https://example.com/1', '//evil.com/x', 'example.com', '/relativo', 'https://user:pw@example.com', 'https://', '', null, 'https://ex\u0000ample.com'];
  ok('safeUrl accetta http e https', good.every(u => U.safeUrl(u)?.startsWith('http')), good.map(U.safeUrl).join(' | '));
  const leaked = bad.filter(u => U.safeUrl(u) !== null);
  ok('safeUrl rifiuta javascript:, data:, relativi e credenziali', !leaked.length, leaked.join(' | '));
  const m = V.mergeData({ schema: 1, sessions: { a: { id: 'a', updatedAt: 1, stimuli: ['Giocattolo'] } }, settings: {} }, { schema: 1, sessions: {} });
  ok('migrazione v1: schema 2 e collezioni nuove', m.schema === 2 && m.library && m.fantasies && m.toys && m.sessions.a.stimuli[0] === 'Giocattolo');
  return out;
}
"""

UNIT_STATS = r"""
async () => {
  const A = await import('./js/algo.js'), T = await import('./js/techniques.js');
  const out = [], ok = (n, c, i='') => out.push([n, !!c, String(i)]);
  const d = n => { const x = new Date(); x.setDate(x.getDate() - n); x.setHours(21); return x.toISOString(); };
  const S = [];
  for (let i = 0; i < 6; i++) S.push({ date: d(i * 2), intensity: 9, techniqueId: 'squeeze', orgasm: true });
  for (let i = 0; i < 10; i++) S.push({ date: d(i * 2 + 1), intensity: 6, orgasm: true });
  for (let i = 0; i < 4; i++) S.push({ date: d(30 + i), intensity: 10, techniqueId: 'dita', orgasm: true });
  const ctx = { sessions: S, checkins: [], toys: [], library: [], settings: {} };
  const rows = A.bestFactors(ctx, { techs: T.TECHNIQUES });
  const sq = rows.find(r => r.label === 'Squeeze');
  ok('classifica: differenza con e senza', sq && sq.n === 6 && sq.with === 9 && Math.abs(sq.diff - (9 - 100/14)) < 0.06, sq && `${sq.diff} su ${sq.n}`);
  ok('classifica: niente sotto i 5 casi', !rows.some(r => r.label === 'Solo dita') && rows.every(r => r.n >= 5 && r.nWithout >= 5));
  // sfida: iniziata 8 giorni fa, obiettivo 7, ultimo orgasmo 9 giorni fa
  const C = [{ date: d(9), intensity: 6, orgasm: true }, { date: d(12), intensity: 7, orgasm: true }];
  let st = A.challengeState({ sessions: C, settings: { challenge: { goalDays: 7, startedAt: d(8) } } });
  ok('sfida in corso: obiettivo raggiunto', st.active && !st.ended && st.done && st.days === 8, JSON.stringify(st));
  C.push({ date: new Date(Date.now() - 60000).toISOString(), intensity: 10, orgasm: true });
  st = A.challengeState({ sessions: C, settings: { challenge: { goalDays: 7, startedAt: d(8) } } });
  ok('sfida finita: confronto prima e dopo', st.ended && st.success && st.after === 10 && st.avgBefore === 6.5, JSON.stringify(st));
  const t0 = Date.now(), m0 = new Date(t0); m0.setSeconds(0, 0);
  const same = [{ date: m0.toISOString(), intensity: 8, orgasm: true, updatedAt: t0 - 1000 }];
  ok('sfida: sessione salvata prima dell\'inizio, stesso minuto, non la chiude', !A.challengeState({ sessions: same, settings: { challenge: { goalDays: 7, startedAt: new Date(t0).toISOString() } } }, new Date(t0 + 1000)).ended);
  ok('sfida: sessione salvata dopo l\'inizio, stesso minuto, la chiude', A.challengeState({ sessions: [{ ...same[0], updatedAt: t0 + 500 }], settings: { challenge: { goalDays: 7, startedAt: new Date(t0).toISOString() } } }, new Date(t0 + 1000)).ended);
  ok('sfida disattivata di default', !A.challengeState({ sessions: C, settings: {} }).active);
  const K = Array.from({ length: 12 }, (_, i) => { const x = new Date(); x.setDate(x.getDate() - i); const k = x.toISOString().slice(0, 10); return { day: k, morningErection: 'no' }; });
  ok('erezione al mattino: allarme dopo settimane senza', A.morningTrend(K).absent && !A.morningTrend(K.map((k, i) => ({ ...k, morningErection: i === 3 ? 'si' : 'no' }))).absent);
  const ids = A.TROPHIES.map(t => t.id);
  ok('trofei nuovi', ['tecnica1','tecniche5','tecniche-base','toy1','toy10','lib5','lib10','fant1','fant-provata','sfida1','sfida14','mattino14'].every(x => ids.includes(x)) && new Set(ids).size === ids.length);
  return out;
}
"""

async def main():
    async with async_playwright() as pw:
        br=await pw.chromium.launch()
        c1,p=await device(br,'A')
        await p.screenshot(path=SHOTS+'01-create.png')



        await p.fill('input[aria-label="Nuova passphrase"]',PASS); await p.fill('input[aria-label="Ripeti la passphrase"]',PASS)
        await p.click('text=Crea archivio cifrato'); await p.wait_for_selector('.quick', timeout=15000)
        await p.screenshot(path=SHOTS+'02-today-empty.png')
        # manual entry
        await p.click('.quick button:has-text("Registra")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(450)
        await p.screenshot(path=SHOTS+'03-form.png', full_page=True)
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(500)
        print('after manual:', await p.evaluate("(async()=> (await import('./js/vault.js')).list('sessions').length)()"))
        print('seeded:', await p.evaluate(SEED))
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(300)
        await p.evaluate("(async()=>{ (await import('./js/app.js')).App.refresh() })()"); await p.wait_for_timeout(400)
        await p.screenshot(path=SHOTS+'04-today.png', full_page=True)
        await screens(p, 'm')
        # modalità discreta
        await vault(p, "V.saveSettings({discreet:true})"); await refresh(p, 'oggi')
        lead=await p.inner_text('.quick button.lead')
        check('modalità discreta nasconde i titoli espliciti', 'Edging' not in lead and 'Consigliato ora' in lead, lead.replace('\n',' | '))
        await p.screenshot(path=SHOTS+'04b-today-discreta.png')
        await vault(p, "V.saveSettings({discreet:false})"); await refresh(p)
        check('modalità normale mostra i titoli espliciti', 'Edging' in await p.inner_text('.quick button.lead'))
        # tooltip
        await p.evaluate("location.hash='#/statistiche'"); await p.wait_for_timeout(400)
        await p.hover('.chart-wrap rect[data-tip]'); await p.wait_for_timeout(100)
        print('tip:', await p.inner_text('.tip'))
        # guided session
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(300)
        await p.click('.quick button.lead'); await p.wait_for_selector('.run')
        await p.screenshot(path=SHOTS+'14-run-prep.png')
        await p.click('.run >> text=Inizia il riscaldamento'); await p.wait_for_timeout(300)
        await p.screenshot(path=SHOTS+'15-run-warm.png')
        await p.click('.run >> text=Sono già duro, salta il resto'); await p.wait_for_timeout(200)
        check('anello su canvas', await p.evaluate("(()=>{const c=document.querySelector('.run .ring canvas'); return !!c && c.width>100})()"))
        await p.click('.lv-pad button[data-v="6"]'); await p.wait_for_timeout(700)
        await p.screenshot(path=SHOTS+'16-run-crescita.png')
        cycles=await p.evaluate("document.querySelectorAll('.cycles i').length")
        for c in range(cycles):
            await p.click('.lv-pad button[data-v="8"]'); await p.wait_for_timeout(150)
            if c==0: await p.wait_for_timeout(700); await p.screenshot(path=SHOTS+'17-run-pausa.png')
            await p.click('.lv-pad button[data-v="4"]'); await p.wait_for_timeout(150)
        await p.wait_for_timeout(600); await p.screenshot(path=SHOTS+'18-run-finale.png')
        await p.click('.run >> text=Fatto'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(400)
        print('guided saved:', await p.evaluate("(async()=> (await import('./js/vault.js')).list('sessions').filter(s=>s.edgeCycles&&s.protocolId).slice(-1).length)()"))
        # kegel
        await p.click('.quick button:has-text("Kegel")'); await p.wait_for_timeout(1300)
        await p.screenshot(path=SHOTS+'19-kegel.png'); await p.click('.run >> text=Esci')
        # ---- fase 2: tecniche e coppie protocollo × tecnica ----
        for name, ok, info in await p.evaluate(UNIT_ALGO): check(name, ok, info)
        await p.evaluate("location.hash='#/guida'"); await p.wait_for_timeout(400)
        await p.click('.proto >> nth=0'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(400)
        await p.screenshot(path=SHOTS+'22-scelta-tecnica.png')
        await p.click('.sheet-wrap:not(.out) .sheet .item:has-text("Squeeze")'); await p.wait_for_selector('.run')
        check('sessione guidata mostra la tecnica', 'squeeze' in (await p.inner_text('.run-top')).lower())
        await p.click('.run >> text=Inizia il riscaldamento'); await p.click('.run >> text=Sono già duro, salta il resto')
        await p.click('.lv-pad button[data-v="7"]'); await p.wait_for_timeout(300)
        check('cue della tecnica in salita', 'glande' in (await p.inner_text('.run-center')).lower())
        await p.click('.run .link:has-text("Passi")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet .steps'); await p.wait_for_timeout(400)
        await p.screenshot(path=SHOTS+'23-passi-in-sessione.png'); await p.keyboard.press('Escape'); await p.wait_for_timeout(300)
        await p.click('.run .link:has-text("Vai al finale")'); await p.click('.run >> text=Fatto'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet select')
        check('form precompilato con la tecnica', await p.eval_on_selector('.sheet-wrap:not(.out) .sheet select', 'e=>e.value') == 'squeeze')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(500)
        last = await vault(p, "V.list('sessions').sort((a,b)=>b.updatedAt-a.updatedAt)[0]")
        check('sessione salvata con tecnica', last.get('techniqueId')=='squeeze' and bool(last.get('protocolId')), str(last.get('techniqueId')))
        await p.evaluate("location.hash='#/guida/tecniche'"); await p.wait_for_timeout(400)
        check('catalogo tecniche', await p.evaluate("document.querySelectorAll('main .item').length") >= 17)
        await p.click('main .item:has-text("prostata")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet .safety'); await p.wait_for_timeout(400)
        await p.screenshot(path=SHOTS+'24-scheda-prostata.png', full_page=True)
        check('scheda prostata con regole di sicurezza', 'unghie' in (await p.inner_text('.sheet-wrap:not(.out) .sheet .safety')).lower())
        await p.keyboard.press('Escape'); await p.wait_for_timeout(300)
        await p.click('main .chip:has-text("Toy")'); await p.wait_for_timeout(200)
        # ---- fase 3: libreria (URL sicuri), toy, pulizia ----
        for name, ok, info in await p.evaluate(UNIT_URL): check(name, ok, info)
        ext=[]; p.on('request', lambda r: ext.append(r.url) if 'example.com' in r.url or 'evil' in r.url else None)
        await p.evaluate("location.hash='#/altro/libreria'"); await p.wait_for_timeout(400)
        await p.click('text=Aggiungi contenuto'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet input[type=url]')
        await p.fill('.sheet-wrap:not(.out) .sheet input[type=text]', 'Prova XSS'); await p.fill('.sheet-wrap:not(.out) .sheet input[type=url]', 'javascript:alert(1)')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva")'); await p.wait_for_timeout(300)
        check('URL javascript: rifiutato nel form', 'rifiutato' in (await p.inner_text('.sheet-wrap:not(.out) .sheet .err')) and not await vault(p, "V.list('library').some(x=>x.titolo==='Prova XSS')"))
        await p.fill('.sheet-wrap:not(.out) .sheet input[type=url]', 'https://example.com/nuovo?x=1')
        await p.fill('.sheet-wrap:not(.out) .sheet .tag-input input', 'pov'); await p.wait_for_timeout(100)
        check('autocompletamento dei tag esistenti', await p.evaluate("[...document.querySelectorAll('.sheet-wrap:not(.out) .sheet .sugg .chip')].some(c=>c.textContent.includes('pov'))"))
        await p.keyboard.press('Enter'); await p.fill('.sheet-wrap:not(.out) .sheet .tag-input input', 'nuovo tag'); await p.keyboard.press('Enter')
        await p.screenshot(path=SHOTS+'25-libreria-form.png')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva")'); await p.wait_for_timeout(500)
        rec = await vault(p, "V.list('library').find(x=>x.titolo==='Prova XSS')")
        check('contenuto valido salvato con tag', rec and rec['url']=='https://example.com/nuovo?x=1' and rec['tag']==['pov','nuovo tag'], str(rec and rec.get('tag')))
        # un record "avvelenato" arrivato dalla sync non deve diventare un link
        await vault(p, "V.put('library',{id:'evil',titolo:'Avvelenato',url:'javascript:alert(1)',tipo:'sito',tag:[],usi:0})"); await refresh(p)
        hrefs = await p.evaluate("[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'))")
        check('nessun link non http nella pagina', all(h.startswith(('https://','http://','#/')) for h in hrefs), ', '.join(h for h in hrefs if not h.startswith(('https://','http://','#/'))))
        check('link esterni con target _blank e rel noopener noreferrer', await p.evaluate("[...document.querySelectorAll('a[href^=http]')].every(a=>a.target==='_blank' && a.rel==='noopener noreferrer')"))
        check('nessuna innerHTML nel codice dell\'app', await p.evaluate("""(async()=>{ const files=['app','util','v-today','v-log','v-guide','v-stats','v-more','v-collections','charts','icons','ring','techniques','algo'];
            for (const f of files) { const t = await (await fetch('./js/'+f+'.js')).text(); if (/\\.(inner|outer)HTML\\s*[+]?=|insertAdjacentHTML\\s*\\(|document\\.write\\s*\\(|createContextualFragment|DOMParser/.test(t)) return false; } return true; })()"""))
        await vault(p, "V.remove('library','evil')")
        await p.screenshot(path=SHOTS+'26-libreria.png', full_page=True)
        # toy: nuovo, poi una sessione che lo usa, poi la pulizia
        await p.evaluate("location.hash='#/altro/toy'"); await p.wait_for_timeout(400)
        await p.click('text=Aggiungi toy'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet')
        await p.fill('.sheet-wrap:not(.out) .sheet input[type=text]', 'Toy di prova'); await p.fill('.sheet-wrap:not(.out) .sheet input[type=number]', '40')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva")'); await p.wait_for_timeout(400)
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(400)
        await p.click('.quick button:has-text("Registra")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(300)
        check('form: niente chip Giocattolo nelle nuove voci', not await p.evaluate("[...document.querySelectorAll('.sheet-wrap:not(.out) .sheet .chip')].some(c=>c.textContent==='Giocattolo')"))
        await p.click('.sheet-wrap:not(.out) .sheet .chip:has-text("Toy di prova")'); await p.click('.sheet-wrap:not(.out) .sheet .chip:has-text("Audio guidato")')
        usi0 = await vault(p, "V.getRec('library','l1').usi")
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(500)
        check('contenuto collegato conta come usato', await vault(p, "V.getRec('library','l1').usi") == usi0 + 1)
        check('promemoria di pulizia in Oggi', 'Pulisci: Toy di prova' in await p.inner_text('.quick'))
        await p.screenshot(path=SHOTS+'27-oggi-pulizia.png')
        await p.click('.quick button:has-text("Pulisci: Toy di prova")'); await p.wait_for_timeout(400)
        check('pulizia segnata', 'Pulisci: Toy di prova' not in await p.inner_text('.quick'))
        await p.evaluate("location.hash='#/diario'"); await p.wait_for_timeout(300)
        await p.click("main .item >> nth=0"); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(200)
        await p.keyboard.press('Escape'); await p.wait_for_timeout(250)
        legacy = await p.evaluate("(async()=>{ const A=(await import('./js/app.js')).App; const L=await import('./js/v-log.js'); L.openSessionForm(A, (await import('./js/vault.js')).getRec('sessions','s1')); await new Promise(r=>setTimeout(r,200)); const on=[...document.querySelectorAll('.sheet-wrap:not(.out) .sheet .chip[aria-pressed=true]')].map(c=>c.textContent); document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); return on; })()")
        check('voce v1 con Giocattolo resta valida', 'Giocattolo' in legacy, ','.join(legacy))
        await p.evaluate("location.hash='#/statistiche'"); await p.wait_for_timeout(400)
        stats_txt = await p.inner_text('main')
        check('statistiche per toy e contenuti', all(t in stats_txt for t in ['Toy', 'Contenuti', '#pov']))
        check('nessuna richiesta di rete verso i siti della libreria', not ext, ', '.join(ext))
        # ---- fase 4: diario delle fantasie ----
        await p.evaluate("location.hash='#/altro/fantasie'"); await p.wait_for_timeout(400)
        await p.click('text=Scrivi una fantasia'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet textarea')
        await p.fill('.sheet-wrap:not(.out) .sheet input[type=text]', 'Fantasia di prova'); await p.fill('.sheet-wrap:not(.out) .sheet textarea', 'Testo ZEBRAMARKER scritto da me.')
        await p.fill('.sheet-wrap:not(.out) .sheet .tag-input input', 'doccia'); await p.keyboard.press('Enter')
        await p.click('.sheet-wrap:not(.out) .sheet .seg button:has-text("Solo fantasia")')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva")'); await p.wait_for_timeout(500)
        await p.fill('main input[type=search]', 'zebramarker'); await p.wait_for_timeout(200)
        titles = await p.evaluate("[...document.querySelectorAll('main .item')].map(i=>i.querySelector('span').textContent)")
        check('ricerca nel testo delle fantasie', titles == ['Fantasia di prova'], ','.join(titles))
        await p.fill('main input[type=search]', ''); await p.click('main .chip:has-text("doccia")'); await p.wait_for_timeout(200)
        n_doccia = await p.evaluate("document.querySelectorAll('main .item').length")
        check('filtro per tag delle fantasie', n_doccia == 2, n_doccia)
        await p.screenshot(path=SHOTS+'28-fantasie.png', full_page=True)
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(300)
        await p.click('.quick button:has-text("Registra")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(300)
        await p.click('.sheet-wrap:not(.out) .sheet .chip:has-text("Fantasia di prova")')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(500)
        fid = await vault(p, "V.list('fantasies').find(f=>f.titolo==='Fantasia di prova').id")
        check('sessione collegata a una fantasia', await vault(p, f"V.list('sessions').some(s=>s.fantasyIds?.includes('{fid}'))"))
        raw2=await p.evaluate("""new Promise(r=>{const q=indexedDB.open('ritmo');q.onsuccess=()=>{const t=q.result.transaction('kv').objectStore('kv').get('vault');t.onsuccess=()=>r(JSON.stringify(t.result))}})""")
        check('testo delle fantasie cifrato in IndexedDB', 'ZEBRAMARKER' not in raw2 and 'example.com' not in raw2)
        # ---- fase 5: check-in, sessione, classifica, sfida, trofei ----
        for name, ok, info in await p.evaluate(UNIT_STATS): check(name, ok, info)
        await p.evaluate("location.hash='#/altro/benessere'"); await p.wait_for_timeout(400)
        await p.click('text=Check-in di oggi'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet')
        await p.click('.sheet-wrap:not(.out) .sheet .seg button:has-text("Parziale")'); await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva check-in")'); await p.wait_for_timeout(400)
        check('check-in: erezione al mattino salvata', await vault(p, "V.list('checkins').some(c=>c.morningErection==='parziale' && c.updatedAt>Date.now()-5000)"))
        check('benessere: andamento erezione al mattino', 'Erezione al mattino' in await p.inner_text('main') and await p.evaluate("!!document.querySelector('main .chart')"))
        await p.click('main .seg button:has-text("7 giorni")'); await p.click('text=Inizia la sfida'); await p.wait_for_timeout(400)
        check('sfida avviata', await vault(p, "V.settings().challenge?.goalDays === 7"))
        await p.wait_for_timeout(3200); await p.screenshot(path=SHOTS+'29-benessere-sfida.png', full_page=True)
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(400)
        check('sfida visibile in Oggi', 'Astinenza' in await p.inner_text('.quick'))
        await p.click('.quick button:has-text("Registra")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(300)
        await p.click('.sheet-wrap:not(.out) .sheet .seg button:has-text("Tanta")'); await p.click('.sheet-wrap:not(.out) .sheet .seg button:has-text("Qualche ora")')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(500)
        last = await vault(p, "V.list('sessions').sort((a,b)=>b.updatedAt-a.updatedAt)[0]")
        check('sessione: quantità e recupero', last.get('quantity')=='tanta' and last.get('recovery')=='medio')
        check('sfida chiusa dalla sessione', await vault(p, "(async()=>{const A=await import('./js/algo.js'); return A.challengeState(A.buildContext(V)).ended})()"))
        await p.evaluate("location.hash='#/altro/benessere'"); await p.wait_for_timeout(400)
        await p.click('text=Salva nello storico'); await p.wait_for_timeout(400)
        check('sfida salvata nello storico', await vault(p, "(V.settings().challengeLog||[]).length===1 && !V.settings().challenge"))
        await p.evaluate("location.hash='#/statistiche'"); await p.wait_for_timeout(400)
        await p.click('main .seg button:has-text("Tutto")'); await p.wait_for_timeout(300)
        check('classifica degli orgasmi migliori', 'Cosa ti porta agli orgasmi migliori' in await p.inner_text('main') and await p.evaluate("document.querySelectorAll('main svg[aria-label^=Differenza] text.n').length") >= 3)
        check('classifica: nessuna riga sotto 5 casi', await p.evaluate("[...document.querySelectorAll('main svg[aria-label^=Differenza] text.n')].every(t=>Number(t.textContent)>=5)"))
        await p.wait_for_timeout(3200); await p.evaluate("document.querySelector('main svg[aria-label^=Differenza]').scrollIntoView({block:'center'})"); await p.screenshot(path=SHOTS+'30-classifica.png')
        got = await vault(p, "V.list('trophies').map(t=>t.id)")
        check('trofei nuovi sbloccati', all(t in got for t in ['tecnica1','toy1','lib5','fant1']), ','.join(t for t in got if t in ['tecnica1','toy1','lib5','fant1','sfida1']))
        await p.evaluate("location.hash='#/guida/tecniche'"); await p.wait_for_timeout(300)
        await p.click('main .chip:has-text("Toy")'); await p.wait_for_timeout(200)
        check('filtro per categoria', await p.evaluate("[...document.querySelectorAll('main .item')].length") == 3)
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(300)
        # lock/unlock
        await p.click('button[aria-label=Blocca]'); await p.wait_for_selector('text=Sblocca')
        await p.fill('input[type=password]','sbagliata'); await p.click('text=Sblocca'); await p.wait_for_timeout(1500)
        check('passphrase sbagliata rifiutata', 'errata' in await p.inner_text('[role=alert]'))
        await p.fill('input[type=password]',PASS); await p.click('button:has-text("Sblocca")'); await p.wait_for_selector('.quick', timeout=15000)
        print('trophies:', await p.evaluate("(async()=> (await import('./js/vault.js')).list('trophies').map(t=>t.id).join(','))()"))
        # check IndexedDB has no plaintext
        raw=await p.evaluate("""new Promise(r=>{const q=indexedDB.open('ritmo');q.onsuccess=()=>{const t=q.result.transaction('kv').objectStore('kv').get('vault');t.onsuccess=()=>r(JSON.stringify(t.result))}})""")
        check('IndexedDB senza testo in chiaro', not any(w in raw for w in ['Pannello','Lubrificante','intensity']))
        # sync setup
        await p.evaluate("location.hash='#/altro/sicurezza'"); await p.wait_for_timeout(500)
        await p.fill('input[placeholder="github_pat_…"]','github_pat_TEST')
        await p.click('text=Salva e sincronizza'); await p.wait_for_timeout(2500)
        check('sync: file remoto creato', remote['content'] is not None)
        check('sync: file remoto senza testo in chiaro', remote['content'] is not None and not any(w in remote['content'] for w in ['Pannello','Lubrificante','intensity']))
        # device B restore
        c2,q=await device(br,'B')
        await q.click('text=Ho già un archivio su GitHub'); await q.wait_for_timeout(200)
        await q.fill('input[placeholder="github_pat_…"]','github_pat_TEST')
        await q.fill('input[autocomplete="current-password"]',PASS)
        await q.click('button:has-text("Ripristina")'); await q.wait_for_selector('.quick', timeout=20000)
        nB=await q.evaluate("(async()=> (await import('./js/vault.js')).list('sessions').length)()")
        print('B sessions after restore:', nB)
        await q.evaluate("(async()=>{const V=await import('./js/vault.js'); await V.put('ideas',{id:'fromB',title:'Idea da B',cat:'Tecnica',status:'da provare'});})()")
        await q.evaluate("(async()=>{ await (await import('./js/app.js')).App.syncNow() })()"); await q.wait_for_timeout(2500)
        await p.evaluate("(async()=>{ await (await import('./js/app.js')).App.syncNow() })()"); await p.wait_for_timeout(2500)
        check('sync: A riceve la modifica di B', await p.evaluate("(async()=> !!(await import('./js/vault.js')).getRec('ideas','fromB'))()"))
        # change passphrase on A, then B must ask
        NEW='nuova frase molto lunga 2026'
        await p.evaluate(f"(async()=>{{const V=await import('./js/vault.js'); await V.changePassphrase('{NEW}'); await (await import('./js/app.js')).App.syncNow();}})()"); await p.wait_for_timeout(4000)
        print('A toasts:', await p.inner_text('#toasts'))
        print('remote:', json.loads(remote['content']).get('keyDate'), json.loads(remote['content'])['kdf']['salt'], 'sha', remote['sha'])
        print('B state:', await q.evaluate("(async()=>{const V=await import('./js/vault.js'); const S=await import('./js/sync.js'); return {unlocked:V.isUnlocked(), conf: await S.configured(), keyDate:V.currentKeyDate(), salt:V.currentSaltB64(), html: document.body.innerText.slice(0,200)} })()"))
        sync=asyncio.create_task(q.evaluate("(async()=>{ await (await import('./js/app.js')).App.syncNow() })()"))
        await q.wait_for_selector('text=Passphrase richiesta', timeout=15000)
        await q.screenshot(path=SHOTS+'20-askpass.png')
        await q.fill('.sheet-wrap:not(.out) .sheet input[type=password]',NEW); await q.click('.sheet-wrap:not(.out) .sheet button:has-text("Continua")')
        await sync; await q.wait_for_timeout(3000)
        await q.click('button[aria-label=Blocca]'); await q.wait_for_selector('text=Sblocca')
        await q.fill('input[type=password]',NEW); await q.click('button:has-text("Sblocca")')
        try:
            await q.wait_for_selector('.quick', timeout=15000); check('B si sblocca con la nuova passphrase', True)
        except Exception: check('B si sblocca con la nuova passphrase', False)
        # desktop: ogni schermata a 1280x860
        await p.set_viewport_size({'width':1280,'height':860})
        await screens(p, 'd')
        await br.close()
    print('\n'.join(errors) or 'no console errors')
    check('nessun errore in console', not errors)
    print('\nFALLITI: ' + ', '.join(fails) if fails else '\nTUTTI I CONTROLLI OK')
    sys.exit(1 if fails else 0)
asyncio.run(main())
