"use strict";
const $=id=>document.getElementById(id), msg=t=>$('msg').textContent=t;
const ctx=new AudioContext(), gain=ctx.createGain();
gain.connect(ctx.destination);gain.gain.value=.75;
async function read(file){
  let f=file?.name.split('.').pop().toLowerCase(),source=file,audio;
  if(file){
   if(f==='ncm'){
    const result=await decodeNcm(new Uint8Array(await file.arrayBuffer()));
    f=result.format;source=new Blob([result.audio],{type:f==='mp3'?'audio/mpeg':'audio/flac'});
   }
   const bytes=await source.arrayBuffer(),v=new DataView(bytes);
   const sr=f==='flac'?v.getUint32(18)>>>12:f==='wav'?v.getUint32(24,true):ctx.sampleRate;
   audio=await new OfflineAudioContext(2,1,sr>=8000&&sr<=96000?sr:ctx.sampleRate).decodeAudioData(bytes);
  }else{
   audio=ctx.createBuffer(1,44100*16,44100);
   const d=audio.getChannelData(0);
   for(let k=0;k<32;k++){
    const hz=220*2**([0,7,12,16,14,7,3,10,5,12,17,21,19,14,10,7][k%16]/12);
    for(let i=0;i<66150&&i+k*22050<d.length;i++){
     const t=i/44100,p=2*Math.PI*hz*t;
     d[i+k*22050]+=.38*(Math.sin(p)+.22*Math.sin(2*p))*Math.min(1,100*t)*Math.exp(-3*t);
    }
   }
  }

 return {name:file?file.name.replace(/\.[^.]+$/,''):'暮色练习',audio,source:source||wav(audio),fmt:f||'wav',ncm:/\.ncm$/i.test(file?.name)};
}
function wav(buf){
 const rate=buf.sampleRate,parts=[[0,buf.length]];
 const channels=buf.numberOfChannels,size=parts.reduce((n,p)=>n+p[1],0)*channels*3;
 if(size>2000000000)throw Error('选区过长，请分段导出');
 const v=new DataView(new ArrayBuffer(44+size));
 function str(at,s){for(const c of s)v.setUint8(at++,c.charCodeAt(0))}
 str(0,'RIFF');v.setUint32(4,36+size,true);str(8,'WAVEfmt ');
 v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);
 v.setUint32(24,rate,true);v.setUint32(28,rate*channels*3,true);v.setUint16(32,channels*3,true);
 v.setUint16(34,24,true);str(36,'data');v.setUint32(40,size,true);
 const data=Array.from({length:channels},(_,i)=>buf.getChannelData(i));
 let off=44;
 for(const [s,n] of parts)for(let i=s;i<s+n;i++)for(const d of data){
  const val=Math.max(-8388608,Math.min(8388607,Math.round(d[i]*8388608)));
  v.setUint16(off,val,true);v.setInt8(off+2,val>>16);off+=3;
 }
 return new Blob([v],{type:'audio/wav'});
}
function convert(source,format,target,cut){
 return new Promise((resolve,reject)=>{
  const worker=new Worker('encode-worker.js');
  function fail(){worker.terminate();reject(Error('转码失败，可尝试导出 WAV。'))}
  worker.onerror=fail;
  worker.onmessage=({data})=>{
   if(data.failed)return fail();
   if(data.bytes){worker.terminate();resolve(new Blob([data.bytes],{type:target==='mp3'?'audio/mpeg':'audio/flac'}))}
   else msg('正在转码 '+data.pct+'%');
  };
  worker.postMessage({source,format,target,cut});
 });
}

