// @ts-nocheck
/* Motor del Mapa de Procesos: es el JavaScript del HTML original de
   ITELSA (ITELSA_Mapa_de_Procesos.html) casi sin tocar, envuelto para
   montarse dentro de una página de PayFlow. Cambios respecto al original:
   - Los datos se leen/guardan en Mongo vía opts.save (ver /api/procesos),
     con control de versión: si otra persona guardó mientras editabas, no
     se pisa su trabajo.
   - Listeners globales registrados con docOn/winOn para poder sacarlos al
     salir de la página (destroy).
   - CSS con scope #procesos-app / #printArea, colores y fuente de PayFlow.
   - html2canvas y jsPDF servidos desde /public/vendor, no desde un CDN.
   - alert() → toast de PayFlow (opts.notify). confirm() queda nativo.
   - Reglas de impresión (@page, ocultar el resto de PayFlow) solo se
     agregan mientras se imprime, para no afectar otras pantallas. */
import { MAPA_CSS, MAPA_MARKUP } from "./mapa-assets";

const PRINT_CSS = "@page{size:A4 portrait;margin:0}@page land{size:A4 landscape;margin:0}@media print{html,body{height:auto!important;overflow:visible!important;background:#fff!important;display:block!important}body>*:not(#printArea){display:none!important}#printArea,#printArea.render{display:block!important;position:static!important;background:#fff!important}#printArea .pg{break-after:page;margin:0!important;box-shadow:none!important}#printArea .pg:last-child{break-after:auto}}";

