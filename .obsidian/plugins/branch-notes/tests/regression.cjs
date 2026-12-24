// New Juggl regression suite. Run with Node 20+ using node tests/regression.cjs.
// Uses in-memory sample notes, a mock Obsidian API and a minimal DOM.
// Covers controller behavior, data migration and graph invariants. It does not
// replace native desktop, visual, math typesetting or device checks.
"use strict";
// In-process fixture for host-adapter and controller tests. No browser, real DOM or CSS.
const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
let doc;
class Fake {
 constructor(tag){
   this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.style={setProperty(){}};
   this.nodeType=1;this.value='';this.text="";this.ownerDocument=doc;this.className="";
   const self=this;
   this.classList={contains:x=>self.className.split(" ").includes(x),add:(...a)=>self.className+=" "+a.join(" "),
      remove:(...a)=>self.className=self.className.split(" ").filter(x=>!a.includes(x)).join(" "),
      toggle:(x,val)=>val?self.classList.add(x):self.classList.remove(x)};
 }
 set textContent(s){this.text=s;this.children=[];}
 get textContent(){return this.text+this.children.map(x=>x.textContent).join("");}
 append(...a){for(let n of a){if(typeof n==="string"){let t=new Fake("#text");t.nodeType=3;t.textContent=n;n=t;}n.parent=this;this.children.push(n);}}
 insertBefore(n,b){n.parent=this;this.children.splice(this.children.indexOf(b),0,n);}
 replaceChildren(...a){this.text="";this.children=[];this.append(...a);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 get firstElementChild(){return this.children[0];}
 get lastChild(){return this.children.at(-1);}
 get nextSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1];}
 get clientWidth(){return this.classList.contains("bn-mini")?148:960;}
 get clientHeight(){return this.classList.contains("bn-mini")?90:680;}
 getBoundingClientRect(){return {x:0,y:0,left:0,right:960,top:0,bottom:680,width:960,height:680};}
 getContext(){return new Proxy({},{get:(t,k)=>t[k]||(()=>{})});}
 get isConnected(){return true;}
 addEventListener(k,f){this["event:"+k]=f;}
 setAttribute(k,v){this.attrs[k]=String(v);}
 hasAttribute(k){return Object.hasOwn(this.attrs,k);}
 removeAttribute(k){delete this.attrs[k];}
 matches(css){return css.split(",").some(c=>c[0]==="."?this.classList.contains(c.slice(1)):this.tag===c);}
 closest(css){return this.matches(css)?this:this.parent?.closest(css);}
 querySelectorAll(css){return this.children.flatMap(n=>[...(n.matches(css)?[n]:[]),...n.querySelectorAll(css)]);}
 querySelector(css){return this.querySelectorAll(css)[0];}
 contains(n){for(;n;n=n.parent) if(n===this)return true;return false;}
 setPointerCapture(){} hasPointerCapture(){return false;} focus(){} select(){} click(){this.onclick?.({});}
}
const tree=new Fake("body"),ids={};
doc={createElement:t=>new Fake(t),createElementNS:(ns,t)=>new Fake(t),querySelector:s=>tree.querySelector(s),
 getElementById:s=>ids[s],createDocumentFragment:()=>new Fake("fragment"),elementFromPoint:()=>null};
for(const key of ["report","graph","second","modals"]){ids[key]=new Fake("div");tree.append(ids[key]);}
const deps={console,document:doc,HTMLElement:Fake,setTimeout,clearTimeout,requestAnimationFrame:f=>setTimeout(f,2),
  cancelAnimationFrame:clearTimeout,devicePixelRatio:1,ResizeObserver:class{observe(){}disconnect(){}},
  getComputedStyle:()=>({getPropertyValue:k=>"#abcdef"}),notes:{"Logic": ["Types of Logic", "Constituent parts", "Object of study"], "Types of Logic": ["Deductive logic", "Inductive logic"], "Constituent parts": ["Connectives", "Grouping symbols", "Negation", "Mathematical symbols"], "Object of study": ["Arguments", "Connectives"], "Connectives": ["Conjunction", "Disjunction", "Logic"], "Grouping symbols": ["Missing"], "Mathematical symbols": ["Set", "Union", "Intersection", "Membership", "Proof"], "Deductive logic": ["Proof"], "Arguments": [], "Reference": [], "Inductive logic": [], "Negation": [], "Conjunction": [], "Disjunction": [], "Set": [], "Union": [], "Intersection": [], "Membership": [], "Proof": []}};