const track=()=>({vol:1,mute:false,solo:false}),clamp=(x,l,r)=>Math.min(r,Math.max(l,x)),finish=c=>c.t+c.len;
let marks=[],bank=[],tracks=[track(),track(),track()],clips=[],selected=0,current=-1,next=1,pos=0,a=0,b=0,N=0,span=16,zoom=1,snap=true,loop=false,busy=false,past=[],future=[],dirty=false;
const active=()=>clips.find(c=>c.id===selected);
function stamp(t){
 const ms=Math.round(1000*t);
 return [Math.floor(ms/60000),Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':')+'.'+String(ms%1000).padStart(3,'0');
}
function el(tag,cls='',text=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;
}
function snapshot(){return structuredClone({tracks,clips,selected,pos,a,b,marks})}
function commit(old=snapshot()){past.push(old);if(past.length>80)past.shift();future=[];dirty=true}
function undo(from,to){
 if(!from.length)return;
 stop();to.push(snapshot());({clips,tracks,selected,pos,a,b,marks}=from.pop());dirty=true;render();
}
$('undo').onclick=()=>undo(past,future);$('redo').onclick=()=>undo(future,past);
function put(id,row,t){
 while(row>=tracks.length)tracks.push(track());
 selected=next++;clips.push({id:selected,src:id,row,t,len:bank[id].audio.duration,off:0,db:0,fi:0,fo:0});
 a=b=0;
}
function showBank(){
 const item=bank[current];
 $('count').textContent=bank.filter(Boolean).length;
 $('name').textContent=item?.name||'拖入音频，开始剪辑';
 $('meta').textContent=item?[(item.ncm?'NCM → ':'')+item.fmt.toUpperCase(),item.audio.sampleRate+' Hz',item.audio.numberOfChannels+' 声道',stamp(item.audio.duration)].join(' · '):'可同时导入多个 NCM、MP3、FLAC、WAV 文件';
 for(const id of ['preview','remove','raw'])$(id).disabled=!item;
 const list=$('items'),y=list.scrollTop;list.replaceChildren();
 bank.forEach((m,i)=>{
  if(!m)return;
  const btn=el('button',current===i?'on':'');
  btn.draggable=true;btn.title=m.name+' · 双击追加到第一轨';
  btn.append(el('em','',m.fmt.toUpperCase()),el('span','',m.name),el('em','',stamp(m.audio.duration)));
  btn.ondragstart=e=>e.dataTransfer.setData('application/x-liye',String(i));
  btn.onclick=e=>{
   if(current!==i)stop();current=i;
   if(e.detail===2){stop();commit();put(i,0,N);render()}
   else{
    for(const child of list.children)child.classList.toggle('on',child===btn);
    $('name').textContent=m.name;$('meta').textContent=(m.ncm?'NCM → ':'')+m.fmt.toUpperCase()+' · '+m.audio.sampleRate+' Hz · '+m.audio.numberOfChannels+' 声道 · '+stamp(m.audio.duration);
   }
  };
  list.append(btn);
 });list.scrollTop=y;
}
$('remove').onclick=()=>{
 if(clips.some(c=>c.src===current))return msg('该素材正在时间线上使用，请先删除引用它的片段。');
 stop();bank[current]=null;
 for(const stack of [past,future])for(const state of stack)state.clips=state.clips.filter(c=>c.src!==current);
 current=bank.findIndex(Boolean);dirty=true;render();
};
function lock(v){busy=v;document.querySelectorAll('header,main>section,fieldset').forEach(e=>e.inert=v)}
async function load(files,row=0,t=0,bin=false){
 if(busy||!files.length)return;
 stop();lock(true);const old=snapshot(),errors=[];let count=0;
 try{
  for(const f of files){
   msg('正在读取 '+(f?.name||'示例音频'));
   try{
    const m=await read(f);current=bank.push(m)-1;
    if(!bin)put(current,row+count,t);
    count++;
   }catch(e){errors.push((f?.name||'音频')+' 读取失败')}
  }
  if(count){if(!bin)commit(old);dirty=true;render();$('items').scrollTop=$('items').scrollHeight}
  msg(errors.length?errors.join('，'):'已导入 '+count+' 项。素材可反复拖到任意轨道，双击追加到末尾。');
 }finally{lock(false)}
}
$('demo').onclick=()=>load([null],0,N);
$('open').onclick=()=>$('file').click();
$('file').onchange=e=>{load([...e.target.files],0,N);e.target.value=''};
window.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')};
window.ondragleave=()=>document.body.classList.remove('drag');
window.ondrop=e=>{
 e.preventDefault();document.body.classList.remove('drag');if(busy)return;
 const line=e.target.closest('.line'),row=Number(line?.dataset.row||0),t=line?magnet(locate(e)):N;
 const src=e.dataTransfer.getData('application/x-liye');
 if(src&&bank[+src]&&line){stop();commit();put(+src,row,t);render()}
 else if(e.dataTransfer.files.length)load([...e.dataTransfer.files],row,t,!!e.target.closest('.bin'));
};
function wave(box,c){
 const cv=box.querySelector('canvas'),g=cv.getContext('2d'),w=cv.width=Math.min(8192,Math.max(1,box.clientWidth)),h=cv.height=50;
 const m=bank[c.src],buf=m.audio;
 if(!m.peaks){
  const peaks=m.peaks=new Float32Array(Math.ceil(buf.length/128));
  for(let j=0;j<buf.numberOfChannels;j++){
   const data=buf.getChannelData(j);
   for(let k=0;k<data.length;k++)peaks[k>>7]=Math.max(peaks[k>>7],Math.abs(data[k]));
  }
 }
 g.fillStyle=getComputedStyle(box).color;
 const step=buf.sampleRate/128;
 for(let x=0;x<w;x++){
  let peak=0;
  for(let k=Math.floor((c.off+x*c.len/w)*step);k<Math.ceil((c.off+(x+1)*c.len/w)*step);k++)peak=Math.max(peak,m.peaks[k]||0);
  const y=Math.max(1,Math.min(1,peak)*23);g.fillRect(x,25-y,1,2*y);
 }
 g.strokeStyle='#ffd995';g.lineWidth=1.6;g.beginPath();g.moveTo(0,48);g.lineTo(w*c.fi/c.len,2);g.lineTo(w*(1-c.fo/c.len),2);g.lineTo(w,48);g.stroke();
}
function showTracks(){
 $('mix').replaceChildren();$('rows').replaceChildren();
 tracks.forEach((tr,i)=>{
  const head=el('div','track'),row=el('div','row'),label=el('span','','A'+(i+1));
  row.append(label);
  for(const [k,key] of [['mute','M'],['solo','S']]){
   const btn=el('button',tr[k]?'on':'',key);btn.title=key==='M'?'静音':'独奏';
   btn.onclick=()=>{commit();tr[k]=!tr[k];btn.classList.toggle('on',tr[k]);syncLevels()};
   row.append(btn);
  }
  const slider=el('input');slider.type='range';slider.min=0;slider.max=1.5;slider.step=.01;slider.value=tr.vol;
  slider.setAttribute('aria-label','音轨 '+(i+1)+' 音量');
  let before;
  slider.oninput=()=>{before??=snapshot();tr.vol=+slider.value;slider.title=Math.round(tr.vol*100)+'%';syncLevels()};
  slider.onchange=()=>{if(before)commit(before);before=null;controls()};
  head.append(row,slider);$('mix').append(head);
  const line=el('div','line');line.dataset.row=i;$('rows').append(line);
 });
 const r=$('ruler'),g=r.getContext('2d'),width=r.width=Math.min(16384,r.clientWidth);r.height=32;
 g.fillStyle='#c6d7e4';g.font='12px Consolas';
 for(let i=0;i<width-68;i+=Math.max(35,100*width/r.clientWidth)){g.fillText(stamp(span*i/width),i+5,19);g.fillRect(i,24,1,8)}
 // Give overlapping clips separate hit targets, including completely covered clips.
 const lanes=new Map(),layers=tracks.map(()=>[]);
 for(const c of [...clips].sort((x,y)=>x.t-y.t)){
  const ends=layers[c.row];
  let index=ends.findIndex(t=>t<=c.t+.000001);
  if(index<0)index=ends.length;
  ends[index]=finish(c);lanes.set(c,index);
 }
 for(const c of clips){
  const box=el('div','clip'+(c.id===selected?' chosen':''));
  const depth=layers[c.row].length;
  if(depth>1){
   const h=76/depth;
   box.style.top=(1+lanes.get(c)*h)+'px';box.style.height=(h-1)+'px';
   box.classList.add('stacked');
  }
  box.title=bank[c.src].name+' · '+stamp(c.t)+' – '+stamp(finish(c));
  box.dataset.id=c.id;box.style.left=c.t/span*100+'%';box.style.width=c.len/span*100+'%';
  box.append(el('span','',bank[c.src].name),el('canvas'),el('u','left'),el('u','right'));
  $('rows').children[c.row].append(box);wave(box,c);
 }
}
function time(){
 if(document.activeElement!==$('time'))$('time').value=stamp(pos);$('seek').value=pos;$('needle').style.left=pos/span*100+'%';
}
function controls(){
 const c=active(),range=b>a;

 $('undo').disabled=!past.length;$('redo').disabled=!future.length;
 $('split').disabled=$('play').disabled=$('save').disabled=!N;
 $('cut').disabled=$('ripple').disabled=!range&&!c;$('keep').disabled=!range;$('cross').disabled=!c;
 $('clipName').textContent=c?bank[c.src].name+' · '+stamp(c.len):'选择片段调整参数';
 for(const k of ['db','fi','fo']){$(k).disabled=!c;$(k).value=c?+c[k].toFixed(3):''}
 $('selection').textContent=range?'选区 '+stamp(b-a):clips.length+' 个片段 · '+tracks.length+' 轨';
 updateRangeControls();
 Object.assign($('region').style,{display:range?'block':'none',left:a/span*100+'%',width:(b-a)/span*100+'%'});
 time();
}
function render(){
 N=clips.reduce((n,c)=>Math.max(n,finish(c)),0);span=N?N*1.06:16;
 marks=marks.filter(m=>m.l<N).map(m=>({...m,r:Math.min(m.r,N)}));
 pos=clamp(pos,0,N);a=Math.min(a,N);b=Math.min(b,N);
 $('seek').max=N||1;$('total').value=stamp(N);$('lane').style.width=zoom*100+'%';$('fit').textContent=zoom+'×';
 showBank();showTracks();renderMarks();controls();
}

