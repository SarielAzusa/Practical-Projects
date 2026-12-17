"use strict";

// Named time ranges reference the timeline, never a copy of its audio.
function panel(open){
 $('ranges').hidden=!open;
 $('toggle').classList.toggle('on',open);
 $('toggle').setAttribute('aria-expanded',String(open));
}
$('toggle').onclick=()=>{panel($('ranges').hidden);showTracks();follow()};
function parseTime(text){
 const parts=text.trim().split(/[:：]/);
 if(parts.length>3||parts.some((p,i)=>!(i===parts.length-1?/^\d+(\.\d{1,3})?$/:/^\d+$/).test(p)||(i>0&&+p>=60)))return NaN;
 return parts.reduce((t,n)=>t*60+Number(n),0);
}
function setPoint(side,t){
 const resume=playing&&side==='i';stop();
 if(!Number.isFinite(t)||t<0||t>N+.00051)return msg('时间超出范围。请输入秒数或分:秒.毫秒。');
 t=Math.min(N,t);
 if(side==='i'){a=t;if(b<=a)b=N}
 else{b=t;if(a>=b)a=0}
 pos=t;controls();follow();if(resume&&pos<N)play();
}
for(const [id,side] of [['inTime','i'],['outTime','o'],['time','']]){
 const field=$(id);
 field.onfocus=()=>{stop();field.select()};
 field.onkeydown=e=>{
  if(e.key==='Escape'){field.value=stamp(side==='i'?a:side==='o'?b:pos);field.blur()}
  if(e.key==='Enter')field.blur();
 };
 field.onchange=()=>{
  const value=parseTime(field.value);
  if(side)setPoint(side,value);
  else if(Number.isFinite(value)&&value<=N+.00051)seek(value);
  else msg('请输入时间线内的秒数或分:秒.毫秒。');
 };
 field.onblur=()=>{field.value=stamp(side==='i'?a:side==='o'?b:pos)};
}
$('markIn').onclick=()=>setPoint('i',pos);
$('markOut').onclick=()=>setPoint('o',pos);
function jumpCut(dir){
 const points=[0,N,...clips.flatMap(c=>[c.t,finish(c)]),...marks.flatMap(m=>[m.l,m.r])].sort((x,y)=>dir*(x-y));
 seek(points.find(t=>(t-pos)*dir>.0005)??(dir>0?N:0));
}
$('prev').onclick=()=>jumpCut(-1);
$('nextCut').onclick=()=>jumpCut(1);
$('scroll').addEventListener('wheel',e=>{
 if(!N||(!e.ctrlKey&&!e.altKey))return;
 e.preventDefault();
 const area=$('scroll'),offset=e.clientX-area.getBoundingClientRect().left;
 const fraction=(area.scrollLeft+offset)/$('lane').clientWidth;
 zoom=clamp(zoom*(e.deltaY<0?2:.5),1,16);
 $('lane').style.width=zoom*100+'%';$('fit').textContent=zoom+'×';
 area.scrollLeft=fraction*$('lane').clientWidth-offset;showTracks();
},{passive:false});

