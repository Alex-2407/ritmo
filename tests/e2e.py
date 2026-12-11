# Test end-to-end di Ritmo v2. Avvio: dalla cartella del repo, "python -m http.server 8765" in un terminale, poi "python tests/e2e.py" in un altro.
# Richiede: pip install playwright && python -m playwright install chromium
import asyncio, json, base64, sys, re, os
from playwright.async_api import async_playwright
BASE='http://localhost:8765/'
PASS='lampone viola treno settembre 42'
SHOTS='tests/shots/'
os.makedirs(SHOTS, exist_ok=True)
remote={'content':None,'sha':0}
media={}  # file della sync di voce e illustrazioni: id -> {'sha','text'}
media_sha=[1000]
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
    if '/contents/media' in url:
        path=url.split('/contents/')[1].split('?')[0]
        if path=='media':
            if not media: return await route.fulfill(status=404, body='{"message":"Not Found"}', content_type='application/json')
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps([{'type':'file','name':k+'.json','sha':v['sha']} for k,v in media.items()]))
        mid=path[len('media/'):-len('.json')]; cur=media.get(mid)
        if req.method=='GET':
            if not cur: return await route.fulfill(status=404, body='{"message":"Not Found"}', content_type='application/json')
            if req.headers.get('accept')!='application/vnd.github.raw':
                return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'sha':cur['sha'],'content':'','encoding':'none'}))
            return await route.fulfill(status=200, content_type='application/vnd.github.raw', body=cur['text'])
        b=json.loads(req.post_data)
        if cur and b.get('sha')!=cur['sha']: return await route.fulfill(status=409 if b.get('sha') else 422, body='{}', content_type='application/json')
        if req.method=='DELETE':
            media.pop(mid, None); return await route.fulfill(status=200, content_type='application/json', body='{}')
        media_sha[0]+=1
        media[mid]={'sha':str(media_sha[0]),'text':base64.b64decode(b['content']).decode()}
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'content':{'sha':media[mid]['sha']}}))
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

IOS_HAPTICS = """
// Come Safari su iPhone: niente navigator.vibrate. Conto i clic sull'interruttore nascosto e se avvengono dentro un gesto.
Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined, configurable: true });
window.__ticks = 0; window.__ticksOutside = 0; let inGesture = false; window.__forceHx = true; window.__hxHits = 0;
addEventListener('click', e => { if (e.target.matches?.('input.hx[switch]')) window.__hxHits++; }, true);
addEventListener('click', () => { inGesture = true; setTimeout(() => { inGesture = false; }, 0); }, true);
const orig = HTMLElement.prototype.click;
HTMLElement.prototype.click = function () { if (this.tagName === 'LABEL' && this.parentNode === document.head) { if (inGesture) window.__ticks++; else window.__ticksOutside++; } return orig.call(this); };
"""
async def device(br, name, ios=False):
    ctx=await br.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='it-IT')
    if ios: await ctx.add_init_script(IOS_HAPTICS)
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
  ok('migrazione v1: schema attuale e collezioni nuove', m.schema === V.SCHEMA && m.library && m.fantasies && m.toys && m.protocols && m.sessions.a.stimuli[0] === 'Giocattolo');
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

# v3: soglie personali, unione delle collezioni sconosciute, margini, erezione, voce rapida, sorprendimi, nomi dei file audio.
UNIT_V3 = r"""
async () => {
  const A = await import('./js/algo.js'), V = await import('./js/vault.js'), C = await import('./js/cues.js'), T = await import('./js/techniques.js');
  const out = [], ok = (n, c, i='') => out.push([n, !!c, String(i)]);
  const d = n => { const x = new Date(); x.setDate(x.getDate() - n); x.setHours(21); return x.toISOString(); };
  const G = (k, f) => Array.from({ length: k }, (_, i) => ({ date: d(i), protocolId: 'classico', edgeCycles: 2, peakLevel: 8, accident: false, ...f(i) }));
  ok('soglie: standard con pochi dati', A.personalThresholds(G(3, () => ({}))).peak === 8);
  const down = A.personalThresholds(G(6, i => ({ accident: i < 2 })));
  ok('soglie: scende dopo 2 incidenti su 6', down.peak === 7 && down.resume === 4, JSON.stringify(down));
  ok('soglie: sale dopo 6 sessioni pulite', A.personalThresholds(G(6, () => ({}))).peak === 9);
  ok('soglie: mai sotto 6', A.personalThresholds(G(6, i => ({ peakLevel: 6, accident: i < 3 }))).peak === 6);
  ok('soglie: fissate a mano', A.personalThresholds(G(6, () => ({})), 7).peak === 7);
  const m = V.mergeData({ schema: 3, sessions: {} }, { schema: 4, futuro: { x: { id: 'x', updatedAt: 1 } }, protocols: { p: { id: 'p', name: 'Mio', updatedAt: 2 } } });
  ok('merge: conserva le collezioni che non conosce', m.futuro?.x?.id === 'x' && m.protocols.p.name === 'Mio');
  const S = [];
  for (let i = 0; i < 8; i++) S.push({ date: d(i * 2), intensity: 9 + (i % 2) * 0.5, techniqueId: 'squeeze' });
  for (let i = 0; i < 8; i++) S.push({ date: d(i * 2 + 1), intensity: 5 + (i % 2) * 0.5 });
  for (let i = 0; i < 6; i++) S.push({ date: d(40 + i), intensity: [2, 10, 3, 9, 6, 7][i], techniqueId: 'dita' });
  const rows = A.bestFactors({ sessions: S, checkins: [], toys: [], library: [], settings: {} }, { techs: T.TECHNIQUES });
  const sq = rows.find(r => r.label === 'Squeeze'), di = rows.find(r => r.label === 'Solo dita');
  ok('classifica: margine e affidabilità', sq?.solid === true && sq.margin > 0 && di && di.solid === false, `${sq?.diff}±${sq?.margin} / ${di?.diff}±${di?.margin}`);
  const E = [...Array.from({ length: 6 }, (_, i) => ({ date: d(i * 3), erection: 2 })), ...Array.from({ length: 6 }, (_, i) => ({ date: d(35 + i * 5), erection: 4 }))];
  ok('erezione: calo segnalato', A.erectionTrend(E).drop && !A.erectionTrend(E.map(x => ({ ...x, erection: 4 }))).drop);
  const q = A.quickDefaults([{ durationMin: 10, intensity: 6, satisfaction: 7, pace: 'calma' }, { durationMin: 20, intensity: 8, satisfaction: 7, pace: 'calma' }, { durationMin: 30, intensity: 9, satisfaction: 9, pace: 'intensa' }]);
  ok('voce rapida: mediane e ritmo più frequente', q.durationMin === 20 && q.intensity === 8 && q.pace === 'calma', JSON.stringify(q));
  ok('voce personale: nomi dei file', C.eventFromName('fermati-2.m4a') === 'fermati' && C.eventFromName('Finale.mp3') === 'finale' && C.eventFromName('boh.mp3') === null && C.eventFromName('../fermati.mp3') === null);
  const toys = [{ id: 'a', nome: 'A', tipo: 'anello', attivo: true }, { id: 'z', nome: 'Z', tipo: 'plug', attivo: false }];
  let fine = true;
  for (let i = 0; i < 30; i++) { const s = A.surprise({ guided: [], sessions: [], toys, library: [] }, ['squeeze']); if (!A.protocolById(s.protocolId) || (s.toy && s.toy.id !== 'a')) fine = false; }
  ok('sorprendimi: protocollo valido, solo toy attivi', fine);
  A.setCustomProtocols([{ id: 'p-x', name: 'Mio', warmup: 99, cycles: 0 }]);
  ok('protocolli personalizzati: limiti', A.protocolById('p-x')?.warmup === 30 && A.protocolById('p-x')?.cycles === 1 && A.allProtocols().length === 7);
  A.setCustomProtocols([]);
  return out;
}
"""