export function initMapaProcesos(ROOT, opts) {
const listeners=[];
const _on=(t,ev,fn,o)=>{t.addEventListener(ev,fn,o);listeners.push([t,ev,fn,o])};
const docOn=(ev,fn,o)=>_on(document,ev,fn,o);
const winOn=(ev,fn,o)=>_on(window,ev,fn,o);
const alert=m=>opts.notify(String(m),'error');
let destroyed=false,version=opts.initialVersion||0,printStyle=null;
const styleEl=document.createElement('style');styleEl.setAttribute('data-procesos','');styleEl.textContent=MAPA_CSS;document.head.appendChild(styleEl);
ROOT.innerHTML=MAPA_MARKUP;
const printEl=ROOT.querySelector('#printArea');document.body.appendChild(printEl);
function startPrint(){if(!printStyle){printStyle=document.createElement('style');printStyle.textContent=PRINT_CSS;document.head.appendChild(printStyle)}}
function endPrint(){if(printStyle){printStyle.remove();printStyle=null}}
winOn('beforeunload',e=>{if(dirty&&!blocked){e.preventDefault();e.returnValue=''}});
const NS='http://www.w3.org/2000/svg';
const KEY='itelsa_mapas_procesos_v2',OLDKEY='itelsa_mapa_procesos_v1';
/* Persistencia: en PayFlow el JSON vive en Mongo (ver /api/procesos), no en el navegador. */
const W=210,H=100,COLW=340,ROWH=250,PER_ROW=5;
const AREAS={
  administracion:{n:'Administración',c:'#6B7280'},
  ventas:{n:'Ventas',c:'#F08C00'},
  comercial:{n:'Comercial',c:'#04B9B2'},
  fabrica:{n:'Fábrica',c:'#1D4E6B'},
  ingenieria:{n:'Ingeniería',c:'#00796B'},
  marketing:{n:'Marketing',c:'#C2185B'},
  proyectos:{n:'Proyectos',c:'#3B5BDB'},
  deposito:{n:'Depósito',c:'#8D6E63'},
  cadeteria:{n:'Cadetería',c:'#7CB342'}
};
const OLDCAT={comercial:'comercial',tecnica:'ingenieria',administracion:'administracion',produccion:'fabrica',obra:'proyectos',servicio:'proyectos'};
const DEFAULT_AREAS=JSON.parse(JSON.stringify(AREAS));
const firstArea=()=>AREAS.comercial?'comercial':Object.keys(AREAS)[0];
const areaKeys=n=>{const k=(n.areas||[]).filter(k=>AREAS[k]);return k.length?k:[firstArea()]};
const areaColor=n=>AREAS[areaKeys(n)[0]].c;
function applyAreas(a,merge){
  if(!a||typeof a!=='object')return;
  if(!merge)Object.keys(AREAS).forEach(k=>delete AREAS[k]);
  Object.entries(a).forEach(([k,v])=>{if(v&&v.n&&!(merge&&AREAS[k]))AREAS[k]={n:String(v.n),c:/^#[0-9a-f]{6}$/i.test(v.c)?v.c:'#6B7280'}});
  if(!Object.keys(AREAS).length)Object.assign(AREAS,JSON.parse(JSON.stringify(DEFAULT_AREAS)));
}
const areaNames=n=>areaKeys(n).map(k=>AREAS[k].n);
const areaKeyByName=name=>Object.keys(AREAS).find(k=>AREAS[k].n.toLowerCase()===String(name||'').trim().toLowerCase());
const $=id=>document.getElementById(id);
const svg=$('svg'),world=$('world'),edgesG=$('edgesG'),nodesG=$('nodesG'),tempG=$('tempG'),panel=$('panel');

let doc,state,selected=null,view={x:0,y:0,k:1},drag=null,undoStack=[];

/* ---------- datos base ---------- */
function uid(p){return p+Math.random().toString(36).slice(2,9)}
function defaults(){
  const steps=[
    ['Ingreso de proyecto',['comercial','ventas'],'','Recepción del pedido u oportunidad. Relevamiento inicial de necesidades, alcance y datos del cliente.','Ficha de ingreso\nRelevamiento inicial (planos, fotos, normativa)'],
    ['Ingeniería',['ingenieria'],'Ingeniería luminotécnica','Cálculo y simulación luminotécnica, selección de luminarias y cómputo según el protocolo interno.','Cálculo y simulación\nCómputo de luminarias\nPlanilla de potencia'],
    ['Arquitectura',['ingenieria','proyectos'],'Arquitectura y diseño','Integración del proyecto con el espacio: implantación, renders y criterios estéticos.','Planos de implantación\nRenders'],
    ['Presentación a cliente',['comercial','marketing'],'','Presentación de la propuesta técnica y visual al cliente.','Presentación A4 horizontal'],
    ['Envío de presupuesto',['ventas','administracion'],'','Cotización formal con condiciones comerciales, plazos y validez de la oferta.','Presupuesto formal'],
    ['Orden de compra',['administracion'],'','Recepción y validación de la orden de compra del cliente. Condiciones de pago y anticipo.','OC del cliente validada'],
    ['Orden de fábrica',['fabrica','deposito'],'','Emisión de la orden interna de fabricación y compra de insumos.','Orden de fábrica\nPlan de producción'],
    ['Instalación',['proyectos','deposito','cadeteria'],'','Logística, montaje, puesta en marcha y medición final en sitio.','Cronograma de obra\nActa de entrega\nMedición final'],
    ['Garantía',['proyectos','fabrica'],'Servicio técnico','Gestión de reclamos y reposiciones cubiertos por garantía.','Certificado de garantía\nRegistro de reclamos'],
    ['Post venta',['comercial','ventas'],'','Seguimiento, medición y optimización. Detección de nuevas oportunidades con el cliente.','Encuesta de satisfacción\nPlan de mantenimiento']
  ];
  const nodes=steps.map((s,i)=>({id:'n'+(i+1),x:0,y:0,title:s[0],areas:s[1],area:s[2],resp:'',dur:'',desc:s[3],entregables:s[4],links:[]}));
  const lbl={3:'Propuesta aprobada',4:'Presupuesto aceptado',6:'Producto terminado',7:'Acta de entrega'};
  const edges=[];
  for(let i=0;i<nodes.length-1;i++)edges.push({id:'e'+(i+1),from:nodes[i].id,to:nodes[i+1].id,label:lbl[i]||'',kind:'normal'});
  edges.push({id:'r1',from:'n4',to:'n2',label:'Ajustes del cliente',kind:'retorno'});
  edges.push({id:'r2',from:'n5',to:'n4',label:'Renegociación',kind:'retorno'});
  edges.push({id:'r3',from:'n10',to:'n1',label:'Nuevo proyecto / ampliación',kind:'retorno'});
  const st={version:1,nodes,edges};
  layout(st);
  return st;
}
function layout(st){
  st.nodes.forEach((n,i)=>{const r=Math.floor(i/PER_ROW),c=i%PER_ROW,col=r%2?PER_ROW-1-c:c;n.x=40+col*COLW;n.y=60+r*ROWH});
}
function blankMap(name,area){
  return normalize({name,area,nodes:[{id:uid('n'),x:40,y:60,title:'Inicio del proceso',areas:[areaKeyByName(area)||firstArea()],area:''}],edges:[]});
}
function templateMap(name,area){const m=defaults();m.name=name;m.area=area;return normalize(m)}
function defaultDoc(){const m=templateMap('Proceso de proyecto','Proyectos');return{version:2,active:m.id,areas:AREAS,maps:[m]}}
function normalizeDoc(d,mergeAreas){
  if(d&&d.areas)applyAreas(d.areas,mergeAreas);
  if(d&&Array.isArray(d.maps)){
    const maps=d.maps.map(normalize);if(!maps.length)throw new Error('Sin mapas');
    return{version:2,active:maps.some(m=>m.id===d.active)?d.active:maps[0].id,areas:AREAS,maps};
  }
  const hadName=d&&d.name,hadArea=d&&d.area;
  const m=normalize(d);if(!hadName)m.name='Proceso de proyecto';if(!hadArea)m.area='Proyectos';
  return{version:2,active:m.id,areas:AREAS,maps:[m]};
}
function normalize(st){
  if(!st||!Array.isArray(st.nodes)||!Array.isArray(st.edges))throw new Error('Formato inválido');
  st.id=st.id||uid('m');st.name=st.name||'Mapa sin nombre';st.area=st.area||'';st.desc=st.desc||'';delete st.version;
  st.nodes.forEach(n=>{n.id=n.id||uid('n');n.x=+n.x||0;n.y=+n.y||0;n.title=n.title||'';
    if(!Array.isArray(n.areas)){n.areas=[OLDCAT[n.cat]||firstArea()];const k=areaKeyByName(n.area);if(k&&!n.areas.includes(k))n.areas.push(k)}
    n.areas=n.areas.filter(k=>AREAS[k]);if(!n.areas.length)n.areas=[firstArea()];delete n.cat;
    ['area','resp','dur','desc','entregables'].forEach(k=>n[k]=n[k]||'');n.links=Array.isArray(n.links)?n.links.map(l=>({name:l.name||'',url:l.url||''})):[]});
  const ids=new Set(st.nodes.map(n=>n.id));
  st.edges=st.edges.filter(e=>ids.has(e.from)&&ids.has(e.to)).map(e=>({id:e.id||uid('e'),from:e.from,to:e.to,label:e.label||'',kind:e.kind==='retorno'?'retorno':'normal'}));
  return st;
}

/* ---------- persistencia ---------- */
let saveT,dirty=false,blocked=false,chain=Promise.resolve();
function save(){
  if(blocked)return;
  dirty=true;clearTimeout(saveT);
  saveT=setTimeout(flushSave,700);
  $('status').textContent='Cambios sin guardar…';
}
function flushSave(){
  clearTimeout(saveT);
  if(!dirty||blocked)return chain;
  dirty=false;
  const json=JSON.stringify(doc);
  $('status').textContent='Guardando…';
  chain=chain.then(async()=>{
    try{
      const r=await opts.save(json,version);
      if(r&&r.ok){version=r.version;if(!dirty&&!destroyed){const d=new Date();$('status').textContent='Guardado '+d.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})}return}
      if(r&&r.conflict){
        blocked=true;
        if(!destroyed){$('status').textContent='Sin guardar: otra persona modificó los mapas';opts.notify('Otra persona guardó cambios en los mapas mientras editabas. Para no pisarlos, no se guardó lo tuyo: recargá la página (F5) y volvé a hacer el último cambio.','error')}
        return;
      }
      throw new Error((r&&r.error)||'Error al guardar');
    }catch(e){
      console.error(e);dirty=true;
      if(!destroyed){$('status').textContent='No se pudo guardar, reintentando…';saveT=setTimeout(flushSave,5000)}
    }
  });
  return chain;
}
function load(){
  try{const raw=opts.initialJson;if(raw)return normalizeDoc(JSON.parse(raw))}catch(e){console.error(e)}
  return defaultDoc();
}
function snapshot(){undoStack.push(JSON.stringify(state));if(undoStack.length>80)undoStack.shift()}
function undo(){
  if(!undoStack.length)return;
  const m=normalize(JSON.parse(undoStack.pop())),i=doc.maps.indexOf(state);
  doc.maps[i]=m;state=m;refreshMapSel();
  if(selected&&!(selected.type==='node'?byId(selected.id):edgeById(selected.id)))selected=null;
  render();renderPanel();save();
}

/* ---------- utilidades ---------- */
const byId=id=>state.nodes.find(n=>n.id===id);
const edgeById=id=>state.edges.find(e=>e.id===id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function el(tag,attrs,parent){const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);if(parent)parent.appendChild(e);return e}
function txt(parent,s,attrs){const t=el('text',attrs,parent);t.textContent=s;return t}
function cut(s,n){s=String(s);return s.length>n?s.slice(0,n-1)+'…':s}
function wrap(s,max){
  const words=String(s||'Sin nombre').split(/\s+/),lines=[];let cur='';
  for(const w of words){if((cur+' '+w).trim().length>max&&cur){lines.push(cur);cur=w}else cur=(cur+' '+w).trim()}
  if(cur)lines.push(cur);
  if(lines.length>2){lines.length=2;lines[1]=cut(lines[1]+'…',max)}
  return lines;
}
function normUrl(u){
  u=(u||'').trim();if(!u)return '';
  if(/^[a-zA-Z]:\\/.test(u))return 'file:///'+u.replace(/\\/g,'/');
  if(/^\\\\/.test(u))return 'file:'+u.replace(/\\/g,'/');
  if(/^[a-z][a-z0-9+.-]*:/i.test(u))return u;
  if(/^[^\s/]+\.[^\s]+/.test(u))return 'https://'+u;
  return u;
}
function toWorld(ev){const r=svg.getBoundingClientRect();return{x:(ev.clientX-r.left-view.x)/view.k,y:(ev.clientY-r.top-view.y)/view.k}}
function occupied(x,y){return state.nodes.some(n=>Math.abs(n.x-x)<W+20&&Math.abs(n.y-y)<H+20)}
function nodeAt(p){return state.nodes.slice().reverse().find(n=>p.x>=n.x&&p.x<=n.x+W&&p.y>=n.y&&p.y<=n.y+H)}

/* ---------- edición ---------- */
function addNode(x,y,props){
  const n=Object.assign({id:uid('n'),x:Math.round(x/10)*10,y:Math.round(y/10)*10,title:'Nueva etapa',areas:[firstArea()],area:'',resp:'',dur:'',desc:'',entregables:'',links:[]},props||{});
  state.nodes.push(n);return n;
}
function addEdge(from,to,kind,label){
  if(from===to)return null;
  const ex=state.edges.find(e=>e.from===from&&e.to===to);if(ex)return ex;
  const e={id:uid('e'),from,to,label:label||'',kind:kind||'normal'};state.edges.push(e);return e;
}
function addNext(id){
  const src=byId(id);snapshot();
  let x=src.x+COLW,y=src.y;while(occupied(x,y))y+=H+50;
  const n=addNode(x,y,{areas:src.areas.slice()});addEdge(src.id,n.id);
  select('node',n.id,true);save();
}
function deleteNode(id){snapshot();state.nodes=state.nodes.filter(n=>n.id!==id);state.edges=state.edges.filter(e=>e.from!==id&&e.to!==id);selected=null;render();renderPanel();save()}
function deleteEdge(id){snapshot();state.edges=state.edges.filter(e=>e.id!==id);selected=null;render();renderPanel();save()}
function select(type,id,focusTitle){
  selected=type?{type,id}:null;render();renderPanel();
  if(focusTitle){const i=panel.querySelector('[data-f=title]');if(i){i.focus();i.select()}}
}

/* ---------- dibujo ---------- */
function geom(e){
  const a=byId(e.from),b=byId(e.to);if(!a||!b)return null;
  const ca={x:a.x+W/2,y:a.y+H/2},cb={x:b.x+W/2,y:b.y+H/2},dx=cb.x-ca.x,dy=cb.y-ca.y;
  const horiz=Math.abs(dx)>=Math.abs(dy);let p0,p3,c1,c2;
  if(e.kind==='retorno'&&horiz){
    const s=dx<0?-1:1,top=Math.min(a.y,b.y),h=55+Math.abs(dx)*0.12;
    p0={x:ca.x+s*30,y:a.y};p3={x:cb.x-s*30,y:b.y};
    c1={x:p0.x,y:top-h};c2={x:p3.x,y:top-h};
  }else if(horiz){
    const s=dx>0?1:-1;p0={x:ca.x+s*W/2,y:ca.y};p3={x:cb.x-s*W/2,y:cb.y};
    const o=Math.max(40,Math.abs(p3.x-p0.x)*0.45);c1={x:p0.x+s*o,y:p0.y};c2={x:p3.x-s*o,y:p3.y};
  }else{
    const s=dy>0?1:-1,off=e.kind==='retorno'?-40:0;
    p0={x:ca.x+off,y:ca.y+s*H/2};p3={x:cb.x+off,y:cb.y-s*H/2};
    const o=Math.max(40,Math.abs(p3.y-p0.y)*0.45);c1={x:p0.x,y:p0.y+s*o};c2={x:p3.x,y:p3.y-s*o};
  }
  return{d:`M${p0.x},${p0.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p3.x},${p3.y}`,m:{x:(p0.x+3*c1.x+3*c2.x+p3.x)/8,y:(p0.y+3*c1.y+3*c2.y+p3.y)/8}};
}
function drawEdge(e){
  const g=geom(e);if(!g)return;
  const sel=selected&&selected.type==='edge'&&selected.id===e.id,ret=e.kind==='retorno';
  const grp=el('g',{'data-role':'edge','data-id':e.id},edgesG);
  el('path',{d:g.d,fill:'none',stroke:'transparent','stroke-width':16},grp);
  el('path',{d:g.d,fill:'none',stroke:sel?'#021530':(ret?'#04B9B2':'#64748B'),'stroke-width':sel?3:1.8,'stroke-dasharray':ret?'6 5':'none','marker-end':`url(#${sel?'arrSel':ret?'arrRet':'arr'})`},grp);
  if(e.label){
    const w=e.label.length*6.1+16;
    el('rect',{x:g.m.x-w/2,y:g.m.y-11,width:w,height:22,rx:11,fill:'#fff',stroke:sel?'#021530':(ret?'#B2DFDB':'#E2E8F0')},grp);
    txt(grp,e.label,{x:g.m.x,y:g.m.y+4,'text-anchor':'middle','font-size':11,'font-weight':500,fill:ret?'#0B7F7A':'#1F2937'});
  }
}
function drawNode(n,i){
  const keys=areaKeys(n),cols=keys.map(k=>AREAS[k].c),sel=selected&&selected.type==='node'&&selected.id===n.id;
  const g=el('g',{transform:`translate(${n.x},${n.y})`,'data-role':'node','data-id':n.id,class:sel?'sel':''},nodesG);
  el('rect',{x:0,y:4,width:W,height:H,rx:12,fill:'#021530','fill-opacity':0.07},g);
  if(sel)el('rect',{x:-6,y:-6,width:W+12,height:H+12,rx:17,fill:'none',stroke:'#021530','stroke-width':1.5,'stroke-dasharray':'4 3','stroke-opacity':.55},g);
  el('rect',{width:W,height:H,rx:12,fill:'#fff'},g);
  const seg=100/cols.length;
  cols.forEach((c,k)=>el('rect',{x:1.5,y:1.5,width:W-3,height:H-3,rx:11,fill:'none',stroke:c,'stroke-width':3,pathLength:100,'stroke-dasharray':cols.length>1?`${seg} ${100-seg}`:'none','stroke-dashoffset':-k*seg},g));
  el('circle',{cx:28,cy:32,r:13,fill:cols[0]},g);
  txt(g,String(i+1),{x:28,y:36,'text-anchor':'middle','font-size':12,'font-weight':700,fill:'#fff'});
  const lines=wrap(n.title,19);
  lines.forEach((l,k)=>txt(g,l,{x:50,y:(lines.length===1?37:29)+k*17,'font-size':13.5,'font-weight':600,fill:'#021530'}));
  const nl=n.links.filter(l=>l.url||l.name).length;
  if(nl)txt(g,nl+(nl===1?' enlace':' enlaces'),{x:W-12,y:15,'text-anchor':'end','font-size':9,'font-weight':600,fill:'#021530'});
  let px=12;
  for(let k=0;k<keys.length;k++){
    const a=AREAS[keys[k]],w=a.n.length*6+14,rest=keys.length-k,last=k===keys.length-1;
    if(px+w>W-12-(last?0:31)){
      el('rect',{x:px,y:68,width:26,height:17,rx:8.5,fill:'#E2E8F0'},g);
      txt(g,'+'+rest,{x:px+13,y:80,'text-anchor':'middle','font-size':9.5,'font-weight':700,fill:'#1F2937'});break;
    }
    el('rect',{x:px,y:68,width:w,height:17,rx:8.5,fill:a.c,'fill-opacity':0.13},g);
    txt(g,a.n,{x:px+w/2,y:80,'text-anchor':'middle','font-size':10,'font-weight':600,fill:a.c});
    px+=w+5;
  }
  const p=el('g',{'data-role':'port','data-id':n.id,class:'port'},g);
  el('circle',{cx:W,cy:H/2,r:12,fill:'transparent'},p);
  el('circle',{cx:W,cy:H/2,r:6.5,fill:'#fff',stroke:'#021530','stroke-width':2.2},p);
  const pl=el('g',{'data-role':'plus','data-id':n.id,class:'plus',transform:`translate(${W/2},${H})`},g);
  el('circle',{r:10,fill:'#021530'},pl);
  el('path',{d:'M-4.5,0H4.5M0,-4.5V4.5',stroke:'#fff','stroke-width':2,'stroke-linecap':'round'},pl);
}
function render(){
  edgesG.textContent='';nodesG.textContent='';
  state.edges.forEach(drawEdge);
  state.nodes.forEach(drawNode);
}
function applyView(){world.setAttribute('transform',`translate(${view.x},${view.y}) scale(${view.k})`);$('zVal').textContent=Math.round(view.k*100)+'%'}
function bbox(){
  if(!state.nodes.length)return{x:0,y:0,w:800,h:500};
  let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
  state.nodes.forEach(n=>{x1=Math.min(x1,n.x);y1=Math.min(y1,n.y);x2=Math.max(x2,n.x+W);y2=Math.max(y2,n.y+H)});
  x1-=60;y1-=120;x2+=60;y2+=70;return{x:x1,y:y1,w:x2-x1,h:y2-y1};
}
function fit(){
  const b=bbox(),r=svg.getBoundingClientRect();
  const k=Math.max(0.25,Math.min(1.2,r.width/b.w,r.height/b.h));
  view.k=k;view.x=(r.width-b.w*k)/2-b.x*k;view.y=(r.height-b.h*k)/2-b.y*k;applyView();
}
function zoomAt(mx,my,k2){k2=Math.max(0.25,Math.min(2.5,k2));view.x=mx-(mx-view.x)*k2/view.k;view.y=my-(my-view.y)*k2/view.k;view.k=k2;applyView()}

/* ---------- interacción en el lienzo ---------- */
svg.addEventListener('pointerdown',ev=>{
  if(ev.button!==0)return;
  const t=ev.target.closest('[data-role]'),w=toWorld(ev);
  if(t){
    const role=t.getAttribute('data-role'),id=t.getAttribute('data-id');
    if(role==='plus'){addNext(id);return}
    svg.setPointerCapture(ev.pointerId);
    if(role==='port'){const n=byId(id);drag={type:'connect',from:id,start:{x:n.x+W,y:n.y+H/2},sx:ev.clientX,sy:ev.clientY};return}
    if(role==='node'){const n=byId(id);drag={type:'node',id,dx:w.x-n.x,dy:w.y-n.y,sx:ev.clientX,sy:ev.clientY,moved:false,snap:JSON.stringify(state)};if(!(selected&&selected.id===id))select('node',id);return}
    if(role==='edge'){select('edge',id);drag=null;return}
  }
  svg.setPointerCapture(ev.pointerId);
  drag={type:'pan',sx:ev.clientX,sy:ev.clientY,vx:view.x,vy:view.y,moved:false};svg.classList.add('panning');
});
svg.addEventListener('pointermove',ev=>{
  if(!drag)return;
  const dist=Math.hypot(ev.clientX-drag.sx,ev.clientY-drag.sy);
  if(drag.type==='node'){
    if(!drag.moved&&dist<3)return;
    if(!drag.moved){undoStack.push(drag.snap);drag.moved=true}
    const w=toWorld(ev),n=byId(drag.id);n.x=w.x-drag.dx;n.y=w.y-drag.dy;render();
  }else if(drag.type==='pan'){
    if(dist>3)drag.moved=true;view.x=drag.vx+ev.clientX-drag.sx;view.y=drag.vy+ev.clientY-drag.sy;applyView();
  }else if(drag.type==='connect'){
    const w=toWorld(ev),s=drag.start;tempG.textContent='';
    const tgt=nodeAt(w);
    el('path',{d:`M${s.x},${s.y} C${s.x+60},${s.y} ${w.x-60},${w.y} ${w.x},${w.y}`,fill:'none',stroke:'#021530','stroke-width':2,'stroke-dasharray':'5 4'},tempG);
    if(tgt&&tgt.id!==drag.from)el('rect',{x:tgt.x-4,y:tgt.y-4,width:W+8,height:H+8,rx:15,fill:'none',stroke:'#04B9B2','stroke-width':2},tempG);
    else el('circle',{cx:w.x,cy:w.y,r:5,fill:'#021530'},tempG);
  }
});
function endDrag(ev){
  if(!drag)return;
  const d=drag;drag=null;svg.classList.remove('panning');
  if(d.type==='node'&&d.moved){const n=byId(d.id);n.x=Math.round(n.x/10)*10;n.y=Math.round(n.y/10)*10;render();save()}
  else if(d.type==='pan'&&!d.moved&&selected)select(null);
  else if(d.type==='connect'){
    tempG.textContent='';
    const w=toWorld(ev),tgt=nodeAt(w);
    if(tgt&&tgt.id!==d.from){snapshot();const e=addEdge(d.from,tgt.id);render();save();if(e)select('edge',e.id)}
    else if(!tgt&&Math.hypot(ev.clientX-d.sx,ev.clientY-d.sy)>40){
      snapshot();const src=byId(d.from);const n=addNode(w.x-W/2,w.y-H/2,{areas:src.areas.slice()});addEdge(d.from,n.id);select('node',n.id,true);save();
    }
  }
}
svg.addEventListener('pointerup',endDrag);
svg.addEventListener('pointercancel',()=>{drag=null;tempG.textContent='';svg.classList.remove('panning')});
svg.addEventListener('wheel',ev=>{ev.preventDefault();const r=svg.getBoundingClientRect();zoomAt(ev.clientX-r.left,ev.clientY-r.top,view.k*Math.exp(-ev.deltaY*0.0015))},{passive:false});
svg.addEventListener('dblclick',ev=>{
  if(ev.target.closest('[data-role]'))return;
  const w=toWorld(ev);snapshot();const n=addNode(w.x-W/2,w.y-H/2);select('node',n.id,true);save();
});
$('zIn').onclick=()=>{const r=svg.getBoundingClientRect();zoomAt(r.width/2,r.height/2,view.k*1.2)};
$('zOut').onclick=()=>{const r=svg.getBoundingClientRect();zoomAt(r.width/2,r.height/2,view.k/1.2)};

docOn('keydown',ev=>{
  const tag=(ev.target.tagName||'').toLowerCase();
  if(tag==='input'||tag==='textarea'||tag==='select')return;
  if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='z'){ev.preventDefault();undo();return}
  if((ev.key==='Delete'||ev.key==='Backspace')&&selected){ev.preventDefault();selected.type==='node'?deleteNode(selected.id):deleteEdge(selected.id)}
  if(ev.key==='Escape')select(null);
});

/* ---------- panel lateral ---------- */
function areaOptions(cur){
  const names=Object.values(AREAS).map(a=>a.n);
  return `<option value="">Sin área</option>`+(cur&&!names.includes(cur)?`<option selected>${esc(cur)}</option>`:'')+names.map(nm=>`<option${nm===cur?' selected':''}>${esc(nm)}</option>`).join('');
}
function areaChips(n,manage){
  return `<div class="achips">${Object.entries(AREAS).map(([k,a])=>{const on=n&&n.areas.includes(k);return `<button type="button" class="achip${on?' on':''}${manage?' edit':''}" data-k="${k}" style="--c:${a.c}" title="${manage?'Editar área':''}"><i></i>${esc(a.n)}</button>`}).join('')}<button type="button" class="achip add" id="addArea">+ Nueva área</button></div>`;
}
/* gestión de áreas */
let areaEdit=null,areaForNode=null;
const SWATCHES=['#6741D9','#E03131','#FAB005','#1971C2','#AE3EC9','#2F9E44','#F76707','#021530','#00796B','#04B9B2','#1D4E6B','#3B5BDB','#C2185B','#F08C00','#7CB342','#8D6E63','#6B7280'];
function openAreaModal(key,nodeId){
  areaEdit=key||null;areaForNode=nodeId||null;
  const a=key?AREAS[key]:{n:'',c:SWATCHES.find(c=>!Object.values(AREAS).some(x=>x.c.toLowerCase()===c.toLowerCase()))||'#6741D9'};
  $('aTitle').textContent=key?'Editar área':'Nueva área';
  $('aName').value=a.n;$('aColor').value=a.c;
  $('aDel').style.display=key?'':'none';
  $('aSw').innerHTML=SWATCHES.map(c=>`<button type="button" style="background:${c}" data-c="${c}"></button>`).join('');
  $('aSw').querySelectorAll('button').forEach(b=>b.onclick=()=>{$('aColor').value=b.dataset.c;markSw()});
  markSw();$('mAreaEd').classList.add('on');setTimeout(()=>$('aName').focus(),30);
}
function markSw(){$('aSw').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.c.toLowerCase()===$('aColor').value.toLowerCase()))}
function saveArea(){
  const name=$('aName').value.trim(),color=$('aColor').value;if(!name){$('aName').focus();return}
  const dup=Object.entries(AREAS).find(([k,a])=>k!==areaEdit&&a.n.toLowerCase()===name.toLowerCase());
  if(dup){alert(`Ya existe un área llamada "${dup[1].n}".`);return}
  if(areaEdit){
    const old=AREAS[areaEdit].n;AREAS[areaEdit]={n:name,c:color};
    if(old!==name)doc.maps.forEach(m=>{if(m.area===old)m.area=name});
  }else{
    let k=slug(name).toLowerCase()||'area';while(AREAS[k])k+='_'+Math.random().toString(36).slice(2,5);
    AREAS[k]={n:name,c:color};
    if(areaForNode){const n=byId(areaForNode);if(n){snapshot();n.areas.push(k)}}
  }
  $('mAreaEd').classList.remove('on');afterAreasChange();
}
function deleteArea(){
  const k=areaEdit;if(!k)return;
  if(Object.keys(AREAS).length===1){alert('Tiene que quedar al menos un área.');return}
  const uses=doc.maps.reduce((t,m)=>t+m.nodes.filter(n=>n.areas.includes(k)).length,0);
  if(!confirm(`¿Eliminar el área "${AREAS[k].n}"?${uses?`\n\nSe va a quitar de ${uses} etapa${uses===1?'':'s'} en tus mapas.`:''}\n\nNo se puede deshacer.`))return;
  const name=AREAS[k].n;delete AREAS[k];
  doc.maps.forEach(m=>{if(m.area===name)m.area='';m.nodes.forEach(n=>{n.areas=n.areas.filter(x=>x!==k);if(!n.areas.length)n.areas=[firstArea()]})});
  $('mAreaEd').classList.remove('on');afterAreasChange();
}
function afterAreasChange(){refreshLegend();refreshMapSel();render();renderPanel();save()}
function refreshLegend(){$('legend').innerHTML=Object.values(AREAS).map(c=>`<span><i style="background:${c.c}"></i>${esc(c.n)}</span>`).join('')+'<span><b></b>Flujo</span><span><b class="ret"></b>Retorno</span>'}
function dotsHTML(n){const c=areaKeys(n).map(k=>AREAS[k].c);return c.length===1?c[0]:`conic-gradient(${c.map((x,i)=>`${x} ${i*100/c.length}% ${(i+1)*100/c.length}%`).join(',')})`}
function nodeOptions(cur,exclude,placeholder){
  return (placeholder?`<option value="">${placeholder}</option>`:'')+state.nodes.filter(n=>n.id!==exclude).map(n=>`<option value="${n.id}"${n.id===cur?' selected':''}>${state.nodes.indexOf(n)+1}. ${esc(cut(n.title||'Sin nombre',34))}</option>`).join('');
}
function renderPanel(){
  panel.textContent='';
  if(!selected)return panelHome();
  if(selected.type==='node'){const n=byId(selected.id);return n?panelNode(n):panelHome()}
  const e=edgeById(selected.id);return e?panelEdge(e):panelHome();
}
function panelHome(){
  panel.innerHTML=`<div class="mapcard">
    <label>Nombre del mapa<input id="mpName" value="${esc(state.name)}"></label>
    <label>Área<select id="mpArea">${areaOptions(state.area)}</select></label>
    <label>Descripción<textarea id="mpDesc" rows="2" placeholder="Objetivo o alcance del proceso">${esc(state.desc)}</textarea></label>
    <div class="row"><button class="btn ghost" id="mpDup">Duplicar mapa</button><button class="btn danger" id="mpDel">Eliminar mapa</button></div>
  </div>
  <p>Seleccioná una etapa para completar su área, responsable, plazo, entregables y enlaces. Los cambios se guardan solos en PayFlow y los ve todo el equipo con acceso.</p>
  <h4>Áreas de la empresa<small>Tocá un área para cambiarle el nombre o el color. Son las mismas para todos los mapas.</small></h4>
  ${areaChips(null,true)}
  <ul class="steps">${state.nodes.map((n,i)=>{const nl=n.links.filter(l=>l.url||l.name).length;return `<li data-id="${n.id}"><span class="n" style="background:${dotsHTML(n)}">${i+1}</span>${esc(n.title||'Sin nombre')}${nl?`<em>${nl} enl.</em>`:''}</li>`}).join('')}</ul>
  <div style="margin-top:12px"><button class="btn" id="pAdd">+ Nueva etapa</button></div>
  <h4>Cómo se usa</h4>
  <ul class="tips">
    <li>Doble clic en un espacio vacío crea una etapa.</li>
    <li>El punto azul de cada etapa se arrastra para conectar o para crear la siguiente.</li>
    <li>Las conexiones de tipo <b>Retorno</b> (punteadas) marcan idas y vueltas del proceso.</li>
    <li>Cada etapa siempre tiene un espacio libre para sumar enlaces nuevos.</li>
    <li>"Guardar archivo" descarga una copia .json de respaldo; "Abrir archivo" trae mapas desde un .json.</li>
    <li>Supr borra lo seleccionado; Ctrl+Z deshace.</li>
  </ul>`;
  panel.querySelectorAll('.steps li').forEach(li=>li.onclick=()=>select('node',li.dataset.id));
  $('pAdd').onclick=addCentered;
  [['mpName','name'],['mpArea','area'],['mpDesc','desc']].forEach(([id,f])=>{
    $(id).addEventListener('focus',snapshot);
    $(id).addEventListener(id==='mpArea'?'change':'input',()=>{state[f]=$(id).value;if(f!=='desc')refreshMapSel();save()});
  });
  $('mpDup').onclick=()=>openMapModal('dup');
  $('mpDel').onclick=deleteMap;
  panel.querySelectorAll('.achip.edit').forEach(b=>b.onclick=()=>openAreaModal(b.dataset.k));
  $('addArea').onclick=()=>openAreaModal(null);
}
function panelNode(n){
  const i=state.nodes.indexOf(n);
  panel.innerHTML=`<div class="ph"><span class="num" style="background:${dotsHTML(n)}">${i+1}</span><div><div class="kicker">Etapa ${i+1} · ${esc(areaNames(n).join(' · '))}</div><div class="pt" id="pt">${esc(n.title||'Sin nombre')}</div></div></div>
  <label>Nombre de la etapa<input data-f="title" value="${esc(n.title)}"></label>
  <label>Áreas que intervienen<small class="lh">Podés marcar más de una: el borde toma todos sus colores. Si falta un área, creala con "+ Nueva área".</small></label>
  ${areaChips(n)}
  <div class="two"><label>Detalle del área<input data-f="area" value="${esc(n.area)}" placeholder="Ej. Servicio técnico"></label><label>Orden<select id="ord">${state.nodes.map((_,k)=>`<option value="${k}"${k===i?' selected':''}>${k+1}</option>`).join('')}</select></label></div>
  <div class="two"><label>Responsable<input data-f="resp" value="${esc(n.resp)}" placeholder="Nombre"></label><label>Plazo estimado<input data-f="dur" value="${esc(n.dur)}" placeholder="Ej. 5 días hábiles"></label></div>
  <label>Descripción<textarea data-f="desc" rows="3">${esc(n.desc)}</textarea></label>
  <label>Entregables<textarea data-f="entregables" rows="3" placeholder="Uno por línea">${esc(n.entregables)}</textarea></label>
  <h4>Enlaces<small>Documentos, carpetas, planillas, Canva, Drive. Siempre queda un espacio libre al final.</small></h4>
  <div id="links"></div>
  <h4>Sigue hacia<small>Conexiones que salen de esta etapa</small></h4>
  <div id="outs"></div>
  <div id="ins"></div>
  <div class="foot"><button class="btn ghost" id="dup">Duplicar</button><button class="btn danger" id="del">Eliminar etapa</button></div>`;

  panel.querySelectorAll('[data-f]').forEach(inp=>{
    const f=inp.dataset.f;
    inp.addEventListener('focus',snapshot);
    inp.addEventListener(inp.tagName==='SELECT'?'change':'input',()=>{
      n[f]=inp.value;render();save();
      if(f==='title')$('pt').textContent=n.title||'Sin nombre';
    });
  });
  $('addArea').onclick=()=>openAreaModal(null,n.id);
  panel.querySelectorAll('.achip:not(.add)').forEach(b=>b.onclick=()=>{
    const k=b.dataset.k,on=n.areas.includes(k);
    if(on&&n.areas.length===1)return;
    snapshot();
    if(on)n.areas=n.areas.filter(x=>x!==k);else n.areas.push(k);
    render();renderPanel();save();
  });
  $('ord').onchange=e=>{snapshot();const to=+e.target.value;state.nodes.splice(state.nodes.indexOf(n),1);state.nodes.splice(to,0,n);render();renderPanel();save()};

  const box=$('links');
  function linkRow(l){
    const r=document.createElement('div');r.className='link';
    r.innerHTML=`<input class="ln" placeholder="Nuevo enlace: nombre"><input class="lu" placeholder="https://… o ruta de carpeta"><a class="open" target="_blank" rel="noopener" title="Abrir">↗</a><button class="x" title="Quitar">×</button>`;
    const ni=r.querySelector('.ln'),ui=r.querySelector('.lu'),a=r.querySelector('a'),x=r.querySelector('.x');
    let link=l;
    if(link){ni.value=link.name;ui.value=link.url;ni.placeholder='Nombre del enlace'}
    const sync=()=>{const u=link?normUrl(link.url):'';a.href=u||'#';a.classList.toggle('off',!u);r.classList.toggle('blank',!link)};
    const onIn=()=>{
      if(!link){snapshot();link={name:'',url:''};n.links.push(link);ni.placeholder='Nombre del enlace';box.appendChild(linkRow(null))}
      link.name=ni.value;link.url=ui.value;sync();render();save();
    };
    ni.addEventListener('input',onIn);ui.addEventListener('input',onIn);
    [ni,ui].forEach(inp=>inp.addEventListener('focus',()=>{if(link)snapshot()}));
    x.onclick=()=>{if(!link)return;snapshot();n.links.splice(n.links.indexOf(link),1);r.remove();render();save()};
    sync();return r;
  }
  n.links.forEach(l=>box.appendChild(linkRow(l)));
  box.appendChild(linkRow(null));

  const outs=$('outs');
  state.edges.filter(e=>e.from===n.id).forEach(e=>{
    const r=document.createElement('div');r.className='conn';
    r.innerHTML=`<select class="to">${nodeOptions(e.to,n.id)}</select><select class="kind"><option value="normal"${e.kind==='normal'?' selected':''}>Flujo</option><option value="retorno"${e.kind==='retorno'?' selected':''}>Retorno</option></select><button class="x" title="Quitar conexión">×</button><input class="lbl" value="${esc(e.label)}" placeholder="Condición o etiqueta (opcional)">`;
    const to=r.querySelector('.to'),kind=r.querySelector('.kind'),lbl=r.querySelector('.lbl');
    [to,kind,lbl].forEach(x=>x.addEventListener('focus',snapshot));
    to.onchange=()=>{const dup=state.edges.find(o=>o!==e&&o.from===n.id&&o.to===to.value);if(dup){to.value=e.to;return}e.to=to.value;render();save()};
    kind.onchange=()=>{e.kind=kind.value;render();save()};
    lbl.oninput=()=>{e.label=lbl.value;render();save()};
    r.querySelector('.x').onclick=()=>{snapshot();state.edges=state.edges.filter(o=>o!==e);render();renderPanel();save()};
    outs.appendChild(r);
  });
  const nr=document.createElement('div');nr.className='conn new';
  nr.innerHTML=`<select><option value="">+ Conectar con otra etapa…</option><option value="__new">+ Crear etapa nueva a continuación</option>${nodeOptions('',n.id)}</select>`;
  nr.querySelector('select').onchange=ev=>{
    const v=ev.target.value;if(!v)return;
    if(v==='__new'){addNext(n.id);return}
    snapshot();addEdge(n.id,v);render();renderPanel();save();
  };
  outs.appendChild(nr);

  const ins=state.edges.filter(e=>e.to===n.id);
  if(ins.length){
    $('ins').innerHTML=`<h4>Llega desde</h4><div class="chips">${ins.map(e=>{const s=byId(e.from);return `<button class="chip" data-id="${s.id}">${state.nodes.indexOf(s)+1}. ${esc(cut(s.title,28))}${e.kind==='retorno'?' (retorno)':''}</button>`}).join('')}</div>`;
    $('ins').querySelectorAll('.chip').forEach(c=>c.onclick=()=>select('node',c.dataset.id));
  }
  $('del').onclick=()=>deleteNode(n.id);
  $('dup').onclick=()=>{snapshot();let x=n.x+30,y=n.y+H+50;while(occupied(x,y))y+=H+50;const c=addNode(x,y,JSON.parse(JSON.stringify(Object.assign({},n,{id:uid('n'),title:n.title+' (copia)'}))));c.x=x;c.y=y;select('node',c.id,true);save()};
}
function panelEdge(e){
  panel.innerHTML=`<div class="kicker">Conexión</div><h3>${esc(cut(byId(e.from).title,24))} → ${esc(cut(byId(e.to).title,24))}</h3>
  <label>Desde<select id="eFrom">${nodeOptions(e.from,null)}</select></label>
  <label>Hacia<select id="eTo">${nodeOptions(e.to,null)}</select></label>
  <label>Tipo<select id="eKind"><option value="normal"${e.kind==='normal'?' selected':''}>Flujo (línea continua)</option><option value="retorno"${e.kind==='retorno'?' selected':''}>Retorno (línea punteada)</option></select></label>
  <label>Etiqueta o condición<input id="eLbl" value="${esc(e.label)}" placeholder="Ej. Cliente aprueba"></label>
  <div class="foot"><button class="btn ghost" id="eInv">Invertir sentido</button><button class="btn danger" id="eDel">Eliminar conexión</button></div>`;
  ['eFrom','eTo','eKind','eLbl'].forEach(id=>$(id).addEventListener('focus',snapshot));
  const upd=()=>{const f=$('eFrom').value,t=$('eTo').value;if(f===t||state.edges.some(o=>o!==e&&o.from===f&&o.to===t)){renderPanel();return}e.from=f;e.to=t;render();renderPanel();save()};
  $('eFrom').onchange=upd;$('eTo').onchange=upd;
  $('eKind').onchange=()=>{e.kind=$('eKind').value;render();save()};
  $('eLbl').oninput=()=>{e.label=$('eLbl').value;render();save()};
  $('eInv').onclick=()=>{snapshot();[e.from,e.to]=[e.to,e.from];render();renderPanel();save()};
  $('eDel').onclick=()=>deleteEdge(e.id);
}

