/**
 * tests/ui-smoke.js - dev only, no dependencies:  node tests/ui-smoke.js [chart]
 *
 * Runs js/ui/*.js and js/ui-kit.js against a tiny fake DOM, clicks every
 * button, changes every input and switches every theme mode. Exits 1 on
 * any error. `chart` adds a fake Chart.js to exercise the chart wrapper.
 */
const vm=require('vm'),fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..');
let timers=[],rafs=[];
class Node_{constructor(){this.childNodes=[];this.parentNode=null;this.listeners={}}
 get children(){return this.childNodes.filter(n=>n.nodeType===1)}
 get firstChild(){return this.childNodes[0]||null} get lastChild(){return this.childNodes[this.childNodes.length-1]||null}
 appendChild(n){if(n.parentNode)n.parentNode.removeChild(n);n.parentNode=this;this.childNodes.push(n);return n}
 removeChild(n){const i=this.childNodes.indexOf(n);if(i<0)throw new Error('removeChild: not a child');this.childNodes.splice(i,1);n.parentNode=null;return n}
 contains(n){while(n){if(n===this)return true;n=n.parentNode}return false}
 get isConnected(){let n=this;while(n.parentNode)n=n.parentNode;return n===doc}
 addEventListener(t,f){(this.listeners[t]=this.listeners[t]||[]).push(f)} removeEventListener(){}
 dispatch(t,ev){ev=Object.assign({type:t,target:this,preventDefault(){},stopPropagation(){}},ev||{});let n=this;while(n){(n.listeners[t]||[]).forEach(f=>f.call(n,ev));n=n.parentNode}}
 get textContent(){return this.childNodes.map(c=>c.textContent).join('')} set textContent(v){this.childNodes.forEach(c=>c.parentNode=null);this.childNodes=[];if(v!=='')this.appendChild(new Text_(String(v)))}
}
class Text_ extends Node_{constructor(t){super();this.nodeType=3;this.data=t} get textContent(){return this.data}}
function matches(elm,sel){return sel.split(',').some(s=>{s=s.trim();const parts=s.split(/\s+/);const last=parts[parts.length-1];return simple(elm,last)})}
function simple(e,s){if(e.nodeType!==1)return false;const m=s.match(/^([a-z0-9-]*)((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/i);if(!m)return false;if(m[1]&&e.tagName.toLowerCase()!==m[1].toLowerCase())return false;const cls=(m[2]||'').split('.').filter(Boolean);if(!cls.every(c=>e.classList.contains(c)))return false;return true}
class El extends Node_{constructor(tag){super();this.nodeType=1;this.tagName=tag.toUpperCase();this.attrs={};this.style={setProperty(k,v){this[k]=v}};const self=this;
 this.classList={add:(...c)=>{const s=self._cls();c.forEach(x=>s.add(x));self._set(s)},remove:(...c)=>{const s=self._cls();c.forEach(x=>s.delete(x));self._set(s)},toggle:(c,f)=>{const s=self._cls();const on=f===undefined?!s.has(c):f;on?s.add(c):s.delete(c);self._set(s);return on},contains:c=>self._cls().has(c)};
 this.dataset=new Proxy({}, {set:(o,k,v)=>{self.attrs['data-'+k.replace(/[A-Z]/g,x=>'-'+x.toLowerCase())]=String(v);return true},get:(o,k)=>self.attrs['data-'+String(k).replace(/[A-Z]/g,x=>'-'+x.toLowerCase())]});
 this.value='';this.checked=false;this.disabled=false;}
 _cls(){return new Set((this.attrs['class']||'').split(/\s+/).filter(Boolean))} _set(s){this.attrs['class']=[...s].join(' ')}
 get className(){return this.attrs['class']||''} set className(v){this.attrs['class']=v}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==='value')this.value=String(v);if(k==='checked')this.checked=true} getAttribute(k){return k in this.attrs?this.attrs[k]:null} removeAttribute(k){delete this.attrs[k]} hasAttribute(k){return k in this.attrs}
 set innerHTML(v){this._html=v;this.childNodes=[]} get innerHTML(){return this._html||''}
 querySelectorAll(sel){const out=[];const walk=n=>n.children.forEach(c=>{if(matches(c,sel))out.push(c);walk(c)});walk(this);return out}
 querySelector(sel){return this.querySelectorAll(sel)[0]||null}
 closest(sel){let n=this;while(n&&n.nodeType===1){if(matches(n,sel))return n;n=n.parentNode}return null}
 focus(){doc.activeElement=this} getBoundingClientRect(){return{left:0,top:0,right:10,bottom:10,width:10,height:10}}
 get offsetWidth(){return 50} get offsetHeight(){return 20} get offsetLeft(){return 5}
 showModal(){this.open=true} close(){this.open=false} click(){this.dispatch('click')}
 get hidden(){return 'hidden' in this.attrs} set hidden(v){v?this.attrs.hidden='':delete this.attrs.hidden}
}
const doc=new El('#document');doc.nodeType=9;
doc.documentElement=doc.appendChild(new El('html'));doc.body=doc.documentElement.appendChild(new El('body'));
doc.createElement=t=>new El(t);doc.createElementNS=(ns,t)=>new El(t);doc.createTextNode=t=>new Text_(t);
doc.getElementById=id=>{let r=null;const walk=n=>n.children.forEach(c=>{if(!r&&c.attrs.id===id)r=c;walk(c)});walk(doc);return r};
['kitBar','kitRoot','toasts','dialogHost'].forEach(id=>{const e=new El('div');e.setAttribute('id',id);doc.body.appendChild(e)});
const store={};
const win={document:doc,console,Math,JSON,Date,Intl,Object,Array,String,Number,Promise,Proxy,Set,parseFloat,isFinite,
 matchMedia:()=>({matches:false}),IntersectionObserver:class{observe(){}unobserve(){}},ResizeObserver:class{observe(){}},
 requestAnimationFrame:f=>rafs.push(f),setTimeout:(f,ms)=>{timers.push(f);return timers.length},clearTimeout(){},setInterval:(f)=>{win._tick=f;return 1},
 getComputedStyle:()=>({color:'rgb(10, 20, 30)',getPropertyValue:()=>' x '}),localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v},innerWidth:1920,innerHeight:1080,location:{search:''}};