$('add').onclick=()=>{stop();commit();tracks.push(track());render();$('editor').scrollTop=$('editor').scrollHeight};
window.onresize=showTracks;


let playing=false,clock,end,frame,live=[],preview=null;
function level(tr){return tr.mute||(!tr.solo&&tracks.some(t=>t.solo))?0:tr.vol}
function syncLevels(){for(const n of live)n.bus.gain.value=level(tracks[n.row]);controls()}
function schedule(context,dest,left,right,delay=0){
 const start=context.currentTime+delay,events=[];
 for(const c of clips){
  const l=Math.max(c.t,left),r=Math.min(finish(c),right);
  if(r-l<1e-7)continue;
  const source=context.createBufferSource(),bus=context.createGain(),amp=context.createGain();
  source.buffer=bank[c.src].audio;source.connect(amp).connect(bus).connect(dest);
  bus.gain.value=level(tracks[c.row]);
  const volume=10**(c.db/20);
  function value(x){
   const f=Math.min(1,c.fi?(x-c.t)/c.fi:1,c.fo?(finish(c)-x)/c.fo:1);
   return volume*Math.sin(Math.max(0,f)*Math.PI/2);
  }
  const when=start+l-left;
  amp.gain.setValueAtTime(value(l),when);
  for(const [x,y] of [[c.t,c.t+c.fi],[finish(c)-c.fo,finish(c)]]){
   const u=Math.max(x,l),v=Math.min(y,r);
   if(v<=u)continue;
   amp.gain.setValueAtTime(value(u),when+u-l);
   for(let i=1;i<=48;i++){const z=u+(v-u)*i/48;amp.gain.linearRampToValueAtTime(value(z),when+z-l)}
  }
  source.start(when,c.off+l-c.t,r-l);events.push({source,bus,row:c.row});
 }
 return events;
}
function stop(){
 if(preview){preview.onended=null;preview.stop();preview=null;$('preview').textContent='试听'}
 if(!playing)return;
 playing=false;cancelAnimationFrame(frame);pos=clamp(ctx.currentTime-clock,0,end);
 for(const n of live){n.source.stop();n.bus.disconnect()}live=[];$('play').textContent='▶';time();
}
$('preview').onclick=()=>{
 const was=preview;stop();if(was||!bank[current])return;
 ctx.resume();preview=ctx.createBufferSource();preview.buffer=bank[current].audio;preview.connect(gain);
 preview.onended=()=>{preview=null;$('preview').textContent='试听'};preview.start();$('preview').textContent='停止';
};
function follow(){
 const s=$('scroll'),x=pos/span*$('lane').clientWidth;
 if(x<s.scrollLeft||x>s.scrollLeft+s.clientWidth)s.scrollLeft=x-20;
}
function play(){
 if(!N)return;stop();ctx.resume();end=b>a?b:N;
 if(pos>=end||pos<a)pos=a;
 clock=ctx.currentTime-pos;live=schedule(ctx,gain,pos,end);playing=true;$('play').textContent='Ⅱ';
 function tick(){
  pos=clamp(ctx.currentTime-clock,0,end);time();follow();
  if(pos>=end){stop();if(loop){pos=a;play()}return}
  frame=requestAnimationFrame(tick);
 }
 tick();
}
function seek(t){
 const resume=playing;stop();pos=clamp(t,0,N);
 if(pos<a||pos>b)a=b=0;
 controls();follow();if(resume&&pos<N)play();
}
$('play').onclick=()=>playing?stop():play();
$('volume').oninput=e=>gain.gain.value=+e.target.value;
$('loop').onclick=()=>$('loop').classList.toggle('on',loop=!loop);
$('seek').oninput=e=>seek(+e.target.value);
$('start').onclick=()=>{stop();seek(a)};
$('clear').onclick=()=>{stop();a=b=selected=0;render()};
$('snap').onclick=()=>$('snap').classList.toggle('on',snap=!snap);
function scale(z){
 const x=pos/span,scroller=$('scroll'),anchor=clamp(x*$('lane').clientWidth-scroller.scrollLeft,0,scroller.clientWidth);
 zoom=clamp(z,1,16);$('lane').style.width=zoom*100+'%';$('fit').textContent=zoom+'×';
 showTracks();scroller.scrollLeft=x*$('lane').clientWidth-anchor;
}
$('minus').onclick=()=>scale(zoom/2);$('plus').onclick=()=>scale(zoom*2);$('fit').onclick=()=>scale(1);
function locate(e){const rect=$('lane').getBoundingClientRect();return clamp((e.clientX-rect.left)*span/rect.width,0,span)}
function magnet(t,skip,delta=0){
 if(!snap)return t;
 let best=8*span/$('lane').clientWidth,out=t;
 for(const edge of [0,pos,...clips.filter(c=>c.id!==skip).flatMap(c=>[c.t,finish(c)])]){
  for(const x of [edge,edge-delta])if(Math.abs(x-t)<best){best=Math.abs(x-t);out=x}
 }
 return Math.max(0,out);
}
function normalize(c){
 c.fi=clamp(c.fi,0,c.len);c.fo=clamp(c.fo,0,c.len-c.fi);
 return c;
}
$('lane').onpointerdown=e=>{
 if(e.button||busy||!N)return;
 if(e.target.dataset.point){
  stop();
  const left=e.target.dataset.point==='i',lane=$('lane');
  lane.setPointerCapture(e.pointerId);
  lane.onpointermove=ev=>{
   const t=clamp(locate(ev),0,N);
   if(left)pos=a=Math.min(t,Math.max(0,b-.001));
   else pos=b=Math.max(t,Math.min(N,a+.001));
   controls();
  };
  lane.onpointerup=lane.onpointercancel=()=>{lane.onpointermove=lane.onpointerup=lane.onpointercancel=null};
  return;
 }
 stop();const lane=$('lane'),box=e.target.closest('.clip'),x=locate(e),old=snapshot(),edge=e.target.tagName==='U'?e.target.className:'';
 const c=box?clips.find(c=>c.id===+box.dataset.id):null,initial={...c};
 if(razor&&c){
  selected=c.id;pos=x;a=b=0;$('split').click();return;
 }
 const before=N;
 lane.setPointerCapture(e.pointerId);a=b=0;selected=c?.id||0;
 if(c){current=c.src;showBank()}
 pos=Math.min(N,x);controls();
 for(const node of lane.querySelectorAll('.clip'))node.classList.toggle('chosen',node===box);
 let moved=false;
 lane.onpointermove=ev=>{
  if(!moved&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<3)return;
  moved=true;const now=locate(ev);
  if(!c){a=Math.min(before,x,now);b=Math.min(before,Math.max(now,x));pos=a;controls();return}
  const d=now-x,min=Math.min(.005,initial.len);
  if(edge==='left'){
   const diff=clamp(d,-Math.min(initial.t,initial.off),initial.len-min);
   c.off=initial.off+diff;c.t=initial.t+diff;c.len=initial.len-diff;
  }else if(edge==='right')c.len=clamp(initial.len+d,min,bank[c.src].audio.duration-c.off);
  else{
   c.t=Math.max(0,ev.altKey?initial.t+d:magnet(initial.t+d,c.id,c.len));
   c.row=clamp(Math.floor((ev.clientY-$('rows').getBoundingClientRect().top)/79),0,tracks.length-1);
   if(box.parentNode!==$('rows').children[c.row])$('rows').children[c.row].append(box);
  }
  box.style.left=c.t/span*100+'%';box.style.width=c.len/span*100+'%';pos=edge==='right'?finish(c):c.t;time();
 };
 lane.onpointerup=lane.onpointercancel=()=>{
  lane.onpointerup=lane.onpointercancel=lane.onpointermove=null;
  if(c&&moved){commit(old);normalize(c);render()}
  else controls();
 };
};
for(const k of ['db','fi','fo'])$(k).onchange=()=>{
 const c=active();if(!c)return;stop();commit();
 c[k]=k==='db'?clamp(+$(k).value,-60,12):clamp(+$(k).value,0,c.len-c[k==='fi'?'fo':'fi']);render();
};
function part(c,l,r){
 return normalize({...c,id:next++,t:l,off:c.off+l-c.t,len:r-l,fi:Math.max(0,c.fi-l+c.t),fo:Math.max(0,c.fo-finish(c)+r)});
}
$('split').onclick=()=>{
 stop();const pieces=clips.filter(c=>(!selected||selected===c.id)&&c.t<pos&&finish(c)>pos);
 if(!pieces.length)return msg('请将播放头放在要分割的片段中间。');
 commit();clips=clips.flatMap(c=>pieces.includes(c)?[part(c,c.t,pos),part(c,pos,finish(c))]:[c]);selected=a=b=0;render();
};
function trim(mode){
 stop();const c=active();
 if(b<=a&&!c)return;
 commit();
 if(b<=a){
  clips=clips.filter(x=>x!==c);
  if(mode==='ripple')for(const x of clips)if(x.row===c.row&&x.t>=finish(c))x.t-=c.len;
  pos=c.t;
 }else{
  clips=clips.flatMap(x=>{
   if(mode==='keep'){
    const l=Math.max(a,x.t),r=Math.min(b,finish(x));if(r<=l)return [];
    return [{...part(x,l,r),t:l-a}];
   }
   const out=[];
   if(x.t<a)out.push(part(x,x.t,Math.min(a,finish(x))));
   if(finish(x)>b){const tail=part(x,Math.max(b,x.t),finish(x));if(mode==='ripple')tail.t-=b-a;out.push(tail)}
   return out;
  });adjustMarks(mode,a,b);pos=mode==='keep'?0:a;
 }
 selected=a=b=0;render();
}
$('cut').onclick=()=>trim('cut');$('ripple').onclick=()=>trim('ripple');$('keep').onclick=()=>trim('keep');
$('cross').onclick=()=>{
 stop();const c=active(),sorted=clips.filter(x=>x.row===c.row).sort((x,y)=>x.t-y.t),i=sorted.indexOf(c);
 const left=sorted[i+1]?c:sorted[i-1],right=sorted[i+1]||c;
 if(!left||finish(right)<finish(left))return msg('请在同一轨道放置两个相邻的片段，后一个片段需延伸到前一个片段之后。');
 commit();const len=Math.min(left.len,right.len,Math.max(0,finish(left)-right.t)||1);
 right.t=finish(left)-len;left.fo=right.fi=len;left.fi=Math.min(left.fi,left.len-len);right.fo=Math.min(right.fo,right.len-len);
 pos=Math.max(0,right.t-1);a=b=0;render();msg('已应用等功率交叉渐变，重叠 '+len.toFixed(2)+' 秒。');
};
let razor=false;
$('razor').onclick=()=>{
 razor=!razor;$('razor').classList.toggle('on',razor);$('lane').classList.toggle('razor',razor);
 msg(razor?'在片段上单击切开，按 V 返回移动工具。':'拖动片段移动，拖动左右边缘修剪。');
};
window.onkeydown=e=>{
 if(busy||e.target.matches('select,input:not([type=range]),textarea'))return;
 if(['ArrowLeft','ArrowRight'].includes(e.key)){
  e.preventDefault();const dir=e.key==='ArrowLeft'?-1:1;
  if(e.shiftKey)jumpCut(dir);else seek(pos+dir);return;
 }
 const k=e.key.toLowerCase();
 if(!e.ctrlKey&&!e.altKey){
  if(k==='c'||k==='v'){if(razor!==(k==='c'))$('razor').click();return}
  if(k==='i'||k==='o'){setPoint(k,pos);return}
  if(k==='m'){if(!e.repeat)$('remember').click();return}
 }
 const id=e.ctrlKey?({z:e.shiftKey?'redo':'undo',y:'redo',s:'store'})[k]:({' ':'play',delete:e.shiftKey?'ripple':'cut',s:'split',escape:'clear'})[k];
 if(id){e.preventDefault();if(!e.repeat)$(id).click()}
};