/* ---------- barra superior ---------- */
function addCentered(){
  const r=svg.getBoundingClientRect();let x=(r.width/2-view.x)/view.k-W/2,y=(r.height/2-view.y)/view.k-H/2;
  while(occupied(x,y))y+=H+50;
  snapshot();const n=addNode(x,y);select('node',n.id,true);save();
}
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
$('bAdd').onclick=addCentered;
$('bUndo').onclick=undo;
$('bLayout').onclick=()=>{snapshot();layout(state);render();fit();save()};
$('bFit').onclick=fit;
const today=()=>new Date().toISOString().slice(0,10);
const slug=s=>String(s||'mapa').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\w]+/g,'_').replace(/^_|_$/g,'');
$('bJson').onclick=()=>download(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}),`ITELSA_mapas_procesos_${today()}.json`);
$('bImport').onclick=()=>$('fileIn').click();
$('fileIn').onchange=ev=>{
  const f=ev.target.files[0];if(!f)return;const rd=new FileReader();
  rd.onload=()=>{
    try{
      const d=normalizeDoc(JSON.parse(rd.result),true);let first=null;refreshLegend();
      d.maps.forEach(m=>{
        const i=doc.maps.findIndex(x=>x.id===m.id);
        if(i>=0){
          if(confirm(`El mapa "${doc.maps[i].name}" ya existe. ¿Reemplazarlo con la versión del archivo?\n\nAceptar: reemplazar · Cancelar: agregarlo como copia`))doc.maps[i]=m;
          else{m.id=uid('m');m.name+=' (importado)';doc.maps.push(m)}
        }else doc.maps.push(m);
        first=first||m;
      });
      switchMap(first.id);
    }catch(err){alert('El archivo no tiene el formato del mapa de procesos.')}
    ev.target.value='';
  };
  rd.readAsText(f);
};