function chosenRanges(){
 switch($('scope').value){
  case 'join':case 'batch':return marks;
  case 'range':return b>a?[{l:a,r:b}]:[];
  default:return N?[{l:0,r:N}]:[];
 }
}
function updateRangeControls(){
 for(const [id,t] of [['inTime',a],['outTime',b]]){
  if(document.activeElement!==$(id))$(id).value=b>a?stamp(t):'';
 }
 $('length').textContent=b>a?'时长 '+stamp(b-a):'拖动标尺框选';
 $('remember').disabled=b<=a;
 for(const id of ['divide','prev','nextCut','markIn','markOut'])$(id).disabled=!N;
 const scope=$('scope'),parts=chosenRanges(),total=parts.reduce((sum,m)=>sum+m.r-m.l,0);
 $('details').textContent=(scope.value==='join'||scope.value==='batch'?parts.length+' 段 · ':'')+stamp(total)+($('format').value==='copy'?' · 按帧截取':' · 立体声');
 $('save').textContent=scope.value==='batch'?'导出 ZIP ↓':'导出文件 ↓';
 for(const [i,row] of [...$('marks').children].entries()){
  const m=marks[i];row.classList.toggle('active',m.l===a&&m.r===b);
 }
}
$('scope').onchange=()=>{
 if(['join','batch'].includes($('scope').value)&&$('ranges').hidden)$('toggle').click();
 updateRangeControls();
};
function editMarks(change){
 stop();commit();change();panel(true);render();
}
function selectMark(m,listen=false){
 stop();a=pos=m.l;b=m.r;selected=0;
 controls();follow();showTracks();if(listen)play();
}
function renderMarks(){
 const list=$('marks'),flags=$('flags'),scroll=list.scrollTop;
 list.replaceChildren();flags.replaceChildren();
 $('toggle').textContent='选段列表 · '+marks.length;
 $('inverse').disabled=!marks.length;$('sort').disabled=marks.length<2;
 marks.forEach((m,i)=>{
  const flag=el('div');flag.style.left=100*m.l/span+'%';flag.style.width=100*(m.r-m.l)/span+'%';flags.append(flag);
  const row=el('div','mark'),top=el('div','row'),bottom=el('div','row');
  const label=el('input');label.value=m.name;label.maxLength=80;label.setAttribute('aria-label','选段名称 '+(i+1));
  label.onkeydown=e=>{if(e.key==='Enter')label.blur()};
  label.onchange=()=>{commit();m.name=label.value.trim()||'选段 '+(i+1);label.value=m.name;controls()};
  function btn(text,title,action,disabled=false){
   const button=el('button','',text);button.title=title;button.setAttribute('aria-label',title);button.onclick=action;button.disabled=disabled;return button;
  }
  function swap(j){editMarks(()=>{[marks[i],marks[j]]=[marks[j],marks[i]]})}
  top.append(el('small','',String(i+1).padStart(2,'0')),label,
   btn('↑','上移',()=>swap(i-1),i===0),btn('↓','下移',()=>swap(i+1),i===marks.length-1),
   btn('×','移除选段',()=>editMarks(()=>marks.splice(i,1))));
  bottom.append(btn(stamp(m.l)+' – '+stamp(m.r),'定位选段',()=>selectMark(m)),
   btn('替换','用当前选区替换时间',()=>{if(b<=a)return msg('请先在标尺上框选范围。');editMarks(()=>{m.l=a;m.r=b})}),
   btn('▶','试听选段',()=>selectMark(m,true)));
  row.append(top,bottom);list.append(row);
 });
 list.scrollTop=scroll;
}
$('remember').onclick=()=>{
 if(b<=a)return;
 if(marks.length>=500)return msg('当前工程最多记录 500 个选段。');
 editMarks(()=>marks.push({l:a,r:b,name:'选段 '+String(marks.length+1).padStart(2,'0')}));
 $('marks').scrollTop=$('marks').scrollHeight;
 msg('选段已保存到列表。可修改名称和排序，导出时选择按列表合并或分段导出。');
};
$('sort').onclick=()=>editMarks(()=>marks.sort((x,y)=>x.l-y.l));
$('divide').onclick=()=>{
 const n=Number(prompt('将整条时间线等分为几段？会替换当前列表，可撤销。输入 2 到 100。','4'));
 if(!n)return;
 if(!Number.isInteger(n)||n<2||n>100||N/n<.001)return msg('请设置有效段数，每段至少 1 毫秒。');
 editMarks(()=>{marks=Array.from({length:n},(_,i)=>({name:'选段 '+(i+1),l:N*i/n,r:N*(i+1)/n}))});
};
$('inverse').onclick=()=>{
 const gaps=[];let last=0;
 for(const m of [...marks].sort((x,y)=>x.l-y.l).concat({l:N,r:N})){
  if(m.l-last>.000001)gaps.push({l:last,r:m.l,name:'保留 '+(gaps.length+1)});
  last=Math.max(last,m.r);
 }
 if(!gaps.length||gaps.length>500)return msg('反选后没有可用区间或段数超过上限。');
 editMarks(()=>{marks=gaps;a=b=0});
 msg('列表已改为原选段以外的部分，原音轨未变动。');
};
function adjustMarks(mode,l,r){
 if(mode==='cut')return;
 const shift=t=>mode==='keep'?clamp(t-l,0,r-l):t-clamp(t-l,0,r-l);
 marks=marks.map(m=>({...m,l:shift(m.l),r:shift(m.r)})).filter(m=>m.r>m.l);
}


