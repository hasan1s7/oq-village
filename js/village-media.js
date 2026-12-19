// OQ's original village scores and pixel paintings. No external media, account, or network calls.
(() => {
  'use strict';
  const OQ = window.OQ, V = OQ.views = OQ.views || {};
  const tracks = [
    { name: 'Copper Kettle Blues', tempo: 84, meter: 4, form: '12-bar C blues · warm piano',
      chords: ['C7','C7','C7','C7','F7','F7','C7','C7','G7','F7','C7','G7'],
      phrases: [[72,75,77,78,79],[82,79,77],[72,75,77,78,79],[84,82,79],
        [77,80,82,83,84],[87,84,82],[79,77,75,72],[72,74,75],[79,82,84,85,86],
        [84,82,80,77],[75,76,79,72],[71,74,77,79]] },
    { name: 'Jasmine at Dusk', tempo: 72, meter: 4, form: 'D minor · lyrical piano',
      chords: ['Dm9','Bbmaj7','Gm9','A7','Dm9','Fmaj7','Bbmaj7','A7','Gm9','Bbmaj7','A7','Dm9'],
      phrases: [[77,76,74],[69,72,74],[79,77,74],[73,76,79],[81,77,74],[76,77,81],
        [84,81,77],[76,73,69],[70,74,77],[81,77,74],[73,76,79],[77,76,74]] },
    { name: 'Observatory Waltz', tempo: 108, meter: 3, form: 'E-flat major · soft waltz',
      chords: ['Ebmaj7','Abmaj7','Cm9','Bb7','Ebmaj7','Gm9','Abmaj7','Bb7','Cm9','Gm9','Abmaj7','Bb7','Fm9','Bb7','Ebmaj7','Ebmaj7'],
      phrases: [[75,79,82],[84,82,79],[79,77,75],[74,77,80],[87,86,82],[79,77,74],
        [75,79,84],[86,82,80],[79,84,87],[82,79,77],[75,77,79],[74,77,80],
        [77,80,84],[82,80,77],[75,79,74],[75]] }
  ];
  const chords = {
    C7:[36,52,58,62],F7:[41,51,57,60],G7:[43,53,59,62],Dm9:[38,53,60,64],
    Bbmaj7:[46,57,62,65],Gm9:[43,53,58,69],A7:[45,55,61,64],Fmaj7:[41,52,57,60],
    Ebmaj7:[39,53,55,62],Abmaj7:[44,55,60,63],Cm9:[36,51,58,62],Bb7:[46,56,62,65],Fm9:[41,51,56,67]
  };
  function score(track) {
    const beat = 60 / track.tempo, list = [];
    const add = (bar, t, n, v, d) => list.push({ t:(bar * track.meter + t) * beat, n, v, d:d * beat });
    track.chords.forEach((h, b) => {
      const [bass, ...right] = chords[h], waltz = track.meter === 3;
      add(b, 0, bass, 0.53, 1.25);
      if (!waltz) add(b, 2, bass + (b % 4 === 3 ? 7 : 12), 0.35, 1.1);
      const times = waltz ? [1,2] : track.name.endsWith('Blues') ? [1.07,2.62] : [0.62,2.45];
      times.forEach((t,i) => right.forEach((n,j) => add(b,t + j * 0.035,n,0.19 + (i === 0 ? 0.09 : 0),0.59)));
      const phrase = track.phrases[b], ticks = waltz ? [0.12,1.45,2.12] : track.name.endsWith('Blues') ? [0.10,0.71,1.14,1.72,2.15] : [0.16,1.49,2.75];
      phrase.forEach((n,i) => add(b,ticks[i],n,0.44 + 0.11 * Math.cos(i + b * 2),i === phrase.length - 1 ? 0.85 : 0.45));
    });
    return { length:track.chords.length * track.meter * beat + 0.55, events:list.sort((a,b) => a.t - b.t) };
  }
  const scores = tracks.map(score);
  let selected = 0, offset = 0, begin = 0, cursor = 0, channel = null, queue = 0, generation = 0, pending = false, message = '';
  const byId = (id) => document.getElementById(id);
  const fmt = (s) => Math.floor(Math.max(0,s) / 60) + ':' + String(Math.floor(Math.max(0,s) % 60)).padStart(2,'0');
  const position = () => channel ? Math.max(0,channel.now() - begin) : offset;
  function playlistUI() {
    const n = byId('oq-music-status');
    if (n) n.textContent = message || (pending ? 'Starting audio…' : channel ? 'Playing · ' + tracks[selected].name : offset ? 'Paused · ' + tracks[selected].name : 'Ready · ' + tracks[selected].name);
    const t = byId('oq-music-time');
    if (t) t.textContent = fmt(Math.min(position(),scores[selected].length)) + ' / ' + fmt(scores[selected].length);
    const b = byId('oq-music-play');
    if (b) { b.textContent = channel ? 'Pause' : pending ? 'Cancel' : offset ? 'Resume' : 'Play'; b.setAttribute('aria-label', b.textContent + ' playlist'); }
    const menu = byId('b-village-playlist');
    if (menu) menu.textContent = channel ? 'Music ▸' : 'Music';
    tracks.forEach((_,i) => { const node = byId('oq-track-' + i); if (node) node.setAttribute('aria-pressed', String(selected === i)); });
  }
  function stop(keep) {
    offset = keep ? Math.min(position(), scores[selected].length) : 0;
    pending = false; generation++; clearInterval(queue); queue = 0;
    if (channel) { channel.close(); channel = null; }
    playlistUI();
  }
  function pump() {
    if (!channel) return;
    const s = scores[selected], now = channel.now();
    if (now - begin >= s.length) {
      stop(false);
      if (selected < scores.length - 1) { selected++; void play(); }
      else { message = 'Playlist ended.'; playlistUI(); }
      return;
    }
    while (cursor < s.events.length && begin + s.events[cursor].t <= now + 0.13) {
      const e = s.events[cursor++], when = begin + e.t;
      if (when >= now - 0.035) channel.note(e.n,Math.max(now,when),e.v,e.d);
    }
    // Do not write unchanged live-region text on every scheduler tick.
    const t = byId('oq-music-time'), display = fmt(Math.min(position(),s.length)) + ' / ' + fmt(s.length);
    if (t && t.textContent !== display) t.textContent = display;
  }
  async function play() {
    if (channel || pending) return;
    message = ''; pending = true; const token = ++generation; playlistUI();
    try {
      const output = await OQ.music.playlistChannel();
      if (token !== generation) { output.close(); return; }
      pending = false; channel = output;
      if (offset >= scores[selected].length) offset = 0;
      cursor = scores[selected].events.findIndex((e) => e.t >= offset);
      if (cursor < 0) cursor = scores[selected].events.length;
      begin = output.now() + 0.075 - offset;
      pump(); queue = setInterval(pump,45); playlistUI();
    } catch (_) { if (token === generation) { pending = false; message = 'Audio did not start. Press Play to retry.'; playlistUI(); } }
  }
  function choose(i) {
    const playing = !!channel || pending;
    message = ''; stop(false);
    selected = ((i % tracks.length) + tracks.length) % tracks.length; playlistUI();
    if (playing) void play();
  }
  V['village-playlist'] = (view) => {
    const {el,head,back} = OQ.ui, button = (id,label,f) => el('button',{type:'button',id,class:'px',text:label,onclick:f});
    return [head('Village playlist','Three original piano scores. Start when you want; the playlist stays on when you walk away or open an instrument.'),
      el('p',{id:'oq-music-status',role:'status',text:message || (pending ? 'Starting audio…' : channel ? 'Playing · ' + tracks[selected].name : offset ? 'Paused · ' + tracks[selected].name : 'Ready · ' + tracks[selected].name)}),
      el('p',{id:'oq-music-time',class:'note',text:fmt(position()) + ' / ' + fmt(scores[selected].length)}),
      el('div',{class:'btns'},button('oq-music-prev','Previous track',() => choose(selected-1)),button('oq-music-play',channel ? 'Pause' : pending ? 'Cancel' : offset ? 'Resume' : 'Play',() => { if (channel || pending) { message = ''; stop(!!channel); } else void play(); }),button('oq-music-next','Next track',() => choose(selected+1)),button('oq-music-stop','Stop',() => { message = ''; stop(false); })),
      ...tracks.map((t,i) => el('button',{id:'oq-track-' + i,type:'button',class:'row','aria-pressed':String(i === selected),onclick:() => choose(i)},el('span',{class:'t',text:t.name}),el('small',{text:t.form + ' · ' + fmt(scores[i].length)}))),
      view.from ? back('Back',view.from) : null];
  };

  const paintings = [
    ['Last Lantern','Dusk over the road to Copper Kettle.', ['#18283d','#67435f','#ba705b','#efbb85','#323b44','#1c4946','#182e33','#f3cc87'], 1],
    ['The Jasmine Gate','A garden seen through an old stone arch.', ['#1d2830','#3b5151','#58745f','#76805d','#314a35','#69794b','#263732','#e5d5b0'], 2],
    ['Blackwater Reeds','One small boat in the water after dark.', ['#141f39','#283d67','#496182','#887c91','#33465c','#304b56','#192d37','#c9d4e4'], 3],
    ['First Snow','A blue morning at the Observatory.', ['#384659','#627684','#a4b9bc','#d0d0bb','#728387','#45686b','#374d50','#e2e7d4'], 4],
    ['House Above the Clouds','A lone observatory on a lavender ridge.', ['#2d2948','#5d5477','#a491a6','#c1a8a6','#4c4d63','#4b6466','#303e4d','#f3d5aa'], 5],
    ['Apricots After Rain','The open market after the last shower.', ['#363646','#68596c','#bc8a76','#cfac86','#5b6255','#747b4c','#3c4439','#f4bd73'], 6]
  ];
  let painting = 0, revolving = !matchMedia('(prefers-reduced-motion: reduce)').matches, slideTimer = 0;
  function paint(cv, record) {
    const ctx = cv.getContext('2d'), [,,c,s] = record;
    if (!ctx) return;
    const box = (x,y,w,h,color) => { ctx.fillStyle = color; ctx.fillRect(x,y,w,h); };
    const rand = (n) => { const x = Math.sin(n * 67.891 + s * 104.71) * 12647.4613; return x - Math.floor(x); };
    const disk = (x,y,r,color) => { for (let j=-r;j<=r;j++) { const d=Math.floor(Math.sqrt(r*r-j*j)); box(x-d,y+j,d*2+1,1,color); } };
    for (let y=0;y<48;y++) box(0,y,96,1,c[Math.min(3,Math.floor(y/10))]);
    if (s !== 2 && s !== 6) { disk(65 + s * 2,13,5,c[7]); }
    for (let i=0;i<47;i++) { const x=Math.floor(rand(i)*96),y=Math.floor(rand(i+83)*24); if (s===3 || s===5 || i%4===0) box(x,y,i%7===0?2:1,1,c[7]); }
    for (let x=0;x<96;x++) {
      const a = Math.floor(29 + Math.sin(x / (6+s) + s) * 4 + Math.sin(x / 4) * 2);
      const b = Math.floor(35 + Math.sin(x / 13 - s) * 5);
      box(x,a,1,48-a,c[4]); box(x,b,1,48-b,c[5]);
      if (x % 4 === 0) box(x,41+Math.floor(rand(x)*7),2,1,c[4]);
    }
    if (s === 2) {
      box(0,2,18,46,c[6]); box(78,2,18,46,c[6]); box(18,0,60,8,c[6]);
      for (let k=0;k<18;k++) { box(18+k,8,1,17-k,c[6]); box(77-k,8,1,17-k,c[6]); }
      for (let i=0;i<68;i++) box(Math.floor(rand(i+41)*96),30+Math.floor(rand(i+4)*18),1,1,i%4===0?c[7]:c[4]);
      for(let y=36;y<48;y++) box(46-(y-36),y,(y-36)*2+4,1,c[3]);
    } else if (s === 3) {
      box(0,36,96,12,c[5]); for (let i=0;i<34;i++) box(Math.floor(rand(i+3)*87),37+Math.floor(rand(i+60)*11),2+i%7,1,i%5===0?c[7]:c[4]);
      box(44,40,17,2,c[6]); box(47,42,11,1,c[6]); box(49,32,1,8,c[7]); box(50,35,6,3,c[3]);
    } else if (s === 6) {
      for (let x=7;x<87;x+=19) { box(x,26,16,3,c[7]); box(x+1,29,14,2,c[3]); box(x+1,31,1,11,c[6]); box(x+14,31,1,11,c[6]); box(x+2,38,12,3,c[0]); for(let i=0;i<5;i++) box(x+2+i*2,37-i%2,2,1,c[7]); }
    } else {
      const xx=15 + s * 5;
      if (s === 5 || s === 4) { disk(xx+6,28,6,c[3]); box(xx,29,13,9,c[6]); box(xx+5,32,3,2,c[7]); }
      else { box(xx,28,14,10,c[6]); for(let j=0;j<5;j++) box(xx-2+j,27-j,18-2*j,1,c[0]); box(xx+3,31,3,3,c[7]); box(xx+11,30,1,3,c[7]); }
      for(let i=0;i<10;i++) { const x=Math.floor(rand(i+31)*96), y=37+Math.floor(rand(i+8)*11), h=3+i%4; for(let j=0;j<h;j++) box(x-j,y-h+j,2*j+1,1,c[6]); }
    }
  }
  function galleryPaint() {
    const cv = byId('oq-gallery-canvas'); if (!cv) return;
    const item = paintings[painting];
    cv.setAttribute('aria-label',item[0] + '. ' + item[1]);
    paint(cv,item);
    byId('oq-gallery-caption').textContent = (painting + 1) + '/' + paintings.length + ' · ' + item[0] + ' · ' + item[1];
    const b = byId('oq-gallery-pause'); b.textContent = revolving ? 'Pause rotation' : 'Start rotation'; b.setAttribute('aria-pressed', String(revolving));
  }
  function galleryTimer() {
    clearInterval(slideTimer); slideTimer = 0;
    if (revolving && !document.hidden && byId('oq-gallery-canvas')) slideTimer = setInterval(() => {
      if (!byId('oq-gallery-canvas') || OQ.ui.current()?.kind !== 'village-gallery') { clearInterval(slideTimer); slideTimer = 0; return; }
      painting = (painting + 1) % paintings.length; galleryPaint();
    },9000);
  }
  function movePainting(delta) { painting = (painting + paintings.length + delta) % paintings.length; galleryPaint(); galleryTimer(); }
  V['village-gallery'] = (view) => {
    const {el,head,back} = OQ.ui, item = paintings[painting];
    const cv = el('canvas',{id:'oq-gallery-canvas',width:96,height:48,role:'img','aria-label':item[0] + '. ' + item[1],style:'display:block;width:100%;max-width:640px;height:auto;margin:0 auto;image-rendering:pixelated;border:4px solid var(--wood-hi);box-sizing:border-box'});
    paint(cv,item);
    queueMicrotask(galleryTimer);
    const button = (id,label,f) => el('button',{id,type:'button',class:'px',text:label,onclick:f});
    const toggle = button('oq-gallery-pause',revolving ? 'Pause rotation' : 'Start rotation',() => { revolving = !revolving; galleryPaint(); galleryTimer(); });
    toggle.setAttribute('aria-pressed',String(revolving));
    return [head('Rotating gallery','Six original pixel paintings from around the Village. Rotation can be paused at any time.'),
      el('figure',{style:'margin:12px 0'},cv,el('figcaption',{id:'oq-gallery-caption',class:'note','aria-live':'off',text:(painting + 1) + '/' + paintings.length + ' · ' + item[0] + ' · ' + item[1]})),
      el('div',{class:'btns'},button('oq-gallery-prev','Previous painting',() => movePainting(-1)),toggle,button('oq-gallery-next','Next painting',() => movePainting(1))),
      view.from ? back('Back',view.from) : null];
  };
  document.addEventListener('visibilitychange',() => { if (document.hidden && (channel || pending)) { message = ''; stop(!!channel); } galleryTimer(); });
  document.addEventListener('DOMContentLoaded',() => {
    const button = OQ.ui.el('button',{id:'b-village-playlist',type:'button',class:'px','aria-label':'Village playlist',text:'Music',onclick:() => OQ.ui.open({kind:'village-playlist'})});
    byId('b-inst')?.after(button);
  });
})();