/* ---------- mapas ---------- */
function refreshMapSel(){
  $('mapSel').innerHTML=doc.maps.map(m=>`<option value="${m.id}"${m===state?' selected':''}>${esc(cut(m.name,40))}${m.area&&m.area!==m.name?' · '+esc(cut(m.area,22)):''}</option>`).join('');
}
function switchMap(id){
  const m=doc.maps.find(x=>x.id===id);if(!m)return;
  doc.active=id;state=m;undoStack=[];selected=null;
  refreshMapSel();render();renderPanel();fit();save();
}
let mapMode='new';
function openMapModal(mode){
  mapMode=mode;
  $('mMapTitle').textContent=mode==='dup'?'Duplicar mapa':'Nuevo mapa';
  $('mOk').textContent=mode==='dup'?'Duplicar':'Crear mapa';
  $('mStart').style.display=mode==='dup'?'none':'';
  $('mName').value=mode==='dup'?state.name+' (copia)':'';
  $('mArea').innerHTML=areaOptions(mode==='dup'?state.area:'');
  ROOT.querySelector('input[name=mStart][value=blank]').checked=true;
  $('mMap').classList.add('on');setTimeout(()=>{$('mName').focus();$('mName').select()},30);
}
function createMap(){
  const name=$('mName').value.trim();if(!name){$('mName').focus();return}
  const area=$('mArea').value.trim();
  const start=mapMode==='dup'?'copy':ROOT.querySelector('input[name=mStart]:checked').value;
  let m;
  if(start==='copy'){m=JSON.parse(JSON.stringify(state));m.id=uid('m');m.name=name;m.area=area;m=normalize(m)}
  else if(start==='template')m=templateMap(name,area);
  else m=blankMap(name,area);
  doc.maps.push(m);$('mMap').classList.remove('on');switchMap(m.id);
}
function deleteMap(){
  if(doc.maps.length===1){alert('Tiene que quedar al menos un mapa. Creá otro antes de eliminar este.');return}
  if(!confirm(`¿Eliminar el mapa "${state.name}" con todas sus etapas y enlaces?\n\nNo se puede deshacer. Si querés conservarlo, usá antes "Guardar archivo".`))return;
  doc.maps.splice(doc.maps.indexOf(state),1);switchMap(doc.maps[0].id);
}
$('mapSel').onchange=e=>switchMap(e.target.value);
$('bNewMap').onclick=()=>openMapModal('new');
$('mOk').onclick=createMap;
$('mName').addEventListener('keydown',e=>{if(e.key==='Enter')createMap()});
$('mArea').addEventListener('keydown',e=>{if(e.key==='Enter')createMap()});
ROOT.querySelectorAll('.modal').forEach(md=>{
  md.addEventListener('click',e=>{if(e.target===md||e.target.hasAttribute('data-close'))md.classList.remove('on')});
});
docOn('keydown',e=>{if(e.key==='Escape')ROOT.querySelectorAll('.modal.on').forEach(md=>md.classList.remove('on'))});

