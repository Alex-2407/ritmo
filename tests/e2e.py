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
         ('altro/salute','salute'),('altro/idee','idee'),('altro/trofei','trofei'),('altro/sicurezza','impostazioni'),('guida/tecniche','tecniche')]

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
  for (let i=0;i<24;i++){ const k=key(day(i)); await V.put('checkins',{id:k,day:k,desire:Math.max(1,Math.min(10,Math.round(2+(5.5+(i%5)*0.5-5)*2+Math.random()*2-(i%2)))),energy:4+(i%6),mood:5+(i%4),stress:2+(i*3)%7,sleep:5.5+(i%5)*0.5,training:['pesi','riposo','cardio'][i%3],diet:i%2?'deficit':'mantenimento',alcohol:i%9===0,notes:''}); }
  for (let i=0;i<9;i++) await V.put('kegel',{id:'k'+i,date:day(i).toISOString(),level:1,durationSec:200});
  await V.put('health',{id:'h1',type:'test',title:'Pannello IST completo',date:key(day(340)),result:'negativo',everyMonths:12,notes:''});
  await V.put('health',{id:'h2',type:'scadenza',title:'Preservativi',date:key(day(-20)),notes:''});
  await V.saveSettings({weightKg:84});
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

async def main():
    async with async_playwright() as pw:
        br=await pw.chromium.launch()
        c1,p=await device(br,'A')
        await p.screenshot(path=SHOTS+'01-create.png')



        await p.fill('input[aria-label="Nuova passphrase"]',PASS); await p.fill('input[aria-label="Ripeti la passphrase"]',PASS)
        await p.click('text=Crea archivio cifrato'); await p.wait_for_selector('.quick', timeout=15000)
        await p.screenshot(path=SHOTS+'02-today-empty.png')
        # manual entry
        await p.click('.quick button:has-text("Registra")'); await p.wait_for_selector('.sheet'); await p.wait_for_timeout(450)
        await p.screenshot(path=SHOTS+'03-form.png', full_page=True)
        await p.click('.sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(500)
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
        await p.click('.run >> text=Fatto'); await p.wait_for_selector('.sheet')
        await p.click('.sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(400)
        print('guided saved:', await p.evaluate("(async()=> (await import('./js/vault.js')).list('sessions').filter(s=>s.edgeCycles&&s.protocolId).slice(-1).length)()"))
        # kegel
        await p.click('.quick button:has-text("Kegel")'); await p.wait_for_timeout(1300)
        await p.screenshot(path=SHOTS+'19-kegel.png'); await p.click('.run >> text=Esci')
        # ---- fase 2: tecniche e coppie protocollo × tecnica ----
        for name, ok, info in await p.evaluate(UNIT_ALGO): check(name, ok, info)
        await p.evaluate("location.hash='#/guida'"); await p.wait_for_timeout(400)
        await p.click('.proto >> nth=0'); await p.wait_for_selector('.sheet'); await p.wait_for_timeout(400)
        await p.screenshot(path=SHOTS+'22-scelta-tecnica.png')
        await p.click('.sheet .item:has-text("Squeeze")'); await p.wait_for_selector('.run')
        check('sessione guidata mostra la tecnica', 'squeeze' in (await p.inner_text('.run-top')).lower())
        await p.click('.run >> text=Inizia il riscaldamento'); await p.click('.run >> text=Sono già duro, salta il resto')
        await p.click('.lv-pad button[data-v="7"]'); await p.wait_for_timeout(300)
        check('cue della tecnica in salita', 'glande' in (await p.inner_text('.run-center')).lower())
        await p.click('.run .link:has-text("Passi")'); await p.wait_for_selector('.sheet .steps'); await p.wait_for_timeout(400)
        await p.screenshot(path=SHOTS+'23-passi-in-sessione.png'); await p.keyboard.press('Escape'); await p.wait_for_timeout(300)
        await p.click('.run .link:has-text("Vai al finale")'); await p.click('.run >> text=Fatto'); await p.wait_for_selector('.sheet select')
        check('form precompilato con la tecnica', await p.eval_on_selector('.sheet select', 'e=>e.value') == 'squeeze')
        await p.click('.sheet button:has-text("Salva sessione")'); await p.wait_for_timeout(500)
        last = await vault(p, "V.list('sessions').sort((a,b)=>b.updatedAt-a.updatedAt)[0]")
        check('sessione salvata con tecnica', last.get('techniqueId')=='squeeze' and bool(last.get('protocolId')), str(last.get('techniqueId')))
        await p.evaluate("location.hash='#/guida/tecniche'"); await p.wait_for_timeout(400)
        check('catalogo tecniche', await p.evaluate("document.querySelectorAll('main .item').length") >= 17)
        await p.click('main .item:has-text("prostata")'); await p.wait_for_selector('.sheet .safety'); await p.wait_for_timeout(400)
        await p.screenshot(path=SHOTS+'24-scheda-prostata.png', full_page=True)
        check('scheda prostata con regole di sicurezza', 'unghie' in (await p.inner_text('.sheet .safety')).lower())
        await p.keyboard.press('Escape'); await p.wait_for_timeout(300)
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
        await q.fill('.sheet input[type=password]',NEW); await q.click('.sheet button:has-text("Continua")')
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
