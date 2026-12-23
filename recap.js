(() => {
  const byId = id => document.getElementById(id);
  const write = (id, value) => { byId(id).textContent = value; };
  const button = document.querySelector('.menu');
  const menuOpen = () => button.getAttribute('aria-expanded') === 'true';
  const closeMenu = () => button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => button.setAttribute('aria-expanded', String(!menuOpen())));
  document.addEventListener('click', e => {
    if (!button.contains(e.target)) closeMenu();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menuOpen()) { closeMenu(); button.focus(); }
  });
  document.addEventListener('focusin', e => { if (!e.target.closest('nav')) closeMenu(); });
  matchMedia('(max-width:960px)').addEventListener('change', closeMenu);

  const months = document.createElement('div');
  months.className = 'months';
  TL.forEach(({m}) => {
    const link = document.createElement('a');
    link.href = '#' + m.toLowerCase();
    link.textContent = m.slice(0,3);
    link.setAttribute('aria-label', m);
    months.append(link);
  });
  document.querySelector('#timeline .head').append(months);

  const stamp = date => new Date(date).toLocaleString('en-GB', {
    day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit',timeZone:'UTC'
  }) + ' UTC';
  const dayLabel = (iso, year=false) => new Date(iso+'T00:00:00Z').toLocaleDateString('en-GB', {
    day:'numeric',month:'short',year:year?'numeric':undefined,timeZone:'UTC'
  });
  const decimal = n => n.toLocaleString('en-US', {minimumFractionDigits:2,maximumFractionDigits:2});
  const counter = byId('counter');
  let frame;
  function showCount(target, start) {
    cancelAnimationFrame(frame);
    counter.setAttribute('aria-label', fmt(target)+' creations powered');
    const t0 = performance.now();
    const update = now => {
      const t = reduced.matches ? 1 : Math.max(0,Math.min(1,(now-t0)/1450));
      const n = Math.round(target - (target-start)*(1-t)**4);
      counter.replaceChildren(...Array.from(fmt(n), ch => {
        const span=document.createElement('span');
        if(ch===',')span.className='sep';
        span.textContent=ch;
        return span;
      }));
      if (t<1) frame=requestAnimationFrame(update);
    };
    update(t0);
  }
  let network;
  function setNetwork(data) {
    const {usignupAddress:users,jobCompleteWorker:total,uloginWorkerAddress:gpus,asOf}=data;
    if (![users,total,gpus].every(n=>Number.isSafeInteger(n)&&n>0) || !Date.parse(asOf)) return;
    if (network && Date.parse(asOf)<=Date.parse(network.asOf)) return;
    if (network?.jobCompleteWorker!==total) showCount(total,network?.jobCompleteWorker||150000000);
    network=data;
    const millions=Math.floor(total/1e6);
    write('creations',millions+'M+');
    if(asOf.startsWith('2026-')){
      write('million',millions);
      write('growth','+'+(millions-150)+'M');
    }
    write('users',fmt(Math.floor(users/1000))+'K+');
    write('signups',fmt(users));
    write('gpus',fmt(gpus));
    document.querySelectorAll('.net-time').forEach(el=>el.textContent=stamp(asOf));
  }

  const svg=byId('chart'), slider=byId('day-slider');
  let burn, selected=0, left, step;
  function select(index) {
    if (!burn) return;
    svg.querySelector('[data-active]')?.removeAttribute('data-active');
    selected=Math.max(0,Math.min(index,burn.days.length-1));
    slider.value=selected;
    const [day,usd,burned]=burn.days[selected];
    const label=dayLabel(day,true)+' · '+decimal(usd)+' USDT · '+fmt(Math.round(burned))+' SOGNI burned';
    write('readout',label);
    slider.setAttribute('aria-valuetext',label);
    svg.querySelector('[data-day="'+selected+'"]')?.setAttribute('data-active','');
  }
  function drawChart() {
    if(!burn || !svg.clientWidth) return;
    const rows=burn.days, W=svg.clientWidth, H=svg.clientHeight;
    const top=12, base=H-28, max=Math.max(...rows.map(d=>d[1]),1);
    const unit=Math.max(1,Math.ceil(max/4000))*1000;
    const cap=Math.ceil(max/unit)*unit;
    left=W<380?33:43;
    step=(W-left-6)/rows.length;
    const intervals=Math.max(1,Math.floor((W-left-34)/65));
    const ticks=new Set(Array.from({length:intervals+1},(_,i)=>Math.round(i*(rows.length-1)/intervals)));
    let s='<defs><linearGradient id="fire" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#ff3df2"/><stop offset=".55" stop-color="#ff7a1a"/><stop offset="1" stop-color="#ffe14a"/></linearGradient></defs>';
    for(let v=0;v<=cap;v+=unit) {
      const y=base-(base-top)*v/cap;
      s+='<path stroke="#302720" d="M'+left+' '+y+'H'+W+'"/><text x="'+(left-6)+'" y="'+(y+4)+'" text-anchor="end">$'+v/1000+'k</text>';
    }
    rows.forEach(([date,usd],i)=>{
      const h=(base-top)*usd/cap, x=left+(i+.5)*step;
      s+='<rect data-day="'+i+'" x="'+(x-step*.36)+'" y="'+(base-h)+'" width="'+step*.72+'" height="'+h+'" rx="2" fill="url(#fire)"/>';
      if(ticks.has(i)) s+='<text x="'+Math.max(left+12,Math.min(x,W-24))+'" y="'+(H-6)+'" text-anchor="middle">'+dayLabel(date)+'</text>';
    });
    svg.setAttribute('viewBox','0 0 '+W+' '+H);
    svg.innerHTML=s;
    select(selected);
  }
  function point(e) {
    if (step) select(Math.floor((e.clientX-svg.getBoundingClientRect().left-left)/step));
  }
  svg.addEventListener('pointerdown',point);
  svg.addEventListener('pointermove',point);
  slider.addEventListener('input',()=>select(+slider.value));
  new ResizeObserver(drawChart).observe(svg);
  function setBurn(data) {
    const {asOf,days,usd,buys,burns,initial,burned,fees}=data;
    if(!Date.parse(asOf) || (burn&&Date.parse(asOf)<=Date.parse(burn.asOf))) return;
    if(!days.length || days.at(-1)[0]!==asOf.slice(0,10) || !days.every(([d,u,n])=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(u)&&Number.isFinite(n))) return;
    if(![usd,buys,burns,initial,burned,fees].every(Number.isFinite) || Math.abs(days.reduce((s,d)=>s+d[1],0)-usd)>.01) return;
    if(!burn||selected===burn.days.length-1) selected=days.length-1;
    burn=data;
    const last=days.at(-1), pct=(100*burned/initial).toFixed(2)+'%';
    const short=(burned/1e6).toFixed(1)+'M';
    write('burn-total',fmt(Math.round(burned)));
    write('burned',short);
    write('moment-total',short);
    write('fees',(fees/1e6).toFixed(2)+'M');
    write('buys',fmt(buys));
    write('burn-count',fmt(burns));
    write('spent','$'+decimal(usd));
    write('avg','$'+fmt(Math.round((usd-last[1])/Math.max(1,days.length-1))));
    write('initial',fmt(initial));
    write('percent',pct);
    byId('supplybar').style.width=pct;
    write('period','USDT spent · '+dayLabel(days[0][0],last[0].slice(0,4)!=='2026')+' – '+dayLabel(last[0],true)+' (UTC)');
    document.querySelectorAll('.burn-time').forEach(el=>el.textContent=stamp(asOf));
    slider.max=days.length-1;
    drawChart();
  }
  // Serve a verified, same-origin snapshot. Both the timestamps and the partial day
  // come from the snapshot, never from a browser timer.
  let busy=false;
  async function refresh(){
    if(document.hidden||busy)return;
    busy=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),10000);
    try {
      const response=await fetch('./stats.json',{cache:'no-store',credentials:'omit',signal:controller.signal});
      if(!response.ok) throw new Error('No snapshot');
      const data=await response.json();
      setNetwork(data.network);
      setBurn(data.burn);
    } catch {
      if(!network){
        const original=Number(counter.textContent.replace(/,/g,''));
        if(Number.isSafeInteger(original)&&original>0)showCount(original,original);
      }
      if(!burn)write('readout','Daily figures unavailable. Open the live tracker below.');
    } finally {clearTimeout(timeout);busy=false;}
  }
  refresh();
  setInterval(refresh,60000);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('online',refresh);
})();