/* ---------- exportar imagen / PDF ---------- */
function mapSVG(map,opts){
  const ps=state,psel=selected;state=map;selected=null;render();
  const b=bbox(),clone=world.cloneNode(true);
  clone.removeAttribute('transform');
  clone.querySelectorAll('.port,.plus,.grid,#tempG').forEach(x=>x.remove());
  clone.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));clone.removeAttribute('id');
  const markers=[...$('defs').querySelectorAll('marker')].map(m=>m.outerHTML).join('');
  const size=opts.print?'preserveAspectRatio="xMidYMid meet"':`width="${b.w}" height="${b.h}"`;
  let s=`<svg xmlns="${NS}" ${size} viewBox="${b.x} ${b.y} ${b.w} ${b.h}" font-family="Segoe UI, Arial, sans-serif"><defs>${markers}</defs>${opts.bg?`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${opts.bg}"/>`:''}${clone.outerHTML}</svg>`;
  state=ps;selected=psel;render();
  if(opts.prefix)s=s.replace(/(id="|url\(#)(arr(?:Ret|Sel)?)/g,`$1${opts.prefix}$2`);
  return{s,b};
}
$('bPng').onclick=()=>{
  const {s,b}=mapSVG(state,{bg:'#F1F5F9'});
  const img=new Image();
  img.onload=()=>{const sc=2,c=document.createElement('canvas');c.width=b.w*sc;c.height=b.h*sc;const ctx=c.getContext('2d');ctx.scale(sc,sc);ctx.drawImage(img,0,0);c.toBlob(bl=>download(bl,`ITELSA_${slug(state.name)}.png`))};
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s);
};
const MM=96/25.4;
function grad(cols){
  if(cols.length===1)return cols[0];
  const st=[];cols.forEach((c,i)=>{st.push(`${c} ${(i*100/cols.length).toFixed(2)}%`,`${c} ${((i+1)*100/cols.length).toFixed(2)}%`)});
  return `linear-gradient(90deg,${st.join(',')})`;
}
const nodeGrad=n=>grad(areaKeys(n).map(k=>AREAS[k].c));
const pillHTML=k=>`<span class="ppill" style="color:${AREAS[k].c};border-color:${AREAS[k].c}">${esc(AREAS[k].n)}</span>`;
const usedAreas=map=>Object.keys(AREAS).filter(k=>map.nodes.some(n=>areaKeys(n).includes(k)));
const legendHTML=(map,cls,flow)=>`<div class="${cls}">${usedAreas(map).map(k=>`<span><i style="background:${AREAS[k].c}"></i>${esc(AREAS[k].n)}</span>`).join('')}${flow?`<span>— Flujo</span>${map.edges.some(e=>e.kind==='retorno')?'<span>- - - Retorno</span>':''}`:''}</div>`;
const nodeName=(map,id)=>{const n=map.nodes.find(x=>x.id===id);return n?(map.nodes.indexOf(n)+1)+'. '+n.title:''};
function linksHTML(n){
  return n.links.filter(l=>l.url||l.name).map(l=>{const u=normUrl(l.url);return `<div>${u?`<a href="${esc(u)}">${esc(l.name||l.url)}</a>`:esc(l.name)}${l.url?` <small>${esc(l.url)}</small>`:''}</div>`}).join('');
}
function htmlEl(h){const t=document.createElement('div');t.innerHTML=h.trim();return t.firstElementChild}

