'use strict';

const $ = id => document.getElementById(id);
const green = '#99f5ba', cyan = '#62dadc', orange = '#ffab76', muted = '#a4b8b5', grid = '#354848';
const vehicles = [['A', cyan], ['B', orange]];
const state = {sensor:'RADAR', mode:'space', t:250, radius:10, yaw:-0.47, pitch:0.48,
  speed:10, playing:false, cell:null};
let data, chart, density, heatBounds, lastFrame;
const group = () => data.sensors[state.sensor];
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
function clock(t) {
  const ticks=Math.round(t*10);
  return '06:'+String(Math.floor(ticks/600)).padStart(2,'0')+':'+
    String(Math.floor(ticks/10)%60).padStart(2,'0')+'.'+ticks%10;
}
function sampled(arr,t) {
  const index=clamp(t-1,0,arr.length-1), i=Math.floor(index), f=index-i;
  const a=arr[i], b=arr[Math.min(i+1,arr.length-1)];
  return a.map((v,k)=>v+f*(b[k]-v));
}
function surface(canvas) {
  const rect=canvas.getBoundingClientRect(), dpr=Math.min(devicePixelRatio||1,2);
  const w=Math.max(1,rect.width),h=Math.max(1,rect.height);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);
  c.fillStyle='#111a1c';c.fillRect(0,0,w,h);
  return {c,w,h};
}
function path(c,points,color,width=1,dash=[]){
  if(points.length<2)return;
  c.beginPath();c.setLineDash(dash);c.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
  c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
}
function fillPolygon(c,pts,color){
  if(pts.length<3)return;
  c.beginPath();c.moveTo(...pts[0]);for(const pt of pts.slice(1))c.lineTo(...pt);
  c.closePath();c.fillStyle=color;c.fill();
}
function label(c,txt,x,y,color=muted,align='left',size=11){
  c.font=size+'px ui-monospace, monospace';c.textAlign=align;c.textBaseline='middle';
  c.fillStyle=color;c.fillText(txt,x,y);
}
function dot(c,x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
function mark(c,p,v,color){
  dot(c,...p,8,color+'30');
  if(v==='A')dot(c,...p,4.2,color);
  else{c.fillStyle=color;c.fillRect(p[0]-3.6,p[1]-3.6,7.2,7.2);}
}
function sceneProjection(w,h){
  const co=Math.cos(state.yaw),si=Math.sin(state.yaw),sp=Math.sin(state.pitch),cp=Math.cos(state.pitch);
  function raw(x,y,t){
    const a=(x-3500)/2500,b=(y-1000)/230,z=t/260*.94;
    return [a*co+b*si,(a*si-b*co)*sp-z*cp];
  }
  const corners=[];
  for(const x of [800,6200])for(const y of [900,1100])for(const t of [0,260]) corners.push(raw(x,y,t));
  const bounds=[0,1].map(d=>[Math.min(...corners.map(p=>p[d])),Math.max(...corners.map(p=>p[d]))]);
  const scale=Math.min((w-94)/(bounds[0][1]-bounds[0][0]),(h-69)/(bounds[1][1]-bounds[1][0]));
  const mid=bounds.map(([a,b])=>(a+b)/2);
  const horizontal=Math.min((w-94)/(bounds[0][1]-bounds[0][0]),scale*1.6);
  return(x,y,t)=>{const [u,v]=raw(x,y,t);return [w/2+(u-mid[0])*horizontal,h/2+5+(v-mid[1])*scale];};
}
function axisPlane(c,p){
  for(let x=1000;x<=6000;x+=250){
    path(c,[p(x,900,0),p(x,1100,0)],x%1000===0?'#425454':'#293a3b');
    if(x%1000===0){const [u,v]=p(x,900,0);label(c,String(x/1000)+'k',u,v+12,muted,'center',10);}
  }
  for(let y=900;y<=1100;y+=25)path(c,[p(850,y,0),p(6150,y,0)],y%100===0?'#425454':'#293a3b');
  const end=p(6100,900,0);label(c,'x (m)',end[0],end[1]+24,muted,'center',10);
  const yend=p(850,1100,0);label(c,'y 1100 m',yend[0]-3,yend[1]+10,muted,'right',10);
  const spine=t=>p(900,1100,t);path(c,[spine(0),spine(260)],'#556863');
  for(const t of [0,100,200,260]){
    const [u,v]=spine(t);path(c,[[u-3,v],[u+3,v]],muted);
    label(c,t+' s',u-6,v,muted,'right',10);
  }
}
function drawTracks(c,project,space) {
  const {t}=state, n=data.cutoff;
  for(const [v,color] of vehicles){
    const tr=group().tracks[v], stop=Math.floor(t);
    const xyz=(pair,time)=>project(pair[0],pair[1],time);
    if(space){
      const xy=tr.xy.slice(0,stop).map(pair=>xyz(pair,0));
      const top=tr.xy.slice(0,stop).map((pair,i)=>xyz(pair,i+1));
      if(top.length>1){
        const curtain=c.createLinearGradient(0,chart.h*.23,0,chart.h*.89);
        curtain.addColorStop(0,color+'2b');curtain.addColorStop(1,color+'05');
        fillPolygon(c,top.concat(xy.slice().reverse()),curtain);
      }
      path(c,xy,color+'46',1.5,[3,4]);
      for(let j=25;j<=t;j+=25){
        const fix=tr.xy[j-1];path(c,[xyz(fix,0),xyz(fix,j)],color+'32',1,[2,4]);
      }
    }
    for(let i=0;i<Math.min(n,stop);i++){
      const p=xyz(tr.fix[i],i+1);dot(c,...p,space?1.35:1.75,color+'6e');
    }
    if(t>n){
      const edges=[[],[]];
      for(let j=n;j<=Math.ceil(t);j++){
        const tt=Math.min(j,t),[x,y]=sampled(tr.xy,tt),radius=1.96*Math.sqrt(sampled(tr.cov,tt)[2]);
        edges[0].push(project(x,y-radius,tt));edges[1].push(project(x,y+radius,tt));
      }
      fillPolygon(c,edges[0].concat(edges[1].reverse()),color+'35');
    }
    const measured=[],predicted=[];
    for(let j=1;j<=stop;j++){
      const p=xyz(tr.xy[j-1],j);
      if(j<=n)measured.push(p);
      if(j>=n)predicted.push(p);
    }
    const current=xyz(sampled(tr.xy,t),t);
    (t<=n?measured:predicted).push(current);
    c.shadowColor=color;c.shadowBlur=space?7:2;
    path(c,measured,color,2.2);path(c,predicted,color,2.3,[6,4]);c.shadowBlur=0;
    mark(c,current,v,color);
  }
}
function drawSpace(c,w,h){
  const p=sceneProjection(w,h);axisPlane(c,p);
  for(const [v,color] of vehicles){
    const pos=group().tracks[v].xy[0],a=p(...pos,1);
    label(c,'Vehicle '+v,a[0],a[1]-13,color,'center');
  }
  drawTracks(c,p,true);
  if(state.t>=data.cutoff){
    const stops=vehicles.map(([v])=>p(...group().tracks[v].xy[data.cutoff-1],data.cutoff));
    path(c,stops,'#a2c2ad80',1,[2,4]);
    const cx=(stops[0][0]+stops[1][0])/2, cy=(stops[0][1]+stops[1][1])/2;
    label(c,'200 s · last fix',cx,cy+13,'#b4c9bd','center',10);
  }
  label(c,'Time ↑   ·   y scale expanded',13,17,muted,'left',10);
}
function drawPlan(c,w,h){
  const x0=48,y0=30,r=w-18,b=h-39;
  const p=(x,y)=>[x0+(x-750)/5500*(r-x0),b-(y-865)/270*(b-y0)];
  for(let x=1000;x<=6000;x+=1000){
    const [u]=p(x,0);path(c,[[u,y0],[u,b]],grid);label(c,(x/1000)+'k',u,b+14,muted,'center');
  }
  for(let y=900;y<=1100;y+=50){
    const [,v]=p(0,y);path(c,[[x0,v],[r,v]],grid);label(c,String(y),x0-6,v,muted,'right');
  }
  label(c,'y (m)',12,16);label(c,'x (m)',r,h-10,muted,'right');
  c.save();c.beginPath();c.rect(x0,y0,r-x0,b-y0);c.clip();drawTracks(c,p,false);c.restore();
}
function drawLens(c,w,h){
  const [a,b]=vehicles.map(([v])=>sampled(group().tracks[v].xy,state.t));
  const [ca,cb]=vehicles.map(([v])=>sampled(group().tracks[v].cov,state.t));
  const mean=[a[0]-b[0],a[1]-b[1]], cov=ca.map((x,i)=>x+cb[i]);
  // The cloud and ellipse use a Cholesky factor of the relative position covariance.
  const l11=Math.sqrt(cov[0]), l21=cov[1]/l11, l22=Math.sqrt(Math.max(0,cov[2]-l21*l21));
  const box=Math.max(32,state.radius*1.12,Math.abs(mean[0])+3*l11,Math.abs(mean[1])+3*Math.sqrt(cov[2]));
  const size=Math.min((w-110)/2,(h-70)/2)/box;
  const cx=w/2,cy=h/2+4;
  const p=(x,y)=>[cx+x*size,cy-y*size];
  const sample=(u,v)=>p(mean[0]+l11*u,mean[1]+l21*u+l22*v);
  const power=10**Math.floor(Math.log10(box/2));
  const spacing=[1,2,5,10].map(v=>v*power).find(v=>v>=box/2);
  for(let j=-Math.floor(box/spacing);j<=Math.floor(box/spacing);j++){
    const k=j*spacing;
    path(c,[p(k,-box),p(k,box)],j===0?'#59716b':grid);
    path(c,[p(-box,k),p(box,k)],j===0?'#59716b':grid);
    label(c,String(k),p(k,0)[0],p(0,-box)[1]+13,muted,'center',10);
    if(j)label(c,String(k),p(-box,0)[0]-6,p(0,k)[1],muted,'right',10);
  }
  c.beginPath();c.arc(cx,cy,state.radius*size,0,2*Math.PI);
  c.fillStyle=green+'17';c.fill();c.strokeStyle=green;c.lineWidth=1.5;c.stroke();
  for(const [u,v] of data.normals)dot(c,...sample(u,v),1.5,cyan+'66');
  const ellipse=Array.from({length:121},(_,i)=>sample(Math.cos(i*Math.PI/60)*2.44775,Math.sin(i*Math.PI/60)*2.44775));
  path(c,ellipse,cyan,1.3,[4,3]);mark(c,[cx,cy],'B',orange);mark(c,p(...mean),'A',cyan);
  label(c,'Δy (m)',12,17);label(c,'Δx (m)',w-13,h-11,muted,'right');
  label(c,'B at origin · equal scales',w-13,17,muted,'right',10);
}
function redrawScene(){
  chart=surface($('scene'));const {c,w,h}=chart;
  ({space:drawSpace,plan:drawPlan,lens:drawLens})[state.mode](c,w,h);
}
function showTime(){
  const {t}=state;
  $('time').value=t;$('clock').value=clock(t);
  const pts=vehicles.map(([v,color])=>{
    const xy=sampled(group().tracks[v].xy,t);
    return {v,color,xy};
  });
  const [[ax,ay],[bx,by]]=pts.map(p=>p.xy);
  $('sep').textContent=Math.hypot(ax-bx,ay-by).toFixed(2)+' m';
  $('phase').textContent=t<=data.cutoff?'Filtered instant':'Forecast +'+(t-data.cutoff).toFixed(1)+' s';
  $('coords').innerHTML=pts.map(({v,color,xy})=>'<div class="coord"><b style="color:'+color+'">'+v+'</b> '+xy.map(x=>x.toFixed(1)).join(', ')+' m</div>').join('');
  redrawScene();
}
function view(mode){
  state.mode=mode;$('scene').dataset.mode=mode;
  $('viewTitle').textContent={space:'Space–time tracks',plan:'Measured and predicted tracks',lens:'Relative position cloud'}[mode];
  $('orbit').hidden=mode!=='space';
  document.querySelectorAll('[data-mode]').forEach(b=>{if(b.tagName==='BUTTON')b.setAttribute('aria-pressed',String(b.dataset.mode===mode));});
  const name=mode==='lens'?['A relative to B','B at origin','95% ellipse']:['Vehicle A','Vehicle B','Forecast'];
  $('legend').innerHTML=vehicles.map(([,c],i)=>'<span><i style="background:'+c+'"></i>'+name[i]+'</span>').join('')+
    '<span><span class="dash"></span> '+name[2]+'</span>'+(mode==='lens'?'':'<span>Band ±1.96σy</span>');
  redrawScene();
}
function readout(){
  const g=group(),q=g.quantiles;
  $('closest').textContent=clock(data.cutoff+g.tau);
  $('interval').textContent='95% interval '+clock(data.cutoff+q.lead[0])+' – '+clock(data.cutoff+q.lead[2]);
  $('miss').textContent=g.miss.toFixed(2)+' m';$('median').textContent=q.miss[1].toFixed(2)+' m';
  $('mid').textContent=g.mid.map(v=>v.toFixed(1)).join(', ')+' m';
  $('heatSensor').textContent=state.sensor;$('heat').setAttribute('aria-label',state.sensor+' heatmap of closest pass time and distance. Use arrow keys to inspect bins.');
}
function risk(){
  const n=Math.round(state.radius*4),g=group();
  $('radval').value=String(state.radius);
  for(const [key,id] of [['at50','fixed'],['miss','ever']]){
    const pct=(g.risk[key][n]*100).toFixed(1)+'%';$(id).textContent=pct;$(id+'bar').style.width=pct;
  }
}
function cellReadout(){
  if(!state.cell){$('bin').textContent='Hover or use arrow keys to inspect bins';return;}
  const [j,i]=state.cell;
  const range=j===0?'≤46.13':j===63?'≥53.88':(46+j/8).toFixed(2)+'–'+(46+(j+1)/8).toFixed(2);
  const dist=i===49?'≥49':i+'–'+(i+1);
  $('bin').textContent='+'+range+' s · '+dist+' m · '+group().density[i][j]+' draws';
}
function drawHeat(){
  density=surface($('heat'));const {c,w,h}=density;
  const bins=group().density,top=15,left=41,right=w-12,bottom=h-39;
  const dx=(right-left)/64,dy=(bottom-top)/50;
  heatBounds={left,top,right,bottom,dx,dy};
  const max=Math.max(...bins.flat());
  for(let i=0;i<50;i++)for(let j=0;j<64;j++){
    const f=Math.log1p(bins[i][j])/Math.log1p(max);
    const low=[19,35,39],mid=[48,123,136],high=[176,255,177];
    const a=f<.55?low:mid,b=f<.55?mid:high,s=f<.55?f/.55:(f-.55)/.45;
    c.fillStyle='rgb('+a.map((v,k)=>Math.round(v+s*(b[k]-v))).join(',')+')';
    c.fillRect(left+j*dx,bottom-(i+1)*dy,dx+.4,dy+.4);
  }
  const rY=bottom-state.radius*dy;
  path(c,[[left,rY],[right,rY]],green,1.3,[4,4]);
  for(const v of [0,10,20,30,40,50])label(c,v+' m',left-5,bottom-v*dy,muted,'right',10);
  for(let lead=46;lead<=54;lead+=2)label(c,'+'+lead,left+(lead-46)*8*dx,bottom+13,muted,'center');
  label(c,'Time after final fix (s)',(left+right)/2,h-8,muted,'center');
  if(state.cell){const [j,i]=state.cell;c.strokeStyle='#fff';c.lineWidth=1.5;c.strokeRect(left+j*dx,bottom-(i+1)*dy,dx,dy);}
  cellReadout();
}
function bars(){
  const key=$('metric').value,limit=Math.ceil(Math.max(...data.scores.map(s=>s[key]))/5)*5;
  const color={GPS:'#aa9bd4',RADAR:cyan,EKF:'#bdc7a6'};
  $('bars').innerHTML=vehicles.map(([v])=>'<div class="group"><label>Vehicle '+v+'</label>'+
    data.scores.filter(r=>r.v===v).map(r=>'<div class="row"><span>'+r.method+'</span><i style="width:'+
      (100*r[key]/limit)+'%;background:'+color[r.method]+'"></i><strong>'+r[key].toFixed(2)+' m</strong></div>').join('')+'</div>').join('');
  $('metricnote').textContent=key==='model'?'Calculated 2D position RMS at +50 s from the forecast covariance.':
    'RMS discrepancy against the same future radar fixes across 101 historical forecast origins. Reference measurement noise contributes to these scores.';
}
function stop(){state.playing=false;$('play').textContent='▶ Play';$('play').setAttribute('aria-label','Play timeline');}
function frame(now){
  if(!state.playing)return;
  state.t=Math.min(260,state.t+Math.min((now-lastFrame)/1000,.25)*state.speed);lastFrame=now;
  showTime();if(state.t>=260)stop();else requestAnimationFrame(frame);
}
function setTime(t){stop();state.t=clamp(t,1,260);showTime();}
function choose(sensor){
  state.sensor=sensor;
  document.querySelectorAll('[data-sensor]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sensor===sensor)));
  readout();showTime();risk();drawHeat();
}
function setup(){
  document.querySelectorAll('[data-sensor]').forEach(b=>b.onclick=()=>choose(b.dataset.sensor));
  document.querySelectorAll('button[data-mode]').forEach(b=>b.onclick=()=>view(b.dataset.mode));
  $('time').oninput=e=>setTime(+e.target.value);
  $('plus').onclick=()=>setTime(data.cutoff+data.lead);$('cutoff').onclick=()=>setTime(data.cutoff);
  $('speed').onchange=e=>state.speed=+e.target.value;
  $('play').onclick=()=>{
    if(state.playing){stop();return;}
    if(state.t>=260)state.t=1;
    state.playing=true;lastFrame=performance.now();$('play').textContent='Ⅱ Pause';
    $('play').setAttribute('aria-label','Pause timeline');requestAnimationFrame(frame);
  };
  $('jump').onclick=()=>{setTime(data.cutoff+group().tau);view('lens');};
  $('openlens').onclick=()=>{$('jump').click();$('trajectory').scrollIntoView();};
  $('radius').oninput=e=>{state.radius=+e.target.value;risk();drawHeat();if(state.mode==='lens')redrawScene();};
  $('metric').onchange=bars;
  $('left').onclick=()=>{state.yaw-=.18;redrawScene();};$('right').onclick=()=>{state.yaw+=.18;redrawScene();};
  $('reset').onclick=()=>{state.yaw=-.47;state.pitch=.48;redrawScene();};
  let drag=null;
  $('scene').onpointerdown=e=>{
    if(state.mode!=='space')return;
    drag=[e.clientX,e.clientY];e.target.setPointerCapture(e.pointerId);e.target.classList.add('dragging');
  };
  $('scene').onpointermove=e=>{
    if(!drag)return;
    state.yaw+=(e.clientX-drag[0])*.009;state.pitch=clamp(state.pitch+(e.clientY-drag[1])*.005,.12,1.1);
    drag=[e.clientX,e.clientY];redrawScene();
  };
  $('scene').onlostpointercapture=()=>{drag=null;$('scene').classList.remove('dragging');};
  $('scene').onkeydown=e=>{
    if(state.mode==='space' && ['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();$(e.key==='ArrowLeft'?'left':'right').click();
    }
  };
  $('save').onclick=()=>{
    const a=document.createElement('a');a.download='encounter-'+state.sensor+'-'+state.mode+'-'+state.t.toFixed(1)+'s.png';
    a.href=$('scene').toDataURL('image/png');a.click();
  };
  $('heat').onpointermove=e=>{
    const rect=e.target.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
    const {left,right,top,bottom,dx,dy}=heatBounds;
    state.cell=(x>=left&&x<right&&y>=top&&y<bottom)?[Math.floor((x-left)/dx),clamp(Math.floor((bottom-y)/dy),0,49)]:null;
    drawHeat();
  };
  $('heat').onpointerleave=()=>{state.cell=null;drawHeat();};
  $('heat').onkeydown=e=>{
    const moves={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
    if(!moves[e.key])return;
    e.preventDefault();const p=state.cell||[34,5],d=moves[e.key];
    state.cell=[clamp(p[0]+d[0],0,63),clamp(p[1]+d[1],0,49)];drawHeat();
  };
  $('methods').onclick=()=>$('notes').showModal();
  choose('RADAR');view('space');bars();
  new ResizeObserver(()=>{redrawScene();drawHeat();}).observe($('scene'));
  new ResizeObserver(drawHeat).observe($('heat'));
  $('load').hidden=true;
}
async function loadMission(){
  const embedded=$('mission-data');
  if(embedded)return JSON.parse(embedded.textContent);
  const response=await fetch('mission.json');
  if(!response.ok)throw Error(response.statusText);
  return response.json();
}
loadMission().then(d=>{
  data=d;setup();
}).catch(e=>{$('load').textContent='Unable to load the mission data. Reload the page to try again.';console.error(e);});