deps.window=deps;
const ctx=vm.createContext(deps);

const program=fs.readFileSync(process.argv[2]||path.resolve(__dirname,'..','main.js'),'utf8');
const inject=(code,filename)=>vm.runInContext(code,ctx,{filename});
const host=String.raw`
const module={exports:{}};
window.onerror=(msg,src,line,col,e)=>{document.getElementById("report").textContent+="ERROR "+msg+" line "+line+"\n";};
const OMock=(()=>{
 const records=new Map();
 class TFile {constructor(name){this.path=name+".md";this.extension="md";this.basename=name;}}
 for(const name of Object.keys(notes)) records.set(name+".md",new TFile(name));
 const files=[...records.values()];
 const events={on:(name,fn)=>({name,fn})};
 const modalParent=document.getElementById("modals");
 const opened=[];let picker,modal;
 const workspace={...events,onLayoutReady:fn=>fn(),requestSaveLayout(){},getLeafById:id=>workspace.reader,
  createLeafBySplit:leaf=>{
    const group={type:"tabs",children:[]};leaf.parent.parent.children.push(group);
    const rd={id:"reader",parent:group,getViewState:()=>({type:"markdown"}),view:{containerEl:{isShown:()=>true}},openFile:async(f,opts)=>{
      if(opts.state.mode!=="preview")throw Error("Not in preview");
      opened.push(f.path);
    }};
    group.children.push(rd);workspace.reader=rd;return rd;
  }};
 const app={workspace,vault:{...events,getMarkdownFiles:()=>files,getAbstractFileByPath:p=>records.get(p),cachedRead:async f=>"# "+f.basename+"\nPreview of this sample note."},
 metadataCache:{...events,resolvedLinks:{"Logic.md":{"Reference.md":1}},unresolvedLinks:{},
 getFileCache:f=>({frontmatter:{down:notes[f.basename].map(k=>"[["+k+"]]"),aliases:f.basename==="Inductive logic"?["Induction"]:[],"graph-label":f.basename==="Proof"?"$P \\to Q$":""}}),
 getFirstLinkpathDest:s=>records.get(s+".md")}};
 const leaf={getContainer:()=>({win:window}),parent:{type:"tabs",parent:{direction:"vertical",children:[]}},box:document.getElementById("graph")};
 leaf.parent.parent.children.push(leaf.parent);workspace.activeLeaf=leaf;
 const leaf2={...leaf,box:document.getElementById("second")};
 class Plugin {
   register(){} registerEvent(e){(this.handlers??={})[e.name]=e.fn;} addRibbonIcon(){} addCommand(){}
   registerView(t,fn){this.factory=fn;}
   async loadData(){return {root:"Logic.md",expanded:[["Logic.md",3]]};}
   async saveData(s){this.saved=s;}
 }
 class ItemView {
   constructor(leaf){this.leaf=leaf;this.app=app;this.contentEl=leaf.box;}
   registerEvent(){} async setState(){}
 }
 class FuzzySuggestModal{setPlaceholder(){} open(){picker=this;}}
 class Modal{
   constructor(){this.contentEl=document.createElement("div");}
   open(){modalParent.append(this.contentEl);this.onOpen();modal=this;}
   close(){this.onClose();this.contentEl.remove();modal=null;}
 }
 return {app,leaf,leaf2,opened,Plugin,TFile,ItemView,FuzzySuggestModal,Modal,Platform:{isMobile:false},
    Scope:class{register(){}},Notice:class{},Menu:class{addItem(){}showAtPosition(){}},get picker(){return picker;},dismiss(){modal?.close();}};
})();
window.testApi=OMock;
const require=name=>OMock;
HTMLElement.prototype.onWindowMigrated=function(){return ()=>{};};

`;
const cases=String.raw`
const out=document.getElementById("report");
const report=msg=>{out.textContent+=msg+"\n";};
const check=(ok,label)=>{if(!ok)throw new Error(label);report("PASS "+label);};
const delay=n=>new Promise(r=>setTimeout(r,n));
const O=window.testApi;
async function run(){
 const p=new module.exports();p.app=O.app;p.manifest={name:"New Juggl",version:"1.5.1"};
 // A metadata refresh can discard cards and queue another draw between frames.
 // Keep the assertions strict, but wait for every open pane to finish drawing.
 const frame=async()=>{
   for(let i=0;i<12;i++){
     await new Promise(resolve=>requestAnimationFrame(resolve));
     if(i>=1 && ![...p.views].some(v=>v.tree?.frame)) return;
   }
   throw new Error("Graph redraw did not settle");
 };
 await p.onload();
 const view=p.factory(O.leaf);
 await view.onOpen();await frame();
 const t=view.tree;
 const list=()=>[...t.view.nodes.values()];
 const name=s=>list().find(v=>v.note.title===s);
 const btn=(selector)=>t.container.querySelector(selector);
 check(!!btn(".bn-dot")&&t.cards.size===4,"Draw 4 visible cards");
 check(list()[1].note.title==="Types of Logic","Down order before alphabetic");
 const [r,a,b,c]=list().map(v=>v.id);
 t.pref("order","alpha");check(list()[1].id===b,"Alphabetic");
 t.history(false);check(list()[1].id===a,"Undo");t.history(true);check(list()[1].id===b,"Redo");t.history(false);
 t.activateNode(a,false);await view.reading;const first=view.readerId;
 t.activateNode(b,false);await view.reading;check(first && view.readerId===first && O.opened.join("|")==="Types of Logic.md|Constituent parts.md","Reuse side reader");
 t.setSelection([a,b,c]);t.command("e");await frame();
 check(list().length===12,"Group expand");
 check(list().filter(v=>v.note.title==="Connectives").length===2,"Shared occurrences");
 const connect=name("Connectives");t.expand([connect.id],2,true);
 check(list().filter(v=>v.cycle).length===1,"Cycle is terminal");
 const loop=list().find(v=>v.cycle);t.activateNode(loop.id,false);check(t.selected.has(r),"Return to ancestor");
 t.reveal(b);await frame();
 const before=JSON.stringify(t.snapshot());
 t.focus(b);await frame();check(!t.view.nodes.has(a)&&!list().some(v=>v.cycle),"Focus note");
 t.exit();check(JSON.stringify(t.snapshot())===before,"Focus restores exact state");
 t.focus(b,true);check(list().some(v=>v.cycle),"Branch focus retains descendants");t.escape();
 t.command("h",[a]);check(!name("Inductive logic"),"Hide connected descendants");t.history(false);
 t.command("p",[a,b]);t.tidy();check(t.pinned.size===2,"Pin and arrange");t.history(false);t.history(false);
 t.switchMode("network");await frame();check(t.view.nodes.has("Reference.md"),"Network includes body links");
 t.switchMode("map");await frame();check(!t.view.nodes.has("Reference.md")&&t.view.nodes.has(connect.id),"Independent map restore");
 t.select("Connectives.md");t.travel(-1);check(t.state.root===r,"Back");t.travel(1);check(t.state.root==="Connectives.md","Forward");t.travel(-1);
 for(const mode of ["compact","right","top"]) {
   t.pref("layout",mode);await frame();check(t.cards.size>0&&t.container.dataset.layout===mode,mode+" layout");
 }
 requestAnimationFrame(()=>requestAnimationFrame(()=>p.refreshViews()));
 await frame();
 check(t.cards.size>0&&!t.frame,"Cards restored after a mid-frame metadata refresh");
 t.pref("aliases",true);t.expand([name("Deductive logic").id],2,true);t.reveal(name("Proof").id);
 await frame();
 check(name("Inductive logic").label==="Induction","Alias labels");
 check(name("Proof").label==="$P \\to Q$","Math label");
 t.host.named(t.snapshot());
 const dialog=()=>document.querySelector(".bn-panel");
 dialog().querySelector("input").value="My map";
 dialog().querySelector(".mod-cta").click();
 check(p.named.has("My map"),"Named view");
 t.host.display(t);check(dialog().querySelectorAll("input").length>=4,"Display preferences");dialog().querySelector("button").click();
 t.inspect();check(dialog().textContent.includes("Unresolved down")&&dialog().textContent.includes("Cycle"),"Inspector");O.dismiss();
 t.find();check(O.picker.rows.length===t.view.nodes.size,"Visible graph search");
 t.reveal(a); t.zoom(.88);t.setSelection([a,b]);await frame();
 let state=JSON.parse(JSON.stringify(view.getState()));
 const sibling=p.factory(O.leaf2);await sibling.onOpen();await sibling.setState(state,{});await frame();
 check(Math.abs(sibling.tree.scale-.88)<.0001&&sibling.tree.selected.size===2,"Reopen zoom and selection");
 sibling.tree.select("Reference.md");check(t.state.root===r,"Independent second pane");await sibling.onClose();
 t.install({...p.startFor(O.leaf),root:r,expanded:[[r,2],[a,2],[b,2],[c,2]],camera:undefined,hidden:[],pinned:[],positions:[],selected:[],mode:"map",layout:"top"});
 t.fit();await frame();
 check(t.view.nodes.size===12&&t.view.edges.length===11,"Joined map");
 t.reveal(b);await frame();
 check(!t.mapCanvas.hidden,"Minimap");
 t.fit();await frame();
  // Adapter tests with deterministic input, never directed at the user's window.
 t.install(initial(r));await frame();
 const s=t.stage;
 const ev=(target,clientX,clientY,button=0,shiftKey=false)=>({target,clientX,clientY,pointerId:3,pointerType:"mouse",button,shiftKey,
   stopPropagation(){},preventDefault(){}});
 const stroke=(start,stop,kind="pointerup")=>{
   s.onpointerdown(start);s.onpointermove(stop);s["on"+kind]({...stop,type:kind});
 };
 const coords=v=>[s.clientWidth/2+(v.x-t.camera.x)*t.scale,s.clientHeight/2+(v.y-t.camera.y)*t.scale];
 const [ax,ay]=coords(t.view.nodes.get(a)),[bx,by]=coords(t.view.nodes.get(b));
 stroke(ev(s,ax-10,ay-10),ev(s,bx+10,by+10));check(t.selected.size===2&&t.selected.has(a)&&t.selected.has(b),"Box selects neighboring notes");
 const [cx,cy]=coords(t.view.nodes.get(c));
 stroke(ev(s,cx-10,cy-10,0,true),ev(s,cx+10,cy+10,0,true));check(t.selected.size===3,"Shift-drag adds a note");
 const cam={...t.camera},k=t.scale;
 stroke(ev(s,44,80,2),ev(s,68,106,2));
 check(Math.abs(t.camera.x-cam.x+24/k)<.00001&&Math.abs(t.camera.y-cam.y+26/k)<.00001,"Right-drag pans");
 t.fit();await frame();
 t.setSelection([a,b]);
 const dot=t.cards.get(a).firstElementChild;
 const [av,bv,cv]=t.vertices([a,b,c]).map(v=>[v.x,v.y]);
 const opens=O.opened.length;
 stroke(ev(dot,ax,ay),ev(dot,ax-23,ay+65));
 const moved=t.vertices([a,b,c]);
 check(t.state.positions.length===2&&moved[0].x===av[0]-23&&moved[1].y===bv[1]+65&&moved[2].x===cv[0],"Group drag preserves offsets");
 check(O.opened.length===opens&&t.suppressClick,"No note opens during drag");
 t.history(false);await frame();check(t.state.positions.length===0,"Undo drag");
 const key=(key,opts={})=>s.onkeydown({...ev(s),key,...opts});
 key("d");check(name("Inductive logic")&&name("Connectives"),"D expands children");
 key("c");check(!name("Inductive logic"),"C collapses children");
 key("z",{ctrlKey:true});check(!!name("Inductive logic"),"Graph undo key");
 key("y",{ctrlKey:true});check(!name("Inductive logic"),"Graph redo key");
 t.select("Connectives.md");t.setSelection(["Connectives.md"]);key("b");
 check(name("Constituent parts")&&name("Object of study"),"B expands multiple parents");
 t.select("Logic.md"); t.setSelection([a]);key("q");check(t.focusStack.length===1,"Q focuses");key("Escape");check(!t.focusStack.length,"Esc restores");
 t.setSelection([b]);key("t");check(t.focusStack.length===1,"T isolates a branch");t.exit();
 t.save(true);await p.saving;
 const data=JSON.parse(JSON.stringify(p.saved));
 check(data.last.root===r && data.named.length===1 && data.schema===2,"Persist named views and last graph together");
 const p2=new module.exports();p2.app=O.app;p2.loadData=async()=>data;
 await p2.onload();const resume=p2.startFor(O.leaf);
 check(p2.named.has("My map")&&resume.root===r&&resume.camera.scale>0,"Full restart using saved data");
 const p3=new module.exports();p3.app=O.app;p3.loadData=async()=>({root:r,expanded:[[r,3],["Types of Logic.md",3]],positions:[["Types of Logic.md",10,5]],pinned:["Types of Logic.md"]});
 await p3.onload();const old=p3.startFor(O.leaf);const migrated=layout(p3.index,old);
 check(migrated.nodes.size===6&&old.other.pinned[0]==="Types of Logic.md"&&old.other.positions[0][1]===10,"Migrate open legacy branches and retain manual network positions");
 const normalPath=t.state.root;
 p.renameAll(normalPath,"New name.md");
 check(t.state.root==="New name.md"&&p.named.get("My map").root==="New name.md"&&t.state.selected[0]?.startsWith("New name.md"),"Rename updates saved and live placements");
 p.renameAll("New name.md",normalPath);
 const graphLines=[];const math=O.renderMath;
 O.renderMath=(s,d)=>{graphLines.push(s);return document.createElement("span");};
 const output=document.createElement("span");
 document.getElementById("graph").append(output);typeset(output,"A $x^2$ and $\\alpha$",true);await frame();
 check(graphLines.join("|")==="x^2|\\alpha","Math expressions routed to the rendering API");
 O.renderMath=math;output.remove();
 t.install(initial(r));await frame();
 const anchor=t.cards.get(a).querySelector(".bn-name");t.showPreview(t.view.nodes.get(a),anchor);await delay(540);
 check(!t.preview.hidden&&t.preview.textContent.includes("Preview of this sample note"),"Hover preview uses note content");
 t.dismissPreview();
 await view.onClose();check(!p.views.size,"Clean up both leaves");

 // Use the registered handlers, including Obsidian's overlapping file/editor events.
 {
   function menu() {
     return {items:[],addItem(make){
       const item={
         setTitle(s){this.title=s;return this;},setIcon(s){this.icon=s;return this;},
         setSubmenu(){return this.child=menu();},onClick(cb){this.click=cb;return this;}
       };
       make(item);this.items.push(item);return this;
     }};
   }
   const file=O.app.vault.getAbstractFileByPath(r),other=O.app.vault.getAbstractFileByPath("Types of Logic.md");
   const open=p.handlers["file-menu"],editor=p.handlers["editor-menu"];
   const main=menu(),edit=menu(),excluded=menu();
   open(main,file);editor(main,null,{file});editor(edit,null,{file:other});
   const img=new O.TFile("Attachment");img.extension="png";
   open(excluded,img);open(excluded,{});editor(excluded,null,{});
   check(main.items.length===1&&main.items[0].title==="New Juggl"&&!main.items[0].click,"One New Juggl submenu per note");
   check(!excluded.items.length&&edit.items[0].child.items.length===5,"Editor submenu and Markdown-only filtering");
   const choices=main.items[0].child.items;
   check(choices.map(c=>c.title).join("|")==="Open|Open in new tab|Open in new tab group|Open in side panel|Open in new window","Five graph destinations in order");
   const w=O.app.workspace,created=[],revealed=[];
   w.rootSplit={};w.rightSplit={};w.getLeavesOfType=()=>created;
   w.revealLeaf=async l=>{revealed.push(l);w.activeLeaf=l;};
   const makeLeaf=kind=>{
     const root=kind==="side"?w.rightSplit:kind==="window"?{}:w.rootSplit;
     const l={kind,getRoot:()=>root,getContainer:()=>({win:window}),
       async setViewState(state){
         this.path=p.startFor(this).root;
         this.view={go:path=>{this.path=path;},tree:{bindWindow:win=>{this.bound=win;}}};
       }};
     created.push(l);return l;
   };
   w.getLeaf=makeLeaf;w.getRightLeaf=split=>!split&&makeLeaf("side");
   await choices[0].click();await edit.items[0].child.items[0].click();
   check(created.length===1&&created[0].path===other.path&&revealed[0]===revealed[1],"Open reuses the current main graph");
   await choices[1].click();await choices[2].click();await choices[3].click();
   await edit.items[0].child.items[3].click();await choices[4].click();
   check(created.map(l=>l.kind).join(",")==="tab,tab,split,side,window"&&created[3].path===other.path,"Independent tabs and groups with one reusable right pane");
   check(created[4].bound===window&&created[4].path===r&&created[0].path===other.path&&created.every(l=>!p.launches.has(l)),"Window binds separately and releases launch state");
   O.Platform.isMobile=true;const phone=menu();open(phone,file);O.Platform.isMobile=false;
   check(phone.items[0].child.items.length===4,"Desktop-only window command omitted on mobile");
 }

 report("DONE");document.title="PASS · New Juggl";
}
run().catch(e=>{report("ERROR "+e.stack);document.title="FAIL · New Juggl";});

`;