/* páginas A4 */
function newPage(root,land,head){
  const pg=document.createElement('div');pg.className='pg'+(land?' land':'');
  pg.innerHTML=`<div class="pgbody"></div><div class="pgfoot"><span></span><span></span></div>`;
  root.appendChild(pg);const body=pg.firstElementChild;if(head)body.appendChild(htmlEl(head));return body;
}
function paginate(root,o){
  const pages=[];let body=newPage(root,o.land,o.head(true));pages.push(body);
  let target=o.target?body.querySelector(o.target):body,count=0;
  o.blocks.forEach(b=>{
    const node=htmlEl(b);target.appendChild(node);count++;
    if(body.scrollHeight>body.clientHeight+1&&count>1){
      node.remove();body=newPage(root,o.land,o.head(false));pages.push(body);
      target=o.target?body.querySelector(o.target):body;target.appendChild(o.first?htmlEl(o.first(b)):node);count=1;
    }
  });
  pages.forEach((b,i)=>{const f=b.parentNode.querySelector('.pgfoot').children;f[0].textContent=o.foot;f[1].textContent=`Hoja ${i+1} de ${pages.length}`});
}
function onePage(root,land,html,foot){
  const body=newPage(root,land,html);const f=body.parentNode.querySelector('.pgfoot').children;f[0].textContent=foot;f[1].textContent='Hoja 1 de 1';
}