async function mixRanges(parts,rate){
 const seconds=parts.reduce((n,m)=>n+m.r-m.l,0),frames=Math.round(seconds*rate);
 if(frames<1||frames>120000000)throw Error('范围太长或太短，请调整选段或分段导出。');
 const offline=new OfflineAudioContext(2,frames,rate);
 let delay=0;
 for(const {l,r} of parts){schedule(offline,offline.destination,l,r,delay);delay+=r-l}
 const result=await offline.startRendering();
 let peak=1;
 for(let i=0;i<2;i++){
  const d=result.getChannelData(i);
  for(let j=0;j<d.length;j++)peak=Math.max(peak,Math.abs(d[j]));
 }
 if(peak>1)for(let i=0;i<2;i++){
  const d=result.getChannelData(i);
  for(let j=0;j<d.length;j++)d[j]/=peak;
 }
 return result;
}
function mix(l,r,rate){return mixRanges([{l,r}],rate)}
function audible(m){return clips.filter(c=>level(tracks[c.row])>0&&c.t<m.r&&finish(c)>m.l)}
function directSource(m){
 const hits=audible(m),c=hits[0];
 if(hits.length!==1||bank[c.src].fmt!=='mp3'||c.db||c.fi||c.fo||level(tracks[c.row])!==1||
    m.l<c.t-.00001||m.r>finish(c)+.00001||m.r-m.l<.1)return null;
 return {source:bank[c.src].source,cut:{start:Math.max(0,c.off+m.l-c.t),duration:m.r-m.l}};
}
async function encode(parts,fmt,rate){
 if(fmt==='copy'){
  const {source,cut}=directSource(parts[0]);
  return convert(source,'mp3','mp3',cut);
 }
 const blob=wav(await mixRanges(parts,rate));
 return fmt==='wav'?blob:convert(blob,'wav',fmt);
}

// Store the already encoded files in a ZIP without an extra compression pass.
const table=Uint32Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;
 return n>>>0;
});
async function zipAudio(parts,fmt,rate){
 const files=[],directory=[];let offset=0,central=0;
 for(const [i,m] of parts.entries()){
  msg('正在导出选段 '+(i+1)+' / '+parts.length);
  const blob=await encode([m],fmt,rate);
  const safe=m.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,60);
  const name=new TextEncoder().encode(String(i+1).padStart(3,'0')+' - '+safe+'.'+(fmt==='copy'?'mp3':fmt));
  if(offset+blob.size>4000000000)throw Error('压缩包过大，请分批导出。');
  let crc=-1;
  for(let at=0;at<blob.size;at+=1048576){
   const data=new Uint8Array(await blob.slice(at,at+1048576).arrayBuffer());
   for(let k=0;k<data.length;k++)crc=table[(crc^data[k])&255]^(crc>>>8);
  }
  const header=new DataView(new ArrayBuffer(30)),entry=new DataView(new ArrayBuffer(46));
  header.setUint32(0,0x04034b50,true);header.setUint16(4,20,true);
  header.setUint16(6,0x800,true);header.setUint16(12,33,true);
  header.setUint32(14,~crc,true);header.setUint32(18,blob.size,true);header.setUint32(22,blob.size,true);
  header.setUint16(26,name.length,true);
  entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true);
  new Uint8Array(entry.buffer).set(new Uint8Array(header.buffer,4),6);entry.setUint32(42,offset,true);
  files.push(header,name,blob);directory.push(entry,name);
  offset+=30+name.length+blob.size;central+=46+name.length;
 }
 const end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);
 end.setUint16(8,parts.length,true);end.setUint16(10,parts.length,true);
 end.setUint32(12,central,true);end.setUint32(16,offset,true);
 return new Blob([...files,...directory,end],{type:'application/zip'});
}
$('save').onclick=()=>{
 const fmt=$('format').value,rate=+$('rate').value,parts=chosenRanges(),batch=$('scope').value==='batch';
 if(!parts.length)return msg($('scope').value==='range'?'先拖动标尺选择范围。':'先按 M 记下选段。');
 if(!parts.some(m=>audible(m).length))return msg('所选范围没有可听片段，请检查选段和轨道静音状态。');
 if(fmt==='copy'){
  if(!batch&&parts.length>1)return msg('免重编码支持单个选区或分段 ZIP。合并时请选择 MP3 · 320 kbps。');
  if(parts.some(m=>!directSource(m)))return msg('免重编码要求每段只含一个未调音的 MP3 片段，时长至少 0.1 秒。混音请选其他格式。');
 }
 const ext=fmt==='copy'?'mp3':fmt;
 saveAs(batch?'利叶剪音 - 选段.zip':'利叶剪音 - '+(fmt==='copy'?'截取':'混音')+'.'+ext,
  ()=>batch?zipAudio(parts,fmt,rate):encode(parts,fmt,rate));
};
$('format').addEventListener('change',()=>{
 updateRangeControls();
 msg($('format').value==='copy'?'免重编码直接保留 MP3 音频帧，切点可能有几十毫秒偏差。需要精确边界时请使用混音导出。':'导出将应用轨道音量、静音及片段效果。');
});
$('format').onchange();
render();