inject(host,"mock-host.js");
inject(program,"main.js");
const assert=require("node:assert/strict");
const {layout,inspectGraph,VaultGraph,changeBranches,initial,restore,place,arrange,rename,SEP,UP,DOWN,BOTH}=
  inject("({layout,inspectGraph,VaultGraph,changeBranches,initial,restore,place,arrange,rename,SEP,UP,DOWN,BOTH})","graph.js");
{
function fixture(files) {
 const paths=new Map(Object.keys(files).map(path=>[path,{path,extension:"md"}]));
 const metadataCache={getFileCache:f=>({frontmatter:{down:files[f.path].down.map(k=>"[[ "+k+" ]]")}}),
    getFirstLinkpathDest:name=>paths.get(name),resolvedLinks:Object.fromEntries(Object.entries(files).map(([p,d])=>[p,Object.fromEntries(d.links.map(s=>[s,1]))]))};
 return {vault:{getAbstractFileByPath:p=>paths.get(p),getMarkdownFiles:()=>[...paths.values()]},metadataCache};
}
const data={
"r":{down:["B","A"],links:["Z"]},"A":{down:["C","D"],links:[]},"B":{down:["C","D"],links:[]},
"C":{down:["r","E"],links:[]},"D":{down:["Missing"],links:[]},"E":{down:[],links:[]},"Z":{down:[],links:[]}};
const idx=new VaultGraph(fixture(data));
let s=initial("r"),m=layout(idx,s);
const ids=m=>[...m.nodes.values()].map(v=>v.note.path).join("");
assert.equal(ids(m),"rBA"); assert.equal(ids(layout(idx,{...s,order:"alpha"})),"rAB");
assert.equal(ids(layout(idx,initial("r",{mode:"network"}))),"rABZC");
const b="r"+SEP+"2B",a="r"+SEP+"2A",c=b+SEP+"2C";
s=changeBranches(s,[a,b,c],DOWN,true);m=layout(idx,s);
assert.equal(ids(m),"rBACDCDrE");
assert.equal(m.nodes.get(c+SEP+"2r").cycle.id,"r");
assert.equal(ids(layout(idx,{...s,hidden:[b]})),"rACD");
assert.equal(ids(layout(idx,{...s,focus:c})),"rBCrE");
assert.equal(ids(layout(idx,{...s,focus:c,siblings:true})),"rBCDrE");
let v=m.nodes.get(c);
v.x=432;v.y=555;
s=place(s,[v],true);assert.equal(layout(idx,arrange(s)).nodes.get(c).x,432);
assert.equal(restore(JSON.parse(JSON.stringify(s))).positions[0][1],432);
const named=restore(s);rename(named,"B","Branch");assert(named.positions[0][0].includes("Branch"));
let legacy=restore({root:"r",expanded:[["r",3],["B",3]]});
assert.equal(ids(layout(idx,legacy)),"rBACD"); assert.equal(legacy.other.mode,"network");
const issues=inspectGraph(idx,"r");
for(const type of ["Cycle","Shared note","Unresolved down","Unreachable"])assert(issues.some(r=>r.type===type));
data.B.down=[];idx.refresh("B");assert.equal(idx.get("C").up.length,1);
console.log("Synthetic ordering, network, aliases, cycles, hide, focus, siblings, pin, rename, legacy, diagnostics and index update passed.");

}
inject(cases,"cases.js");
process.on("beforeExit",()=>{
  console.log(ids.report.textContent);
  if(!ids.report.textContent.includes("DONE")||ids.report.textContent.includes("ERROR"))process.exitCode=1;
});