def tiny_wav(marker=b'VOCEMARKER'):
    import struct
    data = b'\x00\x00' * 800 + marker + b'\x00\x00' * 800
    if len(data) % 2: data += b'\x00'
    return b'RIFF' + struct.pack('<I', 36 + len(data)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, 8000, 16000, 2, 16) + b'data' + struct.pack('<I', len(data)) + data

async def to_climb(p):
    await p.click('.run >> text=Inizia il riscaldamento'); await p.click('.run >> text=Sono già duro, salta il resto'); await p.wait_for_timeout(200)

def tiny_png():
    import zlib, struct
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    raw = b''.join(b'\x00' + b'\xe4\x78\x8c' * 8 for _ in range(8))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 8, 8, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

async def open_kegel(p):
    # Il tocco durante una transizione di pagina si perde (come sul telefono): se non si apre, riprovo.
    try: await p.wait_for_selector('.quick .rows button:has-text("Kegel")', timeout=5000)
    except Exception:
        print('DUMP', await p.evaluate("({hash: location.hash, overlays: [...document.querySelectorAll('.run,.over,.sheet-wrap,.lock')].map(e=>e.className), main: document.querySelector('main')?.innerText.slice(0,120)})"))
        await p.screenshot(path=SHOTS+'zz-dump.png')
    for _ in range(4):
        # Il Kegel può aprirsi in ritardo (dopo la transizione): se è già aperto non ritocco, altrimenti il tocco va su un'app inerte.
        if await p.locator('.run.kegel').count(): return
        try: await p.click('.quick .rows button:has-text("Kegel")', timeout=3000)
        except Exception: pass
        try: await p.wait_for_selector('.run.kegel', timeout=3000); return
        except Exception: pass
    print('KEGEL DUMP', await p.evaluate("({hash: location.hash, inert: document.getElementById('app').inert, body:[...document.body.children].map(e=>e.tagName+'.'+e.className).join(' | '), toasts: document.getElementById('toasts').innerText, quick: !!document.querySelector('.quick')})"))
    await p.screenshot(path=SHOTS+'zz-kegel.png')
    raise AssertionError('Kegel non si apre')

async def glow_discard(p):
    await p.wait_for_selector('.glow'); await p.click('.glow button:has-text("Non salvare")')
    await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Non salvare")'); await p.wait_for_timeout(300)

async def cue(p):
    return await p.evaluate("(async()=> (await import('./js/app.js')).App.lastCue)()")