async function saveAs(name,produce){
 if(busy)return;stop();lock(true);
 try{
  const handle=window.showSaveFilePicker?await window.showSaveFilePicker({suggestedName:name}):null;
  msg('正在生成文件…');const blob=await produce();
  if(handle){
   const out=await handle.createWritable();try{await out.write(blob);await out.close()}catch(e){await out.abort().catch(()=>{});throw e}
   msg('已保存 '+handle.name);
  }else{
   const link=el('a');link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);msg('已交给浏览器下载 '+name);
  }
  return true;
 }catch(e){msg(e.name==='AbortError'?'已取消保存':'保存失败 · '+e.message);return false}
 finally{lock(false)}
}
$('raw').onclick=()=>{
 const m=bank[current];saveAs(m.name+' - 原音频.'+m.fmt,()=>m.source);
};
$('store').onclick=async()=>{
 if(!bank.some(Boolean))return msg('请先导入素材。');
 if(await saveAs('利叶剪音工程.liye',()=>{
  const meta={version:2,tracks,clips,marks,rate:$('rate').value,files:bank.map(m=>m&&[m.name,m.fmt,m.source.size])};
  const bytes=new TextEncoder().encode(JSON.stringify(meta));
  return new Blob(['LIYE02',new Uint32Array([bytes.length]),bytes,...bank.filter(Boolean).map(m=>m.source)]);
 }))dirty=false;
};
$('project').onclick=()=>$('session').click();
$('session').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';
 if(!file||busy||(dirty&&!confirm('当前修改尚未保存，仍然打开其他工程吗？')))return;
 stop();lock(true);
 try{
  const check=x=>{if(!x)throw Error()};
  check(await file.slice(0,6).text()==='LIYE02');
  const size=new DataView(await file.slice(6,10).arrayBuffer()).getUint32(0,true);
  check(size<=16e6);
  let at=10+size;
  const data=JSON.parse(await file.slice(10,at).text()),items=[];
  check(data.version===2&&data.tracks.length&&data.tracks.every(t=>Number.isFinite(t.vol)&&t.vol>=0&&t.vol<=1.5));
  for(const info of data.files){
   if(!info){items.push(null);continue}
   const [name,fmt,len]=info;
   check(typeof name==='string'&&/^[a-z0-9]{1,12}$/.test(fmt)&&Number.isSafeInteger(len)&&len>0&&at+len<=file.size);
   items.push(await read(new File([file.slice(at,at+len)],name+'.'+fmt)));at+=len;
  }
  check(at===file.size);
  const ids=new Set();
  for(const c of data.clips){
   check(Number.isSafeInteger(c.id)&&c.id>0&&!ids.has(c.id)&&Number.isInteger(c.row)&&data.tracks[c.row]&&Number.isInteger(c.src)&&items[c.src]);
   check([c.t,c.len,c.off,c.fi,c.fo,c.db].every(Number.isFinite)&&c.t>=0&&c.len>0&&c.off>=0&&c.len+c.off<=items[c.src].audio.duration+.001&&c.fi>=0&&c.fo>=0&&c.fi+c.fo<=c.len+.001&&Math.abs(c.db)<=60);
   ids.add(c.id);
  }
  const saved=data.marks??[];
  check(Array.isArray(saved)&&saved.length<=500&&saved.every(m=>typeof m.name==='string'&&m.name.length<=80&&Number.isFinite(m.l)&&Number.isFinite(m.r)&&m.l>=0&&m.r>m.l));
  marks=saved;$('scope').value='full';panel(!!marks.length);
  bank=items;clips=data.clips;tracks=data.tracks;current=bank.findIndex(Boolean);
  next=clips.reduce((n,c)=>Math.max(n,c.id+1),1);
  $('rate').value=data.rate;if(data.rate==='96000'&&$('format').value==='mp3')$('format').value='wav';$('format').onchange();selected=a=b=pos=0;zoom=1;past=[];future=[];dirty=false;render();msg('工程已打开。');
 }catch{msg('工程损坏或版本不兼容。')}finally{lock(false)}
};
$('format').onchange=()=>{
 const mp3=$('format').value==='mp3';
 $('rate').hidden=$('format').value==='copy';
 $('rate').options[2].disabled=mp3;
 if(mp3&&$('rate').value==='96000')$('rate').value='48000';
};
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}};
setInterval(()=>fetch('/alive').catch(()=>{}),20000);