win.window=win;
let charts=0,destroyed=0;
if(process.argv[2]==='chart'){win.Chart=function(canvas,cfg){charts++;this.cfg=cfg;
  const fakeCtx={createLinearGradient:()=>({addColorStop(){}})};
  const chartObj={chartArea:{left:0,right:100,top:0,bottom:100},ctx:fakeCtx,canvas,scales:{y:{getPixelForValue:()=>50}},getDatasetMeta:()=>({data:[{getProps:()=>({y:1})}]})};
  cfg.data.datasets.forEach(d=>['backgroundColor','hoverBackgroundColor'].forEach(k=>{if(typeof d[k]==='function'){d[k]({chart:chartObj});d[k]({chart:{chartArea:null}})}}));
  const ext=cfg.options.plugins.tooltip.external;
  ext({chart:chartObj,tooltip:{opacity:1,caretX:5,caretY:5,title:['t'],dataPoints:[{dataset:cfg.data.datasets[0],dataIndex:0,raw:3,formattedValue:'3',label:'a'}]}});
  ext({chart:chartObj,tooltip:{opacity:0}});
  if(cfg.options.onClick)cfg.options.onClick({},[{index:0,datasetIndex:0}],this);
  if(cfg.options.onHover)cfg.options.onHover({},[]);
  const a=cfg.options.animations;if(a){a.y.from({index:1,chart:chartObj,datasetIndex:0});a.x.delay({type:'data',index:2})}
  this.destroy=()=>destroyed++;};}const ctx=vm.createContext(win);
['core','components','hourglass','roll','heatmap','overlays','charts'].forEach(f=>vm.runInContext(fs.readFileSync(path.join(ROOT,'js/ui/'+f+'.js'),'utf8'),ctx,{filename:'ui/'+f+'.js'}));
vm.runInContext(fs.readFileSync(path.join(ROOT,'js/ui-kit.js'),'utf8'),ctx,{filename:'ui-kit.js'});
function flush(){for(let i=0;i<5;i++){const r=rafs;rafs=[];r.forEach(f=>f(16*i));const t=timers;timers=[];t.forEach(f=>f())}}
flush();win._tick();flush();
const root=doc.getElementById('kitRoot');
console.log('sections',root.querySelectorAll('section').length,'hourglasses',root.querySelectorAll('svg').length);
// click every button in the kit (not links), exercising dialogs/toasts/menu
let clicked=0,errs=0;
for(const b of root.querySelectorAll('button')){try{b.dispatch('click');clicked++;flush();}catch(e){errs++;console.log('ERR',b.textContent,e.stack.split('\n').slice(0,3).join(' | '))}}
// resolve dialogs by clicking their buttons
for(const b of doc.getElementById('dialogHost').querySelectorAll('button')){try{b.dispatch('click');flush()}catch(e){errs++;console.log('ERR dlg',e.message)}}
// change every radio + range + checkbox
for(const i of root.querySelectorAll('input')){try{i.checked=true;i.value='12';i.dispatch('change');i.dispatch('input');flush()}catch(e){errs++;console.log('ERR input',e.message)}}
// switch theme modes via kit bar radios
for(const i of doc.getElementById('kitBar').querySelectorAll('input')){try{i.checked=true;i.dispatch('change');flush();win._tick()}catch(e){errs++;console.log('ERR mode',e.stack)}}
console.log('charts built',charts,'destroyed',destroyed);if(errs)process.exitCode=1;console.log('clicked',clicked,'errors',errs,'toasts',doc.getElementById('toasts').children.length,'mode',store['abf.kit.mode']);
// hourglass API
const ui=win.ABF.ui;const hg=ui.hourglass(50,'ok',{condition:'freezer'});hg.set({condition:'room'});hg.thaw();hg.set({pct:0,status:{status:'blocked',expired:true}});flush();
console.log('hg class',hg.node.getAttribute('class'),'|',hg.node.getAttribute('aria-label'));
const t=ui.tabs([{key:'a',label:'A'},{key:'b',label:'B'}],()=>{});flush();console.log('tabs active',t.node.querySelector('.tab-btn.active').textContent);
// Home doors render with no store: seven links, icon + title + one line, no counts
vm.runInContext(fs.readFileSync(path.join(ROOT,'js/views/home.js'),'utf8'),ctx,{filename:'views/home.js'});
const homeMain=doc.createElement('main');
win.ABF.views.home.render(homeMain);flush();
const cards=homeMain.querySelectorAll('.home-card');
console.log('home doors',cards.length);
if(cards.length!==win.ABF.views.home.doors.length||cards.length!==7)process.exitCode=1;
for(const c of cards){
  try{
    const href=c.getAttribute('href');
    if(!href||href.slice(0,2)!=='#/')throw new Error('door without a page: '+c.textContent.slice(0,30));
    if(!c.querySelector('.home-tx'))throw new Error('door without text: '+href);
    if(/\d+ (active|pair|lot)/.test(c.textContent))throw new Error('door carries counts: '+href);
  }catch(e){errs++;console.log('ERR home',e.message)}
}
if(errs)process.exitCode=1;