async def main():
    async with async_playwright() as pw:
        br=await pw.chromium.launch()
        c1,p=await device(br,'A')
        await p.screenshot(path=SHOTS+'01-create.png')



        await p.fill('input[aria-label="Nuova passphrase"]',PASS); await p.fill('input[aria-label="Ripeti la passphrase"]',PASS)
        await p.click('text=Crea archivio cifrato'); await p.wait_for_selector('.quick', timeout=15000)
        await p.wait_for_selector('.story .slide'); await p.wait_for_timeout(900)
        await p.screenshot(path=SHOTS+'01b-introduzione.png')
        check('introduzione al primo avvio', 'Benvenuto' in await p.inner_text('.story'))
        await p.keyboard.press('Escape'); await p.wait_for_timeout(200)
        await p.screenshot(path=SHOTS+'02-today-empty.png')
        # manual entry
        await p.click('.quick button:has-text("Registra una sessione")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(450)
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
        await p.click('.run >> text=Fatto'); await p.wait_for_selector('.glow'); await p.wait_for_timeout(700)
        await p.screenshot(path=SHOTS+'18b-com-e-stato.png')
        # diario a gesti: trascino il cursore dell'orgasmo verso l'alto
        fb = await p.eval_on_selector('.fader', "e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,top:r.top,h:r.height}}")
        await p.mouse.move(fb['x'], fb['top'] + fb['h'] * 0.6); await p.mouse.down(); await p.mouse.move(fb['x'], fb['top'] + fb['h'] * 0.05, steps=6); await p.mouse.up()
        drag = await p.inner_text('.fader b')
        await p.click('.glow button:has-text("Salva")'); await p.wait_for_timeout(500)
        g = await vault(p, "V.list('sessions').sort((a,b)=>b.updatedAt-a.updatedAt)[0]")
        check('diario a gesti: trascinamento e salvataggio', drag in ('9','10') and g.get('intensity') == int(drag) and bool(g.get('protocolId')) and g.get('edgeCycles') == cycles, f"{drag} {g.get('intensity')} {g.get('edgeCycles')}")
        print('guided saved:', await p.evaluate("(async()=> (await import('./js/vault.js')).list('sessions').filter(s=>s.edgeCycles&&s.protocolId).slice(-1).length)()"))
        # kegel
        await open_kegel(p); await p.wait_for_timeout(1300)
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
        await p.click('.run .link:has-text("Vai al finale")'); await p.click('.run >> text=Fatto'); await p.wait_for_selector('.glow')
        await p.click('.glow button:has-text("Più dettagli")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet select')
        check('form precompilato con la tecnica', await p.eval_on_selector('.sheet-wrap:not(.out) .sheet select', 'e=>e.value') == 'squeeze')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva modifiche")'); await p.wait_for_timeout(500)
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
        check('nessuna innerHTML nel codice dell\'app', await p.evaluate("""(async()=>{ const files=['app','util','v-today','v-log','v-guide','v-stats','v-more','v-collections','charts','icons','ring','techniques','algo','cues'];
            for (const f of files) { const t = await (await fetch('./js/'+f+'.js')).text(); if (/\\.(inner|outer)HTML\\s*[+]?=|insertAdjacentHTML\\s*\\(|document\\.write\\s*\\(|createContextualFragment|DOMParser/.test(t)) return false; } return true; })()"""))
        await vault(p, "V.remove('library','evil')")
        await p.screenshot(path=SHOTS+'26-libreria.png', full_page=True)
        # toy: nuovo, poi una sessione che lo usa, poi la pulizia
        await p.evaluate("location.hash='#/altro/toy'"); await p.wait_for_timeout(400)
        await p.click('text=Aggiungi toy'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet')
        await p.fill('.sheet-wrap:not(.out) .sheet input[type=text]', 'Toy di prova'); await p.fill('.sheet-wrap:not(.out) .sheet input[type=number]', '40')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva")'); await p.wait_for_timeout(400)
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(400)
        await p.click('.quick button:has-text("Registra una sessione")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(300)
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
        await p.click('.quick button:has-text("Registra una sessione")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(300)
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
        await p.click('.quick button:has-text("Registra una sessione")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(300)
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
        # ---- v3: segnali, controllo a tutto schermo, soglie, voce personale, protocolli, voce rapida, sorprendimi ----
        for name, ok, info in await p.evaluate(UNIT_V3): check(name, ok, info)
        await vault(p, "V.saveSettings({cues:'suoni', threshold:'auto'})")
        await p.evaluate("location.hash='#/guida'"); await p.wait_for_timeout(400)
        thr_txt = await p.inner_text('[data-threshold]')
        check('guida mostra la soglia attuale', 'Ti fermo a' in thr_txt, thr_txt)
        peak = int(re.search(r'Ti fermo a (\d+)', thr_txt).group(1))
        await p.click('main .lead'); await p.wait_for_selector('.run'); await p.wait_for_timeout(300)
        c = await cue(p)
        check('segnale di preparazione con i suoni', c and c['event'] == 'prep' and c['how'] == 'suoni', str(c))
        await to_climb(p)
        check('segnale della prima salita', (await cue(p))['event'] == 'crescita')
        check('suggerimento del tocco a tutto schermo', await p.is_visible('.run .tap-hint'))
        box = await p.eval_on_selector('.run-center', 'e=>{const r=e.getBoundingClientRect(); return {x:r.left-32, top:r.top, h:r.height}}')
        lvl = lambda: p.evaluate("Number(document.querySelector('.lv-pad button[aria-pressed=true]')?.dataset.v)")
        await p.mouse.click(box['x'] + 40, box['top'] + box['h'] * 0.2); await p.mouse.click(box['x'] + 40, box['top'] + box['h'] * 0.2); await p.wait_for_timeout(100)
        up2 = await lvl()
        await p.mouse.click(box['x'] + 40, box['top'] + box['h'] * 0.85); await p.wait_for_timeout(100)
        check('tocco in alto sale, in basso scende', up2 == 3 and await lvl() == 2, f'{up2} poi {await lvl()}')
        await p.keyboard.press('ArrowUp'); await p.wait_for_timeout(50)
        check('freccia su da tastiera', await lvl() == 3)
        await p.click(f'.lv-pad button[data-v="{peak-2}"]'); await p.wait_for_timeout(100)
        check('avviso a due livelli dalla soglia', (await cue(p))['event'] == 'sali', str(await cue(p)))
        await p.screenshot(path=SHOTS+'31-run-tap.png')
        await p.mouse.move(box['x'] + 40, box['top'] + box['h'] * 0.5); await p.mouse.down(); await p.wait_for_timeout(800); await p.mouse.up(); await p.wait_for_timeout(200)
        check('pressione lunga: stop immediato', await p.get_attribute('.run', 'data-phase') == 'pausa' and (await cue(p))['event'] == 'fermati')
        await p.click('.run .link:has-text("Sono venuto")'); await p.wait_for_selector('.glow')
        check('diario a gesti: venuto prima già segnato', await p.get_attribute('.glow .chip:has-text("prima di volerlo")', 'aria-pressed') == 'true')
        await p.click('.glow button:has-text("Più dettagli")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet'); await p.wait_for_timeout(300)
        check('form: venuto prima segnato', await p.evaluate("[...document.querySelectorAll('.sheet-wrap:not(.out) .sheet .seg button[aria-pressed=true]')].some(b=>b.textContent==='Sì' && b.closest('.field')?.textContent.includes('prima di volerlo'))"))
        await p.click('.sheet-wrap:not(.out) .sheet .seg button:text-is("4")')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva modifiche")'); await p.wait_for_timeout(500)
        last = await vault(p, "V.list('sessions').sort((a,b)=>b.updatedAt-a.updatedAt)[0]")
        check('sessione: soglia, salita, incidente, erezione', last.get('accident') is True and last.get('peakLevel') == peak and isinstance(last.get('climbSec'), int) and last.get('erection') == 4, str({k: last.get(k) for k in ['accident','peakLevel','climbSec','erection']}))
        # voce personale: import, cifratura, uso nella sessione
        await p.evaluate("location.hash='#/altro/sicurezza'"); await p.wait_for_timeout(600)
        await p.set_input_files('[data-voice-input]', files=[{'name': 'fermati-1.wav', 'mimeType': 'audio/wav', 'buffer': tiny_wav()}, {'name': 'boh.wav', 'mimeType': 'audio/wav', 'buffer': tiny_wav()}])
        await p.wait_for_timeout(800)
        check('voce personale: file importato, nome sbagliato scartato', 'fermati-1.wav' in await p.inner_text('main') and 'scartati' in await p.inner_text('#toasts'))
        audio_plain = await p.evaluate("""new Promise(r=>{const q=indexedDB.open('ritmo');q.onsuccess=()=>{const st=q.result.transaction('kv').objectStore('kv');const k=st.getAllKeys();k.onsuccess=()=>{const ks=k.result.filter(x=>String(x).startsWith('audio:'));if(!ks.length)return r('nessun file');const g=st.get(ks[0]);g.onsuccess=()=>{const b=new Uint8Array(g.result.ct);const m=new TextEncoder().encode('VOCEMARKER');let hit=false;for(let i=0;i<b.length-m.length;i++){if(m.every((x,j)=>b[i+j]===x)){hit=true;break}}r(hit?'in chiaro':'cifrato')}}}})""")
        check('voce personale: file cifrato in IndexedDB', audio_plain == 'cifrato', audio_plain)
        local_raw = await p.evaluate("""new Promise(r=>{const q=indexedDB.open('ritmo');q.onsuccess=()=>{const t=q.result.transaction('kv').objectStore('kv').get('local');t.onsuccess=()=>r(JSON.stringify(t.result))}})""")
        check('voce personale: indice cifrato', 'fermati-1.wav' not in local_raw)
        await p.screenshot(path=SHOTS+'32-impostazioni-voce.png', full_page=True)
        await vault(p, "V.saveSettings({cues:'personale'})")
        await p.evaluate("location.hash='#/guida'"); await p.wait_for_timeout(400)
        await p.click('main .lead'); await p.wait_for_selector('.run'); await p.wait_for_timeout(500)
        await to_climb(p)
        await p.click(f'.lv-pad button[data-v="{peak}"]'); await p.wait_for_timeout(300)
        c = await cue(p)
        check('voce personale usata per lo stop', c['event'] == 'fermati' and c['how'] == 'personale', str(c))
        await p.click('.run .link:has-text("Sono venuto")'); await glow_discard(p)
        await vault(p, "V.saveSettings({cues:'suoni'})")
        # protocollo personalizzato
        await p.evaluate("location.hash='#/guida'"); await p.wait_for_timeout(400)
        await p.click('text=Crea un protocollo tuo'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet form')
        await p.fill('.sheet-wrap:not(.out) .sheet input[type=text]', 'Prova mia')
        nums = p.locator('.sheet-wrap:not(.out) .sheet input[type=number]')
        await nums.nth(0).fill('2'); await nums.nth(1).fill('1')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva")'); await p.wait_for_timeout(500)
        check('protocollo personalizzato nella lista', await p.locator('main .proto:has-text("Prova mia")').count() == 1)
        await p.click('main .proto:has-text("Prova mia")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet .item')
        check('protocollo personalizzato modificabile', await p.is_visible('.sheet-wrap:not(.out) .sheet >> text=Modifica questo protocollo'))
        await p.keyboard.press('Escape'); await p.wait_for_timeout(300)
        # sorprendimi
        await p.click('[data-surprise]'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet .surprise'); await p.wait_for_timeout(400)
        sp = await p.inner_text('.sheet-wrap:not(.out) .sheet .surprise')
        check('sorprendimi: protocollo e tecnica', 'Protocollo' in sp and 'Tecnica' in sp, sp.replace('\n', ' | ')[:120])
        check('sorprendimi: link esterni sicuri', await p.evaluate("[...document.querySelectorAll('.sheet-wrap:not(.out) .sheet a[href]')].every(a=>a.href.startsWith('http') && a.rel==='noopener noreferrer' && a.target==='_blank')"))
        await p.screenshot(path=SHOTS+'33-sorprendimi.png')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Inizia")'); await p.wait_for_selector('.run')
        check('sorprendimi avvia la sessione', await p.is_visible('.run'))
        await p.click('.run >> text=Interrompi'); await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Interrompi e salva")')
        await glow_discard(p)
        # voce rapida
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(400)
        n0 = await vault(p, "V.list('sessions').length")
        await p.click('.quick button.quick-log'); await p.wait_for_timeout(500)
        q = await vault(p, "V.list('sessions').sort((a,b)=>b.updatedAt-a.updatedAt)[0]")
        check('voce rapida salvata', await vault(p, "V.list('sessions').length") == n0 + 1 and q.get('quick') is True)
        await p.click('#toasts .toast-action:has-text("Completa")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet button:has-text("Salva modifiche")')
        await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Salva modifiche")'); await p.wait_for_timeout(400)
        check('voce rapida completata', (await vault(p, f"V.getRec('sessions','{q['id']}')")).get('quick') is False)
        # registrata per sbaglio: Annulla la toglie
        await p.evaluate("document.getElementById('toasts').innerHTML=''")
        n1 = await vault(p, "V.list('sessions').length")
        await p.click('.quick button.quick-log'); await p.wait_for_timeout(500)
        await p.click('#toasts .toast-action:has-text("Annulla")'); await p.wait_for_timeout(500)
        check('registra al volo: Annulla la toglie', await vault(p, "V.list('sessions').length") == n1 and 'Annullata' in await p.inner_text('#toasts'))
        # diario: seleziona ed elimina più sessioni, poi Annulla le rimette
        await p.evaluate("location.hash='#/diario'"); await p.wait_for_timeout(500)
        n2 = await vault(p, "V.list('sessions').length")
        await p.click('main [data-select]'); await p.wait_for_timeout(200)
        items = p.locator('main .item.pickable')
        await items.nth(0).click(); await items.nth(1).click(); await p.wait_for_timeout(150)
        await p.click('main [data-delete]'); await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Elimina")'); await p.wait_for_timeout(600)
        gone = await vault(p, "V.list('sessions').length")
        await p.click('#toasts .toast-action:has-text("Annulla")'); await p.wait_for_timeout(600)
        check('diario: elimina più sessioni e Annulla le rimette', gone == n2 - 2 and await vault(p, "V.list('sessions').length") == n2, f'{n2} -> {gone} -> ripristino')
        # gruppi di pulsanti fuori da <label> (su iOS la label girava il tocco al primo pulsante) e vibrazione
        await p.evaluate("window.__vib=[]; navigator.vibrate = p => { window.__vib.push(p); return true; }")
        await p.evaluate("location.hash='#/altro/sicurezza'"); await p.wait_for_timeout(600)
        labels_ok = await p.evaluate("[...document.querySelectorAll('main .seg, main .chips, main .scale')].every(g => !g.closest('label'))")
        await p.click('main .seg button:text-is("Respiro")'); await p.wait_for_timeout(200)
        check('impostazioni: gruppi di scelta fuori da label, la scelta resta', labels_ok and await p.get_attribute('main .seg button:text-is("Respiro")', 'aria-pressed') == 'true')
        check('vibrazione: tocco su una scelta', len(await p.evaluate("window.__vib")) >= 1)
        await p.click('main label.switch:has-text("Vibrazione")'); await p.click('main section:has(h2:text-is("Profilo")) button:text-is("Salva")'); await p.wait_for_timeout(400)
        await p.evaluate("window.__vib=[]")
        await p.click('main .seg button:text-is("Penombra")'); await p.wait_for_timeout(200)
        check('vibrazione: disattivabile', await vault(p, "V.settings().haptics") is False and len(await p.evaluate("window.__vib")) == 0)
        await p.click('main label.switch:has-text("Vibrazione")'); await p.click('main section:has(h2:text-is("Profilo")) button:text-is("Salva")'); await p.wait_for_timeout(400)
        await p.click('main .seg button:text-is("Nessuno")'); await p.click('main section:has(h2:text-is("Sessione guidata")) button:text-is("Salva")'); await p.wait_for_timeout(300)
        # controllo ed erezione con dati di prova
        await p.evaluate("""(async()=>{ const V=await import('./js/vault.js'); const d=n=>{const x=new Date(); x.setDate(x.getDate()-n); return x.toISOString();};
          for (let i=0;i<8;i++) await V.put('sessions',{id:'c'+i,kind:'solo',date:d(i*4+1),durationMin:20,orgasm:true,intensity:7,satisfaction:7,edgeCycles:2,protocolId:'classico',peakLevel:8,climbSec:240+i*30,accident:i===1,erection:i<4?2:4,stimuli:[]});
          for (let i=0;i<5;i++) await V.put('sessions',{id:'e'+i,kind:'solo',date:d(i*3+2),durationMin:15,orgasm:true,intensity:6,satisfaction:6,erection:2,stimuli:[]});
          for (let i=0;i<5;i++) await V.put('sessions',{id:'f'+i,kind:'solo',date:d(40+i*6),durationMin:15,orgasm:true,intensity:6,satisfaction:6,erection:4,stimuli:[]}); })()""")
        await p.evaluate("location.hash='#/statistiche'"); await p.wait_for_timeout(500)
        check('numeri: sezione Controllo', 'minuti per arrivare alla soglia' in await p.inner_text('main'))
        await p.evaluate("[...document.querySelectorAll('main h2')].find(x=>x.textContent==='Controllo').scrollIntoView({block:'start'})"); await p.wait_for_timeout(3200)
        await p.screenshot(path=SHOTS+'34-controllo.png')
        await p.evaluate("location.hash='#/altro/benessere'"); await p.wait_for_timeout(500)
        check('benessere: calo dell\'erezione segnalato', await p.is_visible('[data-erection] .safety'))
        # esportazione in chiaro
        await p.evaluate("location.hash='#/altro/sicurezza'"); await p.wait_for_timeout(600)
        await p.evaluate("navigator.canShare = () => false")
        await p.click('main button:has-text("Esporta in chiaro")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet')
        async with p.expect_download() as dl1:
            await p.click('.sheet-wrap:not(.out) .sheet button:has-text("Esporta")')
        async with p.expect_download() as dl2: pass
        j = json.loads(open(await (await dl1.value).path(), encoding='utf-8').read())
        csv = open(await (await dl2.value).path(), encoding='utf-8').read()
        check('esportazione in chiaro: JSON e CSV', len(j['sessions']) > 50 and 'protocols' in j and csv.startswith('date,kind') and csv.count('\n') > 50, f"{len(j['sessions'])} sessioni")
        # ---- v5: illustrazioni cifrate, sottofondo, ritratto, testi espliciti ----
        await p.evaluate("location.hash='#/altro/sicurezza'"); await p.wait_for_timeout(600)
        await p.set_input_files('[data-illus-input]', files=[
            {'name': 'squeeze.png', 'mimeType': 'image/png', 'buffer': tiny_png()},
            {'name': 'nessuna.png', 'mimeType': 'image/png', 'buffer': tiny_png()},
            {'name': 'onde.png', 'mimeType': 'image/png', 'buffer': b'non sono un png ma ci provo'}])
        await p.wait_for_timeout(800)
        check('illustrazioni: importata, nome e contenuto sbagliati scartati', 'squeeze.png' in await p.inner_text('main') and 'scartate' in await p.inner_text('#toasts') and 'onde.png' not in await p.inner_text('main .list'))
        img_plain = await p.evaluate("""new Promise(r=>{const q=indexedDB.open('ritmo');q.onsuccess=()=>{const st=q.result.transaction('kv').objectStore('kv');const k=st.getAllKeys();k.onsuccess=()=>{const ks=k.result.filter(x=>String(x).startsWith('img:'));if(!ks.length)return r('nessun file');const g=st.get(ks[0]);g.onsuccess=()=>{const b=new Uint8Array(g.result.ct);r(b[1]===0x50&&b[2]===0x4e&&b[3]===0x47?'in chiaro':'cifrato')}}}})""")
        check('illustrazioni: cifrate in IndexedDB', img_plain == 'cifrato', img_plain)
        await p.evaluate("location.hash='#/guida/tecniche'"); await p.wait_for_timeout(400)
        await p.click('main .item:has-text("Squeeze")'); await p.wait_for_selector('.sheet-wrap:not(.out) .sheet .illus img', timeout=5000)
        check('illustrazioni: mostrate nella scheda', await p.evaluate("document.querySelector('.sheet-wrap:not(.out) .illus img').src.startsWith('blob:')"))
        check('testi espliciti nella scheda', 'cappella' in (await p.inner_text('.sheet-wrap:not(.out) .sheet')).lower())
        await p.keyboard.press('Escape'); await p.wait_for_timeout(300)
        await vault(p, "V.saveSettings({ambient:'respiro'})")
        await p.evaluate("location.hash='#/guida'"); await p.wait_for_timeout(400)
        await p.click('main .lead'); await p.wait_for_selector('.run'); await p.wait_for_timeout(600)
        await to_climb(p); await p.wait_for_timeout(400)
        check('sessione: resto dell app inerte', await p.evaluate("document.getElementById('app').inert === true"))
        await p.focus('.lv-pad button[data-v="3"]'); await p.keyboard.press(' '); await p.wait_for_timeout(200)
        check('spazio su un pulsante lo preme, non ferma la sessione', await p.get_attribute('.run', 'data-phase') == 'crescita' and await p.get_attribute('.lv-pad button[data-v="3"]', 'aria-pressed') == 'true')
        await p.click('.run .link:has-text("Sono venuto")'); await p.wait_for_selector('.glow'); await p.wait_for_timeout(300)
        bozza = await vault(p, "V.list('sessions').sort((a,b)=>b.updatedAt-a.updatedAt)[0]")
        check('diario a gesti: bozza salvata subito, da completare', bozza.get('quick') is True and bozza.get('accident') is True)
        await glow_discard(p)
        check('diario a gesti: "Non salvare" toglie la bozza', not await vault(p, f"V.getRec('sessions','{bozza['id']}')") and await p.evaluate("document.getElementById('app').inert === false"))
        await vault(p, "V.saveSettings({ambient:'off'})")
        await p.evaluate("location.hash='#/statistiche'"); await p.wait_for_timeout(1500)
        check('numeri: il tuo ritratto', await p.locator('.portrait .pcard').count() >= 2)
        check('grafici animati', await p.locator('.chart .grow').count() > 3 and await p.locator('.chart .draw').count() >= 1)
        await p.screenshot(path=SHOTS+'39-ritratto.png')
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(300)
        await open_kegel(p); await p.wait_for_timeout(1300)
        check('Kegel con aura', await p.locator('.run.kegel .aura').count() == 1)
        await p.screenshot(path=SHOTS+'40-kegel.png'); await p.click('.run >> text=Esci')
        # ---- v4: metronomo, trofei raccolti, riepilogo, Face ID ----
        m = await p.evaluate("(async()=>{ const M=await import('./js/metronome.js'); return [M.baseBpm('crescita',1,60), M.baseBpm('crescita',8,60), M.baseBpm('pausa',5,60), M.baseBpm('finale',1,60,60), M.shapeBpm(100,'strappi',8,0), M.shapeBpm(100,'strappi',3,0), M.baseBpm('prep',1,60)]; })()")
        check('metronomo: battiti per fase e livello', m == [60, 109, 0, 160, 150, 100, 0], str(m))
        await p.evaluate("(async()=>{ const U=await import('./js/util.js'); for (const n of ['Uno','Due','Tre','Quattro']) U.toast(n,'trophy'); })()"); await p.wait_for_timeout(100)
        tt = await p.evaluate("[...document.querySelectorAll('#toasts .toast.t-trophy')].map(t=>t.textContent)")
        check('trofei: una sola notifica che si aggiorna', len(tt) == 1 and tt[0].startswith('4 trofei') and 'altri 2' in tt[0], str(tt))
        wr = await p.evaluate("(async()=>{ const R=await import('./js/v-recap.js'); const {App}=await import('./js/app.js'); const U=await import('./js/util.js'); const r=R.weekRecap(App.ctx(), U.startOfWeek(new Date())); return {n:r.n, days:r.perDay.length, ok: r.avg==null || (r.avg>=1 && r.avg<=10)}; })()")
        check('riepilogo: numeri della settimana', wr['days'] == 7 and wr['n'] > 0 and wr['ok'], str(wr))
        await p.evaluate("location.hash='#/statistiche'"); await p.wait_for_timeout(500)
        await p.click('[data-recap]'); await p.wait_for_selector('.story .slide'); await p.wait_for_timeout(1100)
        await p.screenshot(path=SHOTS+'35-riepilogo-1.png')
        nbars = await p.evaluate("document.querySelectorAll('.story .bars i').length")
        await p.click('.story .tapzones button >> nth=1'); await p.wait_for_timeout(1100)
        await p.screenshot(path=SHOTS+'36-riepilogo-2.png')
        check('riepilogo: storie a schede, il tocco avanza', nbars >= 3 and await p.evaluate("document.querySelectorAll('.story .bars i.done').length") == 1, str(nbars))
        await p.keyboard.press('Escape'); await p.wait_for_timeout(200)
        check('riepilogo: si chiude e segna la settimana vista', not await p.is_visible('.story') and bool((await vault(p, "V.settings()")).get('recapSeen')))
        cdp = await p.context.new_cdp_session(p)
        await cdp.send('WebAuthn.enable')
        await cdp.send('WebAuthn.addVirtualAuthenticator', {'options': {'protocol': 'ctap2', 'transport': 'internal', 'hasResidentKey': True, 'hasUserVerification': True, 'isUserVerified': True, 'hasPrf': True, 'automaticPresenceSimulation': True}})
        await p.evaluate("location.hash='#/altro/sicurezza'"); await p.wait_for_timeout(700)
        await p.fill('input[aria-label="Passphrase attuale"]', 'sbagliata davvero'); await p.click('[data-bio-check]'); await p.wait_for_timeout(1500)
        check('Face ID: passphrase sbagliata non attiva nulla', not await p.is_visible('[data-bio-enable]'))
        await p.fill('input[aria-label="Passphrase attuale"]', PASS); await p.click('[data-bio-check]'); await p.wait_for_selector('[data-bio-enable]:visible', timeout=10000)
        await p.click('[data-bio-enable]'); await p.wait_for_selector('main >> text=Disattiva Face ID', timeout=10000)
        bio_raw = await p.evaluate("new Promise(r=>{const q=indexedDB.open('ritmo');q.onsuccess=()=>{const t=q.result.transaction('kv').objectStore('kv').get('bio');t.onsuccess=()=>r(JSON.stringify(t.result||null))}})")
        check('Face ID: solo passphrase cifrata sul dispositivo', bio_raw != 'null' and PASS not in bio_raw and 'lampone' not in bio_raw)
        await p.screenshot(path=SHOTS+'37-face-id.png', full_page=True)
        await p.click('button[aria-label=Blocca]'); await p.wait_for_selector('[data-bio]:visible')
        await p.screenshot(path=SHOTS+'38-sblocco-face-id.png')
        await p.click('[data-bio]'); await p.wait_for_selector('.tabbar', timeout=15000)
        check('Face ID: sblocco col volto', await p.evaluate("(async()=>(await import('./js/vault.js')).isUnlocked())()"))
        # passphrase cambiata altrove: il blob non apre più l'archivio, Face ID si disattiva da solo
        await p.evaluate("(async()=>{ const B=await import('./js/bio.js'); await B.enable('passphrase vecchia di un altro giorno'); })()")
        await p.click('button[aria-label=Blocca]'); await p.wait_for_selector('[data-bio]:visible'); await p.click('[data-bio]'); await p.wait_for_timeout(2500)
        check('Face ID: passphrase cambiata, si disattiva e lo dice', 'cambiata' in await p.inner_text('[role=alert]') and not await p.is_visible('[data-bio]'))
        await p.fill('input[type=password]',PASS); await p.click('button:text-is("Sblocca")'); await p.wait_for_selector('.tabbar', timeout=15000)
        await cdp.send('WebAuthn.disable')
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(300)
        # lock/unlock
        await p.click('button[aria-label=Blocca]'); await p.wait_for_selector('button:text-is("Sblocca")')
        await p.fill('input[type=password]','sbagliata'); await p.click('button:text-is("Sblocca")'); await p.wait_for_timeout(1500)
        check('passphrase sbagliata rifiutata', 'errata' in await p.inner_text('[role=alert]'))
        await p.fill('input[type=password]',PASS); await p.click('button:text-is("Sblocca")'); await p.wait_for_selector('.quick', timeout=15000)
        print('trophies:', await p.evaluate("(async()=> (await import('./js/vault.js')).list('trophies').map(t=>t.id).join(','))()"))
        # check IndexedDB has no plaintext
        raw=await p.evaluate("""new Promise(r=>{const q=indexedDB.open('ritmo');q.onsuccess=()=>{const t=q.result.transaction('kv').objectStore('kv').get('vault');t.onsuccess=()=>r(JSON.stringify(t.result))}})""")
        check('IndexedDB senza testo in chiaro', not any(w in raw for w in ['Pannello','Lubrificante','intensity']))
        # sync setup
        await p.evaluate("location.hash='#/altro/sicurezza'"); await p.wait_for_timeout(500)
        await p.fill('input[placeholder="github_pat_…"]','github_pat_TEST')
        exp = await p.evaluate("(()=>{const x=new Date(); x.setDate(x.getDate()+5); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`})()")
        await p.fill('main input[type=date]', exp)
        await p.click('text=Salva e sincronizza'); await p.wait_for_timeout(2500)
        await p.evaluate("location.hash='#/oggi'"); await p.wait_for_timeout(600)
        check('promemoria di scadenza del token in Oggi', 'Token GitHub' in await p.inner_text('main') and 'scade tra 5 giorni' in await p.inner_text('main'))
        await p.evaluate("location.hash='#/altro/sicurezza'"); await p.wait_for_timeout(500)
        check('sync: file remoto creato', remote['content'] is not None)
        check('sync: file remoto senza testo in chiaro', remote['content'] is not None and not any(w in remote['content'] for w in ['Pannello','Lubrificante','intensity']))
        # device B restore
        c2,q=await device(br,'B', ios=True)
        await q.click('text=Ho già un archivio su GitHub'); await q.wait_for_timeout(200)
        await q.fill('input[placeholder="github_pat_…"]','github_pat_TEST')
        await q.fill('input[autocomplete="current-password"]',PASS)
        await q.click('button:has-text("Ripristina")'); await q.wait_for_selector('.quick', timeout=20000)
        nB=await q.evaluate("(async()=> (await import('./js/vault.js')).list('sessions').length)()")
        print('B sessions after restore:', nB)
        # voce e illustrazioni: caricate da A, cifrate, scaricate da B al primo avvio
        nA_files = await p.evaluate("(async()=>{ const l=await (await import('./js/vault.js')).getLocal(); return (l.voice||[]).length+(l.illus||[]).length })()")
        check('file: A li carica tutti su GitHub', nA_files > 0 and len(media) == nA_files, f'{len(media)} su {nA_files}')
        check('file: su GitHub restano cifrati', media and not any('VOCEMARKER' in m['text'] or 'IHDR' in m['text'] for m in media.values()) and all(json.loads(m['text'])['app']=='ritmo-media' for m in media.values()))
        # due sync insieme, con i file già su GitHub ma "da ricaricare": nessun errore, una sola sync alla volta
        await p.evaluate("(async()=>{ const V=await import('./js/vault.js'); await V.setLocal({...(await V.getLocal()), mediaUp:{}}); })()")
        await p.evaluate("document.getElementById('toasts').innerHTML=''")
        await p.evaluate("(async()=>{ const A=(await import('./js/app.js')).App; await Promise.all([A.syncNow(), A.syncNow({quiet:true})]); })()"); await p.wait_for_timeout(500)
        t = await p.inner_text('#toasts')
        check('file: due sync insieme senza errori', 'non riuscita' not in t and 'file no' not in t and len(media) == nA_files, t)
        await q.wait_for_timeout(2500)
        gotB = await q.evaluate("""(async()=>{ const V=await import('./js/vault.js'); const l=await V.getLocal(); const v=(l.voice||[])[0], x=(l.illus||[])[0]; if(!v||!x) return 'mancano: voce '+(l.voice||[]).length+', illustrazioni '+(l.illus||[]).length;
            const a=new TextDecoder().decode(new Uint8Array(await V.readAudio(v.id))); const b=new Uint8Array(await V.readImage(x.id)); return a.includes('VOCEMARKER') && b[1]===0x50 && x.tech==='squeeze' ? 'ok' : 'contenuto diverso'; })()""")
        check('file: B ritrova voce e illustrazioni', gotB == 'ok', gotB)
        # iPhone (B senza navigator.vibrate): un tic nello stesso tocco, su pulsanti e scelte
        # iOS 26.5+: il dito tocca un interruttore nativo invisibile dentro il pulsante; il pulsante funziona come prima
        await q.evaluate("window.__hxHits=0")
        await q.evaluate("location.hash='#/diario'"); await q.wait_for_timeout(500)
        await q.click('main .seg button:text-is("Da solo")'); await q.wait_for_timeout(200)
        pressed = await q.get_attribute('main .seg button:text-is("Da solo")', 'aria-pressed')
        await q.click('.tabbar button.tab >> nth=0'); await q.wait_for_timeout(500)
        hits, armed, hash_ = await q.evaluate("[window.__hxHits, [...document.querySelectorAll('button')].every(b => b.querySelector(':scope > input.hx[switch]')), location.hash]")
        check('vibrazione iPhone: il tocco passa dall interruttore nativo e il pulsante risponde', hits == 2 and pressed == 'true' and armed and hash_ == '#/oggi', f'{hits} tocchi, premuto {pressed}, tutti armati {armed}, {hash_}')
        await q.evaluate("(async()=>{const V=await import('./js/vault.js'); await V.put('ideas',{id:'fromB',title:'Idea da B',cat:'Tecnica',status:'da provare'});})()")
        await q.evaluate("(async()=>{ await (await import('./js/app.js')).App.syncNow() })()"); await q.wait_for_timeout(2500)
        await p.evaluate("(async()=>{ await (await import('./js/app.js')).App.syncNow() })()"); await p.wait_for_timeout(2500)
        check('sync: A riceve la modifica di B', await p.evaluate("(async()=> !!(await import('./js/vault.js')).getRec('ideas','fromB'))()"))
        # A resta aperto: la modifica di B arriva da sola quando A torna in primo piano, senza toccare Sincronizza
        await q.evaluate("(async()=>{const V=await import('./js/vault.js'); await V.put('ideas',{id:'fromB2',title:'Seconda idea da B',cat:'Tecnica',status:'da provare'}); await (await import('./js/app.js')).App.syncNow();})()")
        await p.wait_for_timeout(31000)
        await p.evaluate("(()=>{ const set=v=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>v}); set(true); document.dispatchEvent(new Event('visibilitychange')); set(false); document.dispatchEvent(new Event('visibilitychange')); })()")
        await p.wait_for_timeout(3000)
        check('sync: in primo piano A prende da solo le novità di B', await p.evaluate("(async()=> !!(await import('./js/vault.js')).getRec('ideas','fromB2'))()") and await p.evaluate("!!document.querySelector('.tabbar')"))
        check('sync: protocollo personalizzato arriva su B', await q.evaluate("(async()=> (await import('./js/vault.js')).list('protocols').some(x=>x.name==='Prova mia'))()"))
        check('sync: voce personale non va su GitHub', 'audio' not in json.loads(remote['content']) and len(remote['content']) < 400000)
        # change passphrase on A, then B must ask
        NEW='nuova frase molto lunga 2026'
        await p.evaluate(f"(async()=>{{const V=await import('./js/vault.js'); await V.changePassphrase('{NEW}'); await (await import('./js/app.js')).App.syncNow();}})()"); await p.wait_for_timeout(4000)
        print('A toasts:', await p.inner_text('#toasts'))
        reenc = await p.evaluate("""(async()=>{ const V=await import('./js/vault.js'); const l=await V.getLocal(); const v=(l.voice||[])[0]; if(!v) return 'nessun file';
            try { const b=new Uint8Array(await V.readAudio(v.id)); return new TextDecoder().decode(b).includes('VOCEMARKER') ? 'ok' : 'contenuto diverso'; } catch(e) { return 'errore '+e.name; } })()""")
        check('voce personale ricifrata dopo il cambio di passphrase', reenc == 'ok', reenc)
        img2 = await p.evaluate("(async()=>{ const V=await import('./js/vault.js'); const l=await V.getLocal(); const x=(l.illus||[])[0]; if(!x) return 'nessuna'; try { const b=new Uint8Array(await V.readImage(x.id)); return b[1]===0x50 ? 'ok' : 'contenuto diverso'; } catch(e) { return 'errore '+e.name; } })()")
        check('illustrazioni ricifrate dopo il cambio di passphrase', img2 == 'ok', img2)
        new_salt = await p.evaluate("(async()=> (await import('./js/vault.js')).currentSaltB64())()")
        check('file: ricaricati su GitHub con la chiave nuova', media and all(json.loads(m['text'])['kdf']['salt']==new_salt for m in media.values()))
        print('remote:', json.loads(remote['content']).get('keyDate'), json.loads(remote['content'])['kdf']['salt'], 'sha', remote['sha'])
        print('B state:', await q.evaluate("(async()=>{const V=await import('./js/vault.js'); const S=await import('./js/sync.js'); return {unlocked:V.isUnlocked(), conf: await S.configured(), keyDate:V.currentKeyDate(), salt:V.currentSaltB64(), html: document.body.innerText.slice(0,200)} })()"))
        sync=asyncio.create_task(q.evaluate("(async()=>{ await (await import('./js/app.js')).App.syncNow() })()"))
        await q.wait_for_selector('text=Passphrase richiesta', timeout=15000)
        await q.screenshot(path=SHOTS+'20-askpass.png')
        await q.fill('.sheet-wrap:not(.out) .sheet input[type=password]',NEW); await q.click('.sheet-wrap:not(.out) .sheet button:has-text("Continua")')
        await sync; await q.wait_for_timeout(3000)
        await q.click('button[aria-label=Blocca]'); await q.wait_for_selector('button:text-is("Sblocca")')
        await q.fill('input[type=password]',NEW); await q.click('button:text-is("Sblocca")')
        try:
            await q.wait_for_selector('.quick', timeout=15000); check('B si sblocca con la nuova passphrase', True)
        except Exception: check('B si sblocca con la nuova passphrase', False)
        await q.wait_for_timeout(2500)
        voiceB = await q.evaluate("(async()=>{ const V=await import('./js/vault.js'); const v=((await V.getLocal()).voice||[])[0]; try { return new TextDecoder().decode(new Uint8Array(await V.readAudio(v.id))).includes('VOCEMARKER') ? 'ok' : 'diverso'; } catch(e) { return 'errore '+e.name; } })()")
        check('file: B legge la voce anche dopo il cambio di passphrase', voiceB == 'ok', voiceB)
        # eliminata su B, sparisce da GitHub e da A
        await q.evaluate("(async()=>{ const I=await import('./js/illus.js'); const x=(await I.listIllus())[0]; await I.removeIllus(x.id); await (await import('./js/app.js')).App.syncNow(); })()"); await q.wait_for_timeout(2500)
        await p.evaluate("(async()=>{ await (await import('./js/app.js')).App.syncNow() })()"); await p.wait_for_timeout(2500)
        leftA = await p.evaluate("(async()=> ((await (await import('./js/vault.js')).getLocal()).illus||[]).length)()")
        check('file: eliminato su B, sparisce da GitHub e da A', leftA == 0 and not any(json.loads(m['text'])['kind']=='img' for m in media.values()), f'A {leftA}, GitHub {len(media)}')
        # desktop: ogni schermata a 1280x860
        await p.set_viewport_size({'width':1280,'height':860})
        await screens(p, 'd')
        await br.close()
    print('\n'.join(errors) or 'no console errors')
    check('nessun errore in console', not errors)
    print('\nFALLITI: ' + ', '.join(fails) if fails else '\nTUTTI I CONTROLLI OK')
    sys.exit(1 if fails else 0)
asyncio.run(main())