/* planillas A4 verticales */
function sheetPages(root,map,withCtl){
  const fecha=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
  const val=v=>v?`<div>${v}</div>`:'<span class="blank"></span>';
  const headBar=`<div class="phead"><div><div class="pbrand">ITELSA · PLANILLA DE PROCESO</div><div class="ptitle">${esc(map.name)}</div><div class="psub">${esc(map.area||'')}${map.area?' · ':''}${map.nodes.length} etapa${map.nodes.length===1?'':'s'}</div></div>
    <table class="smeta"><tr><td class="k">Fecha</td><td>${fecha}</td><td class="k">Versión</td><td></td></tr><tr><td class="k">Proyecto / cliente</td><td colspan="3"></td></tr></table></div>`;
  const head=first=>`<div>${headBar}${first?`<div class="sintro">${map.desc?`<p>${esc(map.desc)}</p>`:''}<div class="sresp"><div>Responsable del proceso<span></span></div><div>Revisó<span></span></div><div>Aprobó<span></span></div></div>${legendHTML(map,'slegend')}</div>`:''}</div>`;
  const blocks=map.nodes.map((n,i)=>{
    const outs=map.edges.filter(e=>e.from===n.id),next=map.nodes[i+1];
    const main=next&&outs.find(e=>e.to===next.id&&e.kind!=='retorno');
    const flow=outs.filter(e=>e!==main).map(e=>`<div${e.kind==='retorno'?' class="ret"':''}>${e.kind==='retorno'?'Vuelve a':'Sigue a'} ${esc(nodeName(map,e.to))}${e.label?` <small>· ${esc(e.label)}</small>`:''}</div>`).join('');
    const ins=map.edges.filter(e=>e.to===n.id&&e.kind==='retorno').map(e=>`<div class="ret">Recibe retorno de ${esc(nodeName(map,e.from))}${e.label?` <small>· ${esc(e.label)}</small>`:''}</div>`).join('');
    const ent=n.entregables.split('\n').map(x=>x.trim()).filter(Boolean);
    const links=linksHTML(n);
    const prev=map.nodes[i-1],pe=prev&&map.edges.find(e=>e.from===prev.id&&e.to===n.id&&e.kind!=='retorno');
    const arw=i?`<div class="sarw">${pe?`<span class="ln"></span><span class="hd"></span>${pe.label?`<span class="lb">${esc(pe.label)}</span>`:''}`:''}</div>`:'';
    return `<div class="srow"><div class="sl">${arw}<div class="scard" style="background:${nodeGrad(n)}"><div><span class="sn" style="background:${nodeGrad(n)}">${i+1}</span><div class="st">${esc(n.title)}</div></div></div></div>
      <div class="${i?'sgap':''}"><div class="sficha"><div class="sgrid">
        <div class="sf"><span class="k">Áreas</span>${areaKeys(n).map(pillHTML).join('')}${n.area?`<div>${esc(n.area)}</div>`:''}</div>
        <div class="sf"><span class="k">Responsable</span>${val(esc(n.resp))}</div>
        <div class="sf"><span class="k">Plazo estimado</span>${val(esc(n.dur))}</div>
        <div class="sf full"><span class="k">Descripción</span>${val(esc(n.desc))}</div>
        <div class="sf ${links?'two':'full'}"><span class="k">Entregables</span>${ent.length?`<ul>${ent.map(x=>`<li><span class="bx"></span>${esc(x)}</li>`).join('')}</ul>`:'<span class="blank"></span>'}</div>
        ${links?`<div class="sf"><span class="k">Enlaces</span>${links}</div>`:''}
        ${flow||ins?`<div class="sf full"><span class="k">Conexiones</span>${flow}${ins}</div>`:''}
      </div>${withCtl?`<div class="sctl"><div>Inicio<span></span></div><div>Fin<span></span></div><div>Firma / aclaración<span></span></div></div>`:''}</div></div></div>`;
  });
  paginate(root,{land:false,head,blocks,foot:'ITELSA · Planilla de proceso · '+map.name});
}

/* diagrama A4 horizontal */
function svgToPNG(s,w,h){
  return new Promise(res=>{const img=new Image();img.onload=()=>{const sc=3,c=document.createElement('canvas');c.width=w*sc;c.height=h*sc;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.scale(sc,sc);x.drawImage(img,0,0);res(c.toDataURL('image/png'))};img.onerror=()=>res('');img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s)});
}
async function diagramPages(root,map,withDetail){
  const fecha=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'long',year:'numeric'});
  const sub=(map.area?map.area+' · ':'')+'Mapa de procesos y flujos de trabajo';
  const head=title=>`<div class="phead"><div><div class="pbrand">ITELSA</div><div class="ptitle">${esc(title)}</div><div class="psub">${esc(sub)}</div></div><div class="pdate">${fecha}<br>${map.nodes.length} etapa${map.nodes.length===1?'':'s'}</div></div>`;
  const {s,b}=mapSVG(map,{bg:'#ffffff'});
  const png=await svgToPNG(s,b.w,b.h);
  onePage(root,true,`<div>${head(map.name)}${map.desc?`<p class="pdesc">${esc(map.desc)}</p>`:''}<div class="pdiag"><img src="${png}"></div>${legendHTML(map,'plegend',true)}</div>`,'ITELSA · Mapa de procesos · '+map.name);
  if(!withDetail||!map.nodes.length)return;
  const rows=map.nodes.map((n,i)=>{
    const outs=map.edges.filter(e=>e.from===n.id).map(e=>esc(nodeName(map,e.to))+(e.label||e.kind==='retorno'?` <small>${esc(e.label)}${e.kind==='retorno'?' (retorno)':''}</small>`:'')).join('<br>');
    const who=[areaKeys(n).map(pillHTML).join(''),n.area&&`<b>${esc(n.area)}</b>`,n.resp&&esc(n.resp),n.dur&&`Plazo: ${esc(n.dur)}`].filter(Boolean).join('<br>');
    return `<table><tbody><tr><td><span class="pn" style="background:${nodeGrad(n)}">${i+1}</span></td><td><b>${esc(n.title)}</b></td><td>${who}</td><td>${esc(n.desc)}</td><td>${esc(n.entregables)}</td><td>${outs}</td><td>${linksHTML(n)}</td></tr></tbody></table>`;
  }).map(t=>t.replace(/^<table><tbody>|<\/tbody><\/table>$/g,''));
  const thead=`<colgroup><col style="width:8mm"><col style="width:34mm"><col style="width:38mm"><col><col style="width:42mm"><col style="width:38mm"><col style="width:44mm"></colgroup><thead><tr><th>#</th><th>Etapa</th><th>Áreas / responsable</th><th>Descripción</th><th>Entregables</th><th>Sigue hacia</th><th>Enlaces</th></tr></thead>`;
  const trs=rows.map(r=>{const t=document.createElement('tbody');t.innerHTML=r;return t.firstElementChild.outerHTML});
  paginateRows(root,{land:true,head:()=>`<div>${head('Ficha de etapas · '+map.name)}<table class="ptable">${thead}<tbody></tbody></table></div>`,rows:trs,foot:'ITELSA · Ficha de etapas · '+map.name});
}
function paginateRows(root,o){
  const pages=[];let body=newPage(root,o.land,o.head());pages.push(body);let tb=body.querySelector('tbody'),count=0;
  o.rows.forEach(r=>{
    const t=document.createElement('tbody');t.innerHTML=r;const tr=t.firstElementChild;tb.appendChild(tr);count++;
    if(body.scrollHeight>body.clientHeight+1&&count>1){tr.remove();body=newPage(root,o.land,o.head());pages.push(body);tb=body.querySelector('tbody');tb.appendChild(tr);count=1}
  });
  pages.forEach((b,i)=>{const f=b.parentNode.querySelector('.pgfoot').children;f[0].textContent=o.foot;f[1].textContent=`Hoja ${i+1} de ${pages.length}`});
}

/* mapa grande en varias hojas A4 horizontales */
const LAYOUTS={'2':[2,1],'3':[3,1],'4':[2,2],'6':[3,2],'8':[4,2],'9':[3,3],'12':[4,3]};
function loadImg(src){return new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src})}
async function posterPages(root,map,cols,rows,guide){
  const CW=281,CH=194,OV=12,DPMM=7;
  const totW=cols*CW-(cols-1)*OV,totH=rows*CH-(rows-1)*OV;
  const {s,b}=mapSVG(map,{});
  const tH=90,vb={x:b.x,y:b.y-tH,w:b.w,h:b.h+tH};
  const k=Math.min(totW/vb.w,totH/vb.h);
  const pvb={x:vb.x-(totW-vb.w*k)/2/k,y:vb.y-(totH-vb.h*k)/2/k,w:totW/k,h:totH/k};
  const Wpx=Math.round(totW*DPMM),Hpx=Math.round(totH*DPMM);
  let lx=vb.x+12;
  const leg=usedAreas(map).map(key=>{const a=AREAS[key],g=`<circle cx="${lx+6}" cy="${b.y-22}" r="6" fill="${a.c}"/><text x="${lx+17}" y="${b.y-17.5}" font-size="13" fill="#6B7280">${esc(a.n)}</text>`;lx+=a.n.length*8+36;return g}).join('');
  const title=`<text x="${vb.x+12}" y="${b.y-58}" font-size="30" font-weight="700" fill="#021530">${esc(map.name)}</text><text x="${vb.x+12}" y="${b.y-82}" font-size="12" font-weight="700" letter-spacing="2" fill="#021530">ITELSA${map.area?' · '+esc(map.area.toUpperCase()):''}</text>${leg}`;
  const big=s.replace(/^<svg[^>]*>/,`<svg xmlns="${NS}" width="${Wpx}" height="${Hpx}" viewBox="${pvb.x} ${pvb.y} ${pvb.w} ${pvb.h}" font-family="Segoe UI, Arial, sans-serif"><rect x="${pvb.x}" y="${pvb.y}" width="${pvb.w}" height="${pvb.h}" fill="#ffffff"/>`).replace('</defs>','</defs>'+title);
  const img=await loadImg('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(big));
  if(!img)throw new Error('No se pudo dibujar el mapa');
  const lab=(r,c)=>String.fromCharCode(65+r)+(c+1);
  if(guide){
    const th=document.createElement('canvas'),ts=Math.min(1,1800/Wpx);th.width=Wpx*ts;th.height=Hpx*ts;th.getContext('2d').drawImage(img,0,0,th.width,th.height);
    const boxW=273,boxH=128,gk=Math.min(boxW/totW,boxH/totH),gw=totW*gk,gh=totH*gk;
    let cells='';
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
      cells+=`<div class="gcell" style="left:${c*(CW-OV)*gk}mm;top:${r*(CH-OV)*gk}mm;width:${CW*gk}mm;height:${CH*gk}mm"><span>${lab(r,c)}</span></div>`;
    }
    onePage(root,true,`<div><div class="phead"><div><div class="pbrand">ITELSA · GUÍA DE ARMADO</div><div class="ptitle">${esc(map.name)}</div><div class="psub">${cols*rows} hojas A4 horizontales (${cols} × ${rows}) · tamaño final aprox. ${Math.round(totW/10)} × ${Math.round(totH/10)} cm</div></div></div>
      <div class="gwrap" style="width:${gw}mm;height:${gh}mm"><img src="${th.toDataURL('image/png')}" style="width:100%;height:100%">${cells}</div>
      <ol class="gsteps"><li>Imprimí todas las hojas al 100% (tamaño real, sin "ajustar a la página").</li><li>Ordenalas según la grilla: las letras son las filas y los números las columnas.</li><li>En cada hoja con franja sombreada, recortá el margen blanco por la línea punteada.</li><li>Apoyá la franja sombreada sobre la hoja anterior (a la izquierda o arriba) hasta que el dibujo coincida, y pegá por detrás.</li></ol></div>`,'ITELSA · Guía de armado · '+map.name);
  }
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const cv=document.createElement('canvas');cv.width=CW*DPMM;cv.height=CH*DPMM;const x=cv.getContext('2d');
    x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);
    x.drawImage(img,c*(CW-OV)*DPMM,r*(CH-OV)*DPMM,CW*DPMM,CH*DPMM,0,0,CW*DPMM,CH*DPMM);
    const pg=document.createElement('div');pg.className='pg land poster';
    pg.innerHTML=`<div class="ptl">ITELSA · ${esc(map.name)} · fila ${String.fromCharCode(65+r)}, columna ${c+1} · ${cols} × ${rows} hojas</div>
      <img class="ptile" src="${cv.toDataURL('image/png')}">
      ${c>0?`<div class="ovl v" style="width:${OV}mm"><span>superponer sobre ${lab(r,c-1)}</span></div>`:''}
      ${r>0?`<div class="ovl h" style="height:${OV}mm"><span>superponer sobre ${lab(r-1,c)}</span></div>`:''}
      ${c>0?'<div class="cut v"></div>':''}${r>0?'<div class="cut h"></div>':''}
      <div class="plab">${lab(r,c)}</div>`;
    root.appendChild(pg);
  }
}

/* armado, descarga e impresión */
let prevTitle=document.title;
async function buildPrint(maps,fmt,withDetail,withCtl,poster){
  const root=$('printArea');root.innerHTML='';root.className='render';
  try{await document.fonts.ready}catch(e){}
  for(const m of maps){
    if(fmt==='sheet')sheetPages(root,m,withCtl);
    else if(fmt==='poster')await posterPages(root,m,poster.cols,poster.rows,poster.guide);
    else await diagramPages(root,m,withDetail);
  }
  await Promise.all([...root.querySelectorAll('img')].map(i=>i.complete?0:new Promise(r=>{i.onload=i.onerror=r})));
  return root;
}
function clearPrint(){const r=$('printArea');r.innerHTML='';r.className=''}
function loadScript(src){return new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s)})}
async function loadLibs(){
  if(!window.html2canvas)await loadScript('/vendor/html2canvas-1.4.1.min.js');
  if(!(window.jspdf&&window.jspdf.jsPDF))await loadScript('/vendor/jspdf-2.5.1.umd.min.js');
}
function busy(msg){$('busyMsg').textContent=msg;$('busy').classList.toggle('on',!!msg)}
function pdfName(maps,fmt){
  const base=fmt==='sheet'?'Planilla':fmt==='poster'?'Mapa_grande':'Mapa';
  return maps.length===1?`ITELSA_${base}_${slug(maps[0].name)}.pdf`:`ITELSA_${base}s_procesos_${today()}.pdf`;
}
async function downloadPDF(maps,fmt,withDetail,withCtl,poster){
  busy('Preparando el PDF…');
  try{await loadLibs()}catch(e){
    busy('');alert('No se pudo cargar el generador de PDF. Se abre la ventana de impresión: elegí "Guardar como PDF".');
    return printNow(maps,fmt,withDetail,withCtl,poster);
  }
  try{
    const root=await buildPrint(maps,fmt,withDetail,withCtl,poster);
    const pgs=[...root.querySelectorAll('.pg')];const {jsPDF}=window.jspdf;let pdf=null;
    for(let i=0;i<pgs.length;i++){
      busy(`Generando hoja ${i+1} de ${pgs.length}…`);
      const pg=pgs[i],land=pg.classList.contains('land'),w=land?297:210,h=land?210:297;
      const canvas=await html2canvas(pg,{scale:2.2,backgroundColor:'#ffffff',logging:false,scrollX:0,scrollY:-window.scrollY});
      if(!pdf)pdf=new jsPDF({orientation:land?'l':'p',unit:'mm',format:'a4',compress:true});else pdf.addPage('a4',land?'l':'p');
      pdf.addImage(canvas.toDataURL('image/jpeg',0.93),'JPEG',0,0,w,h,undefined,'FAST');
      const r=pg.getBoundingClientRect();
      pg.querySelectorAll('a[href]').forEach(a=>{const q=a.getBoundingClientRect();if(q.width)pdf.link((q.left-r.left)/MM,(q.top-r.top)/MM,q.width/MM,q.height/MM,{url:a.href})});
    }
    pdf.save(pdfName(maps,fmt));
  }catch(e){console.error(e);alert('No se pudo generar el PDF. Probá con "Imprimir" y elegí "Guardar como PDF".')}
  finally{clearPrint();busy('')}
}
async function printNow(maps,fmt,withDetail,withCtl,poster){
  await buildPrint(maps,fmt,withDetail,withCtl,poster);
  prevTitle=document.title;document.title=pdfName(maps,fmt).replace(/\.pdf$/,'');
  startPrint();setTimeout(()=>window.print(),80);
}
function pdfOptions(){
  return[ROOT.querySelector('input[name=pScope]:checked').value==='all'?doc.maps:[state],ROOT.querySelector('input[name=pFmt]:checked').value,$('pDet').checked,$('pCtl').checked,
    (([c,r])=>({cols:c,rows:r,guide:$('pGuide').checked}))(LAYOUTS[$('pTiles').value])];
}
$('bPdf').onclick=()=>{
  $('pCurName').textContent=state.name;
  $('pAllCount').textContent=doc.maps.length+(doc.maps.length===1?' mapa':' mapas, uno detrás del otro');
  syncPdfOpts();$('mPdf').classList.add('on');
};
function syncPdfOpts(){
  const f=ROOT.querySelector('input[name=pFmt]:checked').value;
  $('optDet').style.display=f==='diag'?'':'none';
  $('optCtl').style.display=f==='sheet'?'':'none';
  $('optPoster').style.display=f==='poster'?'':'none';
}
ROOT.querySelectorAll('input[name=pFmt]').forEach(r=>r.addEventListener('change',syncPdfOpts));
$('pGo').onclick=()=>{const o=pdfOptions();$('mPdf').classList.remove('on');downloadPDF(...o)};
$('pPrint').onclick=()=>{const o=pdfOptions();$('mPdf').classList.remove('on');printNow(...o)};
winOn('afterprint',()=>{clearPrint();endPrint();document.title=prevTitle});

$('aOk').onclick=saveArea;$('aDel').onclick=deleteArea;
$('aColor').addEventListener('input',markSw);
$('aName').addEventListener('keydown',e=>{if(e.key==='Enter')saveArea()});

/* ---------- inicio ---------- */
doc=load();
state=doc.maps.find(m=>m.id===doc.active)||doc.maps[0];
refreshLegend();refreshMapSel();render();renderPanel();
requestAnimationFrame(fit);
$('status').textContent=opts.initialStatus||'Guardado automático activo';

return {
  destroy(){
    if(dirty&&!blocked)flushSave();
    destroyed=true;clearTimeout(saveT);
    listeners.forEach(([t,ev,fn,o])=>t.removeEventListener(ev,fn,o));
    endPrint();styleEl.remove();printEl.remove();ROOT.innerHTML='';
  }
};
}
