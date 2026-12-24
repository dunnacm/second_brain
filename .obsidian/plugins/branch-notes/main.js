"use strict";
// New Juggl 1.5.1 · branch-notes · Obsidian plugin
const import_obsidian=require("obsidian");
// Graph model. Paths identify files. A map placement has its own stable route.
const UP = 1, DOWN = 2, BOTH = 3, WIDTH = 212, RADIUS = 11, ABOVE = 22, BELOW = 108;
const SEP = "\x1f";
const defaults = { mode:"map", order:"source", layout:"top", font:15, aliases:false,
  math:true, previews:true, mini:true, siblings:false, warnings:true };
const sortTitles = new Intl.Collator(undefined,{numeric:true,sensitivity:"base"}).compare;
const unique = items => [...new Set(items)];
const copy = obj => JSON.parse(JSON.stringify(obj));
const bare = path => path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
function options(value) {
  const o = {...defaults};
  for (const k of Object.keys(o)) if (typeof value?.[k] === typeof o[k]) o[k] = value[k];
  if (!["map","network"].includes(o.mode)) o.mode="map";
  if (!["source","alpha"].includes(o.order)) o.order="source";
  if (!["top","right","compact"].includes(o.layout)) o.layout="top";
  o.font = clamp(o.font,12,22);
  return o;
}
function initial(root="", prefs) {
  const opts=options(prefs);
  return { version:2, root, ...opts, expanded:root ? [[root,opts.mode==="map"?DOWN:BOTH]] : [],
    hidden:[], positions:[], pinned:[], selected:[] };
}
function restore(value, prefs, nested=false) {
  if (!value || typeof value.root!=="string" || !Array.isArray(value.expanded)) return null;
  const legacy=value.version!==2, state=initial(value.root, legacy?prefs:value);
  state.expanded=value.expanded.filter(p=>Array.isArray(p) && typeof p[0]==="string" && [1,2,3].includes(p[1]));
  state.positions=(Array.isArray(value.positions)?value.positions:[]).filter(p=>Array.isArray(p)&&
    typeof p[0]==="string"&&Number.isFinite(p[1])&&Number.isFinite(p[2]));
  for (const k of ["hidden","pinned","selected"]) if (Array.isArray(value[k])) state[k]=value[k].filter(p=>typeof p==="string");
  const c=value.camera;
  if (c && Number.isFinite(c.x)&&Number.isFinite(c.y)&&c.scale>0&&c.scale<=3) state.camera={...c};
  if(Array.isArray(value.legacy)) state.legacy=value.legacy.filter(path=>typeof path==="string");
  if (legacy && state.mode==="map") {
    // Keep the complete 1.1 graph accessible under Network. Bring its open child paths forward.
    state.other={...state,mode:"network",order:"alpha"};
    state.expanded=[[state.root,DOWN]];
    state.legacy=state.other.expanded.filter(([k,m])=>k!==state.root && (m&DOWN)).map(([k])=>k);
    state.positions=[]; state.hidden=[]; state.pinned=[];
  } else if (!nested && value.other && value.other.root===value.root) {
    state.other=restore(value.other,prefs,true);
  }
  return state;
}
function rename(state, from, to) {
  if (!state) return;
  const path=p=>p===from || p.startsWith(from+"/") ? to+p.slice(from.length) : p;
  const key=k=>k.split(SEP).map((p,i)=>i ? p[0]+path(p.slice(1)) : path(p)).join(SEP);
  state.root=path(state.root);
  for (const k of ["expanded","positions"]) state[k]=state[k].map(([id,...tail])=>[key(id),...tail]);
  for (const k of ["hidden","pinned","selected"]) state[k]=state[k].map(key);
  if (state.focus) state.focus=key(state.focus);
  if(state.legacy) state.legacy=state.legacy.map(path);
  rename(state.other,from,to);
}
function downNames(cache) {
  const data=cache?.frontmatter?.down;
  const rows=(Array.isArray(data)?data.flat(3):[data]).filter(x=>typeof x==="string");
  const names=[];
  for (const text of rows) {
    const links=[...text.matchAll(/\[\[([^\]]+)\]\]/g)];
    if (links.length) {
      for(const m of links) names.push(m[1].split("|")[0].trim());
    } else {
      const s=text.match(/^\s*\[[^\]]*\]\((.+)\)\s*$/)?.[1]??text.trim();
      if(s) names.push(s.replace(/^<|>$/g,""));
    }
  }
  if(!names.length) for (const f of cache?.frontmatterLinks??[]) {
    if(/^down($|\.|\[)/i.test(f.key)) names.push(f.link);
  }
  return names.filter(Boolean);
}
function blankNote(path) {
  return {path,title:bare(path),alias:"",up:[],down:[],links:[],back:[],broken:[],missing:[],repeated:[]};
}
// One index per vault, shared by all leaves. Only dirty sources and their inverse lists change.
class VaultGraph extends Map {
  constructor(app) {
    super();
    this.app=app;
    this.labels=new Map();
    this.reset();
  }
  reset() {
    this.clear();
    const files=this.app.vault.getMarkdownFiles();
    for(const f of files) this.set(f.path,blankNote(f.path));
    for(const f of files) this.refresh(f.path);
  }
  refresh(path) {
    const {vault,metadataCache:mc}=this.app;
    const file=vault.getAbstractFileByPath(path);
    const old=this.get(path);
    if(!file || file.extension!=="md") {
      if(old) {
        this.unlink(old);
        for(const p of unique([...old.up,...old.back])) {
          const source=this.get(p);
          if(source) for(const k of ["down","links"]) source[k]=source[k].filter(q=>q!==path);
        }
        this.delete(path);
      }
      return;
    }
    const n=blankNote(path);
    const cache=mc.getFileCache(file);
    const fm=cache?.frontmatter;
    const alias=fm?.["graph-label"]||fm?.aliases||fm?.alias;
    const short=Array.isArray(alias)?alias[0]:alias;
    if(typeof short==="string") n.alias=short;
    const destinations=[];
    for(const ref of downNames(cache)) {
      const name=ref.split("#")[0].trim();
      let dest=name ? mc.getFirstLinkpathDest(name,path) : file;
      if(!dest && name.includes("%")) {
        try {dest=mc.getFirstLinkpathDest(decodeURIComponent(name),path);} catch {}
      }
      if(!dest || dest.extension!=="md") {n.missing.push(ref); continue;}
      if(!this.has(dest.path)) this.set(dest.path,blankNote(dest.path));
      if(destinations.includes(dest.path)) n.repeated.push(dest.path);
      else destinations.push(dest.path);
    }
    n.down=destinations;
    n.links=unique([...destinations,...Object.keys(mc.resolvedLinks?.[path]??{})])
      .filter(p=>p!==path&&this.has(p));
    n.broken=Object.keys(mc.unresolvedLinks?.[path]??{}).filter(s=>!n.missing.some(t=>t.split("#")[0]===s));
    if(old) {
      this.unlink(old);
      n.up=old.up; n.back=old.back;
    }
    this.set(path,n);
    for(const t of n.down) this.get(t)?.up.push(path);
    for(const t of n.links) this.get(t)?.back.push(path);
  }
  unlink(n) {
    for(const [out,rev] of [["down","up"],["links","back"]]) for(const t of n[out]) {
      const other=this.get(t);
      if(other) other[rev]=other[rev].filter(p=>p!==n.path);
    }
  }
}
function titleOf(index,n,s) {
  return index.labels?.get(n.path) || (s.aliases && n.alias) || n.title;
}
function targets(index,n,dir,s) {
  const map=s.mode==="map";
  const items=dir===DOWN?(map?n.down:n.links):(map?n.up:n.back);
  if (dir===DOWN && s.order==="source" && map) return items;
  return [...items].sort((a,b)=>sortTitles(index.get(a)?.title??a,index.get(b)?.title??b)||sortTitles(a,b));
}
function changeBranches(state, ids, dir, expand) {
  const open=new Map(state.expanded);
  for(const k of ids) {
    const mask=open.get(k)||0, next=expand?mask|dir:mask&~dir;
    if(next) open.set(k,next); else open.delete(k);
  }
  return {...state,expanded:[...open]};
}
function place(state,vertices,pin) {
  const positions=new Map(state.positions.map(p=>[p[0],p])), pinned=new Set(state.pinned);
  for(const {id,x,y} of vertices) {
    if(pin===false) pinned.delete(id);
    else { positions.set(id,[id,x,y]); if(pin) pinned.add(id); }
  }
  return {...state,positions:[...positions.values()],pinned:[...pinned]};
}
function arrange(state) {
  const pinned=new Set(state.pinned);
  return {...state,positions:state.positions.filter(([p])=>pinned.has(p))};
}
function lineage(v) {
  const list=[];
  for(;v;v=v.parent) list.push(v);
  return list.reverse();
}
function measures(v,s) {
  const wide=/[\u2200-\u22ff\u3000-\u9fff$]/.test(v.label);
  const chars=Array.from(v.label).length;
  v.w=Math.round(clamp(chars*s.font*(wide ? .70 : .55)+32,142,s.layout==="compact"?200:246));
  v.h=s.layout==="compact"?Math.ceil(40+1.55*s.font):Math.ceil(57+2.7*s.font);
}
function bounds(nodes) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const v of nodes) {
    left=Math.min(left,v.x-v.w/2); right=Math.max(right,v.x+v.w/2);
    top=Math.min(top,v.y-ABOVE); bottom=Math.max(bottom,v.y+v.h);
  }
  return left===Infinity?{left:-100,right:100,top:-22,bottom:100}:{left,right,top,bottom};
}

// The tree is grown only through visible occurrences. Non-tree network edges are added later.
function layout(index,state) {
  const nodes=new Map(), edges=[], rows=new Map(), open=new Map(state.expanded);
  const hidden=new Set(state.hidden), map=state.mode==="map";
  const queue=[], legacy=new Set(state.legacy||[]);
  const add=(note,id,parent,dir,cycle)=>{
    const level=parent ? parent.level+(dir===DOWN?1:-1) : 0;
    const v={note,id,parent,dir,level,x:0,y:0,cycle,children:[],parents:[],mask:cycle?0:open.get(id)||0,
      label:titleOf(index,note,state)};
    if(!cycle && legacy.delete(note.path)) {v.mask|=DOWN; open.set(id,v.mask);}
    for(const d of [UP,DOWN]) {
      const list=cycle?[]:targets(index,note,d,state);
      v[d===UP?"up":"down"]=map && parent && dir!==d?list.filter(p=>p!==parent.note.path):list;
    }
    measures(v,state);
    nodes.set(id,v);
    queue.push(v);
    if(parent) (dir===DOWN?parent.children:parent.parents).push(v);
    return v;
  };
  const root=index.get(state.root);
  if(root) add(root,state.root,null,0,null);
  let limited=false;
  for(const v of queue) {
    for(const d of [DOWN,UP]) {
      if(!(v.mask&d)) continue;
      for(const path of (d===DOWN?v.down:v.up)) {
        if(!index.has(path)) continue;
        const id=map?v.id+SEP+d+path:path;
        if(nodes.has(id)||hidden.has(id)) continue;
        if(queue.length>=5000 || (map && id.length>16000)) {limited=true;continue;}
        let cycle=null;
        if(map) for(let a=v;a;a=a.parent) if(a.note.path===path){cycle=a;break;}
        add(index.get(path),id,v,d,cycle);
      }
    }
  }
  if(state.legacy && index.size && root) {
    state.expanded=[...open];
    if(legacy.size) state.legacy=[...legacy]; else delete state.legacy;
  }
  const focused=nodes.get(state.focus);
  if(focused) {
    const chain=new Set(lineage(focused));
    const keep=new Set(chain);
    for(const v of queue) {
      if(v!==focused && v.parent && keep.has(v.parent) && (!chain.has(v.parent)||v.parent===focused)) keep.add(v);
    }
    if(state.siblings && focused.parent) for(const v of [...focused.parent.children,...focused.parent.parents]) keep.add(v);
    for(const v of queue) {
      if(!keep.has(v)) nodes.delete(v.id);
      else for(const k of ["children","parents"]) v[k]=v[k].filter(n=>keep.has(n));
    }
  }
  const visible=[...nodes.values()];
  if(map) {
    for(const v of visible) if(v.parent) edges.push(v.dir===DOWN?
      {source:v.parent,target:v,tree:true}:{source:v,target:v.parent,tree:true});
  } else {
    for(const v of visible) for(const p of v.note.links) {
      const target=nodes.get(p);
      if(target) edges.push({source:v,target,secondary:target.level!==v.level+1});
    }
  }
  const right=state.layout!=="top", compact=state.layout==="compact";
  const gap=compact?10:20;
  const breadth=v=>right?v.h+ABOVE:v.w;
  // Pack the contours of adjacent subtrees. Leaves share otherwise unused space.
  for(let i=visible.length-1;i>=0;i--) {
    const v=visible[i], half=breadth(v)/2;
    v.contour=[[-half,half]];
    for(const group of [v.parents,v.children]) {
      if(!group.length) continue;
      const envelope=[];
      for(const child of group) {
        let offset=0;
        for(let j=0;j<Math.min(envelope.length,child.contour.length);j++)
          offset=Math.max(offset,envelope[j][1]+gap-child.contour[j][0]);
        child.offset=offset;
        child.contour.forEach(([lo,hi],j)=>{
          const point=envelope[j];
          envelope[j]=point?[Math.min(point[0],lo+offset),Math.max(point[1],hi+offset)]:[lo+offset,hi+offset];
        });
        delete child.contour;
      }
      const mid=(group[0].offset+group[group.length-1].offset)/2;
      for(const child of group) child.offset-=mid;
      envelope.forEach(([lo,hi],j)=>{
        const point=v.contour[j+1];
        v.contour[j+1]=point?[Math.min(point[0],lo-mid),Math.max(point[1],hi-mid)]:[lo-mid,hi-mid];
      });
    }
  }
  const depths=new Map(),axes=new Map([[0,0]]);
  for(const v of visible) {

    depths.set(v.level,Math.max(depths.get(v.level)??0,right?v.w:v.h+ABOVE));
  }
  for(const sign of [-1,1]) {
    for(let j=sign;depths.has(j);j+=sign) {
      const a=depths.get(j-sign),b=depths.get(j);
      axes.set(j,axes.get(j-sign)+sign*((a+b)/2+(compact?28:44)));
    }
  }
  for(const v of visible) {
    v.cross=(v.parent?.cross??0)+(v.offset??0);
    if(right) {v.x=axes.get(v.level);v.y=v.cross;}
    else {v.x=v.cross;v.y=axes.get(v.level);}
    if(!rows.has(v.level)) rows.set(v.level,[]);
    rows.get(v.level).push(v);
  }
  // Respect manual positions, move automatic cards clear of them, and preserve sibling order.
  const fixed=new Map(state.positions.map(([id,x,y])=>[id,{x,y}]));
  const obstacles=[];
  for(const v of visible) if(fixed.has(v.id)) {Object.assign(v,fixed.get(v.id));obstacles.push(v);}
  for(const row of rows.values()) {
    row.sort((a,b)=>a.cross-b.cross);
    let end=-Infinity;
    for(const v of row) {
      if(fixed.has(v.id)) continue;
      const key=right?"y":"x";
      const start=right?ABOVE:v.w/2;
      v[key]=Math.max(v[key],end+gap+start);
      for(let step=0;step<obstacles.length;step++) {
        const hit=obstacles.find(u=>Math.abs(v.x-u.x)<(v.w+u.w)/2+6 &&
          v.y-ABOVE<u.y+u.h+6 && u.y-ABOVE<v.y+v.h+6);
        if(!hit) break;
        v[key]=right?hit.y+hit.h+ABOVE+gap:hit.x+(v.w+hit.w)/2+gap;
      }
      end=v[key]+(right?v.h:v.w/2);
    }
  }
  return {nodes,edges,rows,limited,...bounds(visible)};
}
// Read-only structural checks. Use the whole index for reachability, even when reporting one folder.
function inspectGraph(index,root,local=true) {
  const folder=root.slice(0,root.lastIndexOf("/")+1);
  const rows=[], active=new Set(), done=new Set();
  const add=(type,path,text)=>{if(!local||path.startsWith(folder)) rows.push({type,path,text});};
  const reach=(start,skip)=>{
    const seen=new Set([start]),todo=[start];
    for(const p of todo) for(const child of index.get(p)?.down??[]) {
      if((p===start && child===skip)||seen.has(child)) continue;
      seen.add(child);todo.push(child);
    }
    return seen;
  };
  const reached=reach(root);
  for(const n of index.values()) {
    const p=n.path;
    if(local&&!p.startsWith(folder)) continue;
    for(const s of n.missing) add("Unresolved down",p,s);
    for(const s of n.broken) add("Broken link",p,s);
    if(!n.back.length&&!n.links.length&&!n.up.length&&!n.down.length) add("Orphan",p,"No links to or from another note");
    if(n.up.length>1) add("Shared note",p,n.up.map(bare).join(" · "));
    if(root && index.has(root) && !reached.has(p)) add("Unreachable",p,"No down path from "+bare(root));
    for(const t of unique(n.repeated)) add("Redundant link",p,"Repeated down link to "+bare(t));
    if(n.down.length>1) for(const t of n.down) {
      if(t!==p && (index.get(t)?.up.length??0)>1 && reach(p,t).has(t)) add("Alternate route",p,"Also reaches "+bare(t)+" through another child");
    }
  }
  for(const start of index.keys()) {
    if(done.has(start)) continue;
    const stack=[{p:start,i:0}]; active.add(start);
    while(stack.length) {
      const f=stack[stack.length-1], kids=index.get(f.p)?.down??[];
      if(f.i>=kids.length) {active.delete(f.p); done.add(f.p);stack.pop();continue;}
      const child=kids[f.i++];
      if(active.has(child)) {
        const loop=stack.slice(stack.findIndex(x=>x.p===child)).map(x=>x.p);
        const source=local?loop.find(p=>p.startsWith(folder)):f.p;
        if(source) add("Cycle",source,[...loop,child].map(bare).join(" → "));
      } else if(!done.has(child)) {active.add(child); stack.push({p:child,i:0});}
    }
  }
  return rows.sort((a,b)=>sortTitles(a.type,b.type)||sortTitles(a.path,b.path));
}


// src/geometry.ts
function inside(p, a, b) {
  return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
}
function arrowhead(node, ux, uy, r, size) {
  const tip = { x: node.x - ux * r, y: node.y - uy * r };
  const base = { x: tip.x - ux * size, y: tip.y - uy * size };
  const wing = (side) => ({ x: base.x - side * uy * size * 0.49, y: base.y + side * ux * size * 0.49 });
  return { tip, base, left: wing(1), right: wing(-1) };
}
function arrow(a, b, scale, secondary, reciprocal = false) {
  const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
  const r = RADIUS + 3;
  if (dist <= 2 * r) return null;
  if (reciprocal) {
    // A shared curve keeps both tips clear of the labels below each circle.
    const vertical = Math.abs(dx) < 65 && Math.abs(dy) > Math.abs(dx);
    const reach = vertical ? -118 : dx * 0.45;
    const lift = vertical ? 0 : clamp(Math.abs(reach) * 0.38, 36, 72);
    const other = vertical ? reach : -reach;
    const arc = [{ x: a.x + reach, y: a.y - lift }, { x: b.x + other, y: b.y - lift }];
    const length = Math.hypot(reach, lift);
    const size = Math.min(Math.max(11, 6 / scale), (dist - 2 * r) * 0.4, length * 0.65);
    const reverse = arrowhead(a, -reach / length, lift / length, r, size);
    const head = arrowhead(b, -other / length, lift / length, r, size);
    return { start: reverse.base, arc, reverse, ...head };
  }
  let ux = dx / dist, uy = dy / dist;
  let start = { x: a.x + ux * r, y: a.y + uy * r };
  let arc;
  if (dy < -16 || secondary && dy <= 0) {
    const sign = dx > 0 ? -1 : 1;
    if (Math.abs(dx) < 65) {
      start = { x: a.x + sign * r, y: a.y };
      const lane = b.x + sign * 118;
      arc = [{ x: lane, y: a.y }, { x: lane, y: b.y }];
    } else {
      const lift = dy < -16 ? 0 : 58;
      start = { x: a.x - sign * r, y: a.y };
      arc = [{ x: a.x + dx * 0.45, y: a.y - lift }, { x: b.x - dx * 0.45, y: b.y - lift }];
    }
    const end = arc[1], length = Math.hypot(b.x - end.x, b.y - end.y);
    ux = (b.x - end.x) / length;
    uy = (b.y - end.y) / length;
  }
  const size = Math.min(arc ? Infinity : (dist - 2 * r) * 0.7, Math.max(11, 6 / scale));
  return { start, arc, ...arrowhead(b, ux, uy, r, size) };
}
function spaceIncoming(focus, neighbors, scale) {
  // Orient shared curves toward the hovered circle so all arriving tips can
  // be spaced together. The labels below it and the menu on its right stay clear.
  const arrivals = [];
  for (const n of neighbors.values()) {
    if (!(n.mask & UP)) continue;
    const { source, target, secondary } = n.edge;
    const from = source === focus ? target : source;
    n.line = arrow(from, focus, scale, secondary, n.mask === BOTH);
    if (!n.line) continue;
    const { tip } = n.line;
    arrivals.push({ line: n.line, angle: Math.atan2(tip.x - focus.x, focus.y - tip.y) });
  }
  if (!arrivals.length) return;
  arrivals.sort((a, b) => a.angle - b.angle);
  const left = -Math.PI / 2, right = Math.PI / 2 - 0.28;
  const gap = Math.min(0.58, (right - left) / Math.max(1, arrivals.length - 1));
  // Average the two sweeps so collisions move both tips, leaving isolated ones alone.
  let next = left;
  for (let i = 0; i < arrivals.length; i++) {
    const item = arrivals[i];
    item.forward = clamp(item.angle, next, right - gap * (arrivals.length - 1 - i));
    next = item.forward + gap;
  }
  next = right;
  for (let i = arrivals.length - 1; i >= 0; i--) {
    const { line, angle, forward } = arrivals[i];
    const backward = clamp(angle, left + gap * i, next);
    next = backward - gap;
    const adjusted = (forward + backward) / 2;
    if (Math.abs(adjusted - angle) < 1e-6) continue;
    const ux = -Math.sin(adjusted), uy = Math.cos(adjusted);
    const size = Math.hypot(line.tip.x - line.base.x, line.tip.y - line.base.y);
    Object.assign(line, arrowhead(focus, ux, uy, RADIUS + 3, size));
    const bend = Math.min(64, Math.hypot(line.start.x - line.base.x, line.start.y - line.base.y) / 3);
    line.arc = [line.arc?.[0] ?? line.start, { x: line.base.x - ux * bend, y: line.base.y - uy * bend }];
  }
}

// src/tree.ts
var paths = {
  forward:"M13 6H9a6 6 0 0 0 0 12h10m-5-5 5 5-5 5",
  inspect:"M7 4h13M7 12h13M7 20h13M3 4h.1M3 12h.1M3 20h.1",
  sliders:"M3 6h7m4 0h7M3 18h3m4 0h11M3 12h12m4 0h2M10 4h4v4h-4zM15 10h4v4h-4zM6 16h4v4H6z",
  arrange: "M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z",
  pin: "m15 3 6 6-3 1-4 5v4l-9-9h4l5-4zM10 14l-7 7",
  expand: "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M4 4l6 6m10-6-6 6M4 20l6-6m10 6-6-6",
  close: "M6 6l12 12M6 18 18 6",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  tree: "M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM12 8v4M5 16v-4h14v4",
  search: "M20 20l-5-5M17 10a7 7 0 1 1-14 0a7 7 0 0 1 14 0Z",
  fit: "M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5",
  center: "M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0a8 8 0 0 1 16 0M12 11v2",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  up: "M12 20V4m-6 6 6-6 6 6",
  down: "M12 4v16m-6-6 6 6 6-6",
  file: "M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4",
  more: "M5 12h.4m6.4 0h.4m6.4 0h.4",
  back: "M9 6 3 12l6 6m-6-6h11a7 7 0 0 1 7 7"
};
function el(parent, tag, cls, text = "") {
  const node = parent.ownerDocument.createElement(tag);
  node.className = "bn-" + cls;
  node.textContent = text;
  parent.append(node);
  return node;
}
function icon(parent, kind) {
  const doc = parent.ownerDocument, ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg"), line = doc.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  line.setAttribute("d", paths[kind]);
  if (kind === "more") line.setAttribute("stroke-width", "3.25");
  svg.append(line);
  parent.append(svg);
}
function button(parent, label, glyph, fn) {
  const b = el(parent, "button", "button");
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.title = label;
  if (glyph) icon(b, glyph);
  b.onclick = fn;
  return b;
}
function centerOf(b) {
  const box = b.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.bottom };
}
function clamp(n, min, max) {
  return Math.max(min, Math.min(n, max));
}
var Tree = class {
  constructor(container, index, state, host, win) {
    this.container = container;
    this.index = index;
    this.state = state;
    this.host = host;
    this.previous = [];
    this.cards = /* @__PURE__ */ new Map();
    this.selected = /* @__PURE__ */ new Set();
    this.pinned = /* @__PURE__ */ new Set();
    this.pointers = /* @__PURE__ */ new Map();
    this.frame = 0;
    this.scale = 1;
    this.camera = { x: 0, y: 0 };
    this.initialized = false;
    this.traced = "";
    this.keyboardTrace = false;
    this.space = false;
    this.suppressClick = false;
    this.win = win;
    this.view = layout(index, state);
    container.classList.add("bn-view");
    const bar = el(container, "div", "bar");
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Graph controls");
    const nav = el(bar, "div", "nav");
    this.back = button(nav, "Previous tree", "back", () => this.travel(-1));
    const home = button(nav, "Center the starting note", "tree", () => this.center());
    home.classList.add("bn-root");
    this.rootLabel = el(home, "span", "label");
    this.restoreHidden = button(nav, "Show hidden notes", "eye", () => this.restoreNotes());
    this.resetPositions = button(nav, "Arrange unpinned notes", "arrange", () => this.tidy());
    this.selectionBar = el(bar, "div", "selection");
    this.selectionCount = el(this.selectionBar, "span", "selected-count");
    this.selectionCount.setAttribute("role", "status");
    const expand = button(this.selectionBar, "Expand selection (E)", "expand", () => this.command("e"));
    el(expand, "span", "text", "Expand");
    const options = button(this.selectionBar, "Selection actions", "more", () => this.menu(centerOf(options)));
    button(this.selectionBar, "Clear selection", "close", () => this.setSelection([]));
    const tools = el(bar, "div", "tools");
    button(tools, "Center the starting note", "center", () => this.center());
    button(tools, "Fit all notes", "fit", () => this.fit());
    button(tools, "Zoom out", "minus", () => this.zoom(this.scale / 1.25));
    this.zoomText = button(tools, "Reset to 100% zoom", null, () => this.zoom(1));
    button(tools, "Zoom in", "plus", () => this.zoom(this.scale * 1.25));
    const search = button(bar, "Choose a starting note", "search", () => host.choose());
    search.classList.add("bn-choose");
    el(search, "span", "text", "Choose note");
    this.stage = el(container, "div", "stage");
    this.stage.tabIndex = 0;
    this.stage.setAttribute("aria-label", "Note hierarchy. Drag to select, right-drag to pan. Right-click a dot for actions.");
    this.canvas = el(this.stage, "canvas", "lines");
    this.canvas.setAttribute("aria-hidden", "true");
    this.deck = el(this.stage, "div", "deck");
    this.deck.style.setProperty("--bn-width", WIDTH + "px");
    this.deck.style.setProperty("--bn-radius", RADIUS + "px");
    this.marquee = el(this.stage, "div", "marquee");
    this.marquee.hidden = true;
    this.empty = el(this.stage, "div", "empty");
    icon(this.empty, "tree");
    el(this.empty, "strong", "empty-title", "Choose a starting note");
    el(this.empty, "span", "empty-copy", "Explore its links and the notes that link back to it.");
    const pick = button(this.empty, "Choose a starting note", "search", () => host.choose());
    el(pick, "span", "label", "Choose note");
    const footer = el(container, "div", "footer");
    this.noteCount = el(footer, "span", "count");
    this.noteCount.setAttribute("role", "status");
    this.info = el(footer, "span", "info");
    this.initControls(bar,nav,footer);
    this.bind();
    this.stopMigration = this.stage.onWindowMigrated((win) => this.bindWindow(win));
    this.update();
    this.bindWindow(win);
  }
  bindWindow(win) {
    if (win !== this.win || !this.observer) {
      this.win.cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.observer?.disconnect();
      this.win = win;
      this.observer = new win.ResizeObserver(() => this.resize());
      this.observer.observe(this.stage);
    }
    this.resize();
  }
  destroy() {
    this.save(true); this.disposed=true;clearTimeout(this.saveTimer);this.dismissPreview();
    this.stopMigration();
    this.observer.disconnect();
    clearTimeout(this.touchTimer);
    this.container.replaceChildren();
    this.win.cancelAnimationFrame(this.frame);
    this.container.classList.remove("bn-view");
    this.cards.clear();
  }
  initControls(bar, nav, footer) {
    this.future=[]; this.undos=[]; this.redos=[]; this.focusStack=[];
    this.selected=new Set(this.state.selected);

    this.forward=button(nav,"Next tree","forward",()=>this.travel(1));
    nav.insertBefore(this.forward,this.back.nextSibling);
    const strip=el(this.container,"div","strip");
    this.container.insertBefore(strip,this.stage);
    const select=(label,list,fn)=>{
      const box=el(strip,"select","select");
      box.setAttribute("aria-label",label);box.title=label;
      for(const [key,name] of list) { const opt=el(box,"option","option",name);opt.value=key; }
      box.onchange=()=>fn(box.value);
      return box;
    };
    this.modeBox=select("Navigation mode",[["map","Mind Map"],["network","Network"]],v=>this.switchMode(v));
    this.layoutBox=select("Layout",[["top","Top-down"],["right","Left to right"],["compact","Compact"]],v=>this.pref("layout",v));
    const find=button(strip,"Find in this graph (Ctrl+F)","search",()=>this.find());
    el(find,"span","text","Find");
    const opts=button(strip,"Views, labels & graph settings","sliders",()=>this.settings(centerOf(opts)));
    el(opts,"span","text","Views");
    this.exitFocus=button(strip,"Exit focus (Esc)","close",()=>this.exit());
    el(this.exitFocus,"span","small","Focus");
    this.crumbs=el(this.container,"div","crumbs");
    this.crumbs.setAttribute("aria-label","Path from the starting note");
    this.container.insertBefore(this.crumbs,this.stage);
    this.mapCanvas=el(this.container,"canvas","mini");
    this.mapCanvas.setAttribute("aria-label","Overview. Click to navigate.");
    this.mapCanvas.title="Click to move the viewport";
    this.mapCanvas.onpointerdown=e=>{
      e.preventDefault();
      const b=this.mapCanvas.getBoundingClientRect(),m=this.mapTransform;
      if(!m) return;
      this.camera={x:(e.clientX-b.left-m.x)/m.z,y:(e.clientY-b.top-m.y)/m.z};
      this.requestDraw();this.stage.focus({preventScroll:true});
    };
    this.inspectButton=button(footer,"Inspect links and hierarchy","inspect",()=>this.inspect());
    el(this.inspectButton,"span","text","Inspect");
    this.preview=el(this.container,"div","preview");this.preview.hidden=true;
    this.preview.setAttribute("role","tooltip");
    this.stage.addEventListener("pointerdown",()=>this.dismissPreview(),true);
    this.stage.addEventListener("wheel",()=>this.dismissPreview(),{passive:true});
  }
  snapshot() {
    const s={...this.state,selected:[...this.selected]};
    if(this.initialized) s.camera={...this.camera,scale:this.scale};
    return s;
  }
  persistent() {
    return this.focusStack[0]?.snapshot??this.snapshot();
  }
  save(now=false) {
    if(this.disposed || this.focusStack.length) return;
    clearTimeout(this.saveTimer);
    const flush=()=>{
      if(this.disposed || this.focusStack.length) return;
      const s=this.snapshot(), sig=JSON.stringify(s);
      if(sig!==this.lastSaved) {this.lastSaved=sig;this.host.save(s);}
    };
    if(now) flush(); else this.saveTimer=setTimeout(flush,250);
  }
  checkpoint() {
    this.undos.push(this.snapshot());
    if(this.undos.length>60) this.undos.shift();
    this.redos=[];
  }
  history(redo) {
    const from=redo?this.redos:this.undos, to=redo?this.undos:this.redos;
    if(!from.length) return;
    to.push(this.snapshot());this.install(from.pop());
  }
  navigate(next) {
    if(!next) return;
    while(this.focusStack.length) this.exit();
    if(this.state.root) this.previous.push(this.snapshot());
    if(this.previous.length>40) this.previous.shift();
    this.future=[];this.undos=[];this.redos=[];
    this.install(next);
  }
  travel(sign) {
    if(this.focusStack.length) return this.exit();
    const from=sign===-1?this.previous:this.future, to=sign===-1?this.future:this.previous;
    if(!from.length) return;
    to.push(this.snapshot()); this.undos=[];this.redos=[];
    this.install(from.pop());
  }
  select(path) {
    if(!this.index.has(path)) return;
    if(path===this.state.root) {
      while(this.focusStack.length) this.exit();
      this.center();return;
    }
    this.navigate(initial(path,this.state));
  }
  install(state) {
    this.selected=new Set(state.selected);
    this.replace(this.index,state);
  }
  replace(index,state,retain=false) {
    this.index=index;this.state=state;
    this.view=layout(index,state);
    if(state.focus && !this.view.nodes.has(state.focus) && this.focusStack.length) return this.exit();
    this.update();
    if(!retain) {this.initialized=false;this.resize();}
    this.requestDraw();
  }
  update() {
    this.dismissPreview();
    this.back.hidden=!this.previous.length&&!this.focusStack.length;
    this.forward.hidden=!this.future.length||!!this.focusStack.length;
    this.modeBox.value=this.state.mode;this.layoutBox.value=this.state.layout;
    this.exitFocus.hidden=!this.focusStack.length;
    this.container.dataset.layout=this.state.layout;
    this.container.dataset.mode=this.state.mode;
    this.cards.clear();this.deck.replaceChildren();this.traced="";
    const {nodes,edges,limited}=this.view;
    this.empty.hidden=!!this.index.get(this.state.root);
    this.crumbKey=null;
    this.rootLabel.textContent=this.index.get(this.state.root)?.title||"New Juggl";
    const total=new Set([...nodes.values()].map(v=>v.note.path)).size;
    this.noteCount.textContent=total.toLocaleString()+(total===1?" note":" notes")+
      (total===nodes.size?"":" · "+nodes.size+" placements")+" · "+edges.length+(edges.length===1?" link":" links")+(limited?" · Branch limit reached":"");
    this.pinned=new Set(this.state.pinned);
    const hidden=this.state.hidden.length;
    this.restoreHidden.hidden=!hidden;
    this.restoreHidden.title="Show hidden notes ("+hidden+")";
    if(this.restoreHidden.lastChild?.nodeType===3) this.restoreHidden.lastChild.remove();
    this.restoreHidden.append(String(hidden));
    this.resetPositions.hidden=!this.state.positions.some(([id])=>!this.pinned.has(id));
    this.setSelection(this.selected);
  }
  clearSelection() {
    if(!this.selected.size) return false;
    this.setSelection([]);return true;
  }
  escape() {
    if(!this.preview.hidden) this.dismissPreview();
    if(this.focusStack.length) {this.exit();return true;}
    return this.clearSelection();
  }
  setSelection(ids) {
    this.selected=new Set(Array.from(ids).filter(k=>this.view.nodes.has(k)));
    const count=this.selected.size;
    this.selectionBar.hidden=!count;this.info.hidden=!!count;
    this.selectionCount.textContent=count.toLocaleString()+" selected";
    this.breadcrumbs();this.requestDraw();
  }
  breadcrumbs() {
    const target=this.view.nodes.get([...this.selected].at(-1)??this.state.focus);
    const ids=lineage(target);
    const key=ids.map(v=>v.id+v.label).join("\n");
    if(this.crumbKey===key) return;
    this.crumbKey=key;
    this.crumbs.replaceChildren();this.crumbs.hidden=ids.length<2;
    for(const v of ids) {
      if(v.parent) el(this.crumbs,"span","sep",v.dir===UP?"‹":"›");
      const jump=button(this.crumbs,v.note.title,null,()=>this.reveal(v.id));
      jump.textContent=v.label;
    }
    this.crumbs.scrollLeft=this.crumbs.scrollWidth;
  }
  reveal(id) {
    const v=this.view.nodes.get(id);
    if(!v) return;
    this.setSelection([id]);this.scale=Math.max(.9,this.scale);
    this.camera={x:v.x,y:v.y+(v.h-ABOVE)/2};
    this.requestDraw();this.stage.focus({preventScroll:true});
  }
  find() {
    const rows=Array.from(this.view.nodes.values(),v=>({id:v.id,
      title:v.label,detail:lineage(v).map(n=>n.note.title).join(" › ")+" · "+v.note.path}));
    this.host.pick("Find a visible note or branch",rows,item=>this.reveal(item.id));
  }
  focus(id,branch=false) {
    const v=this.view.nodes.get(id);
    if(!v) return;
    if(v.cycle) return this.reveal(v.cycle.id);
    this.focusStack.push({snapshot:this.snapshot(),undos:this.undos,redos:this.redos});
    this.undos=[];this.redos=[];
    let s={...this.state,focus:id,selected:[id],camera:undefined};
    if(!branch) {
      const path=new Set(lineage(v).map(t=>t.id));
      s.expanded=s.expanded.filter(([k])=>path.has(k));
    }
    s=changeBranches(s,[id],DOWN,true);
    this.install(s);
    const current=this.view.nodes.get(id);
    if(current) this.fit(true,[current,...current.children,...(current.parent?[current.parent]:[])]);
    if(current) this.camera={x:current.x,y:current.y};
  }
  exit() {
    const prev=this.focusStack.pop();if(!prev) return;
    this.undos=prev.undos;this.redos=prev.redos;this.install(prev.snapshot);
  }
  switchMode(mode) {
    if(mode===this.state.mode) return;
    while(this.focusStack.length) this.exit();
    this.checkpoint();
    const previous=this.snapshot(), other=previous.other;
    delete previous.other;
    const next=other??initial(previous.root,{...previous,mode});
    this.install({...next,mode,other:previous});
  }
  pref(k,value) {
    const s={...this.state,[k]:value};
    if(k==="layout") {
      this.checkpoint();
      this.install({...arrange(s),camera:undefined,selected:[...this.selected]});
    } else this.commit(s);
  }
  commit(state) { this.checkpoint();this.replace(this.index,state,true); }
  tidy() {this.commit(arrange(this.state));this.fit();}
  restoreNotes() {this.commit({...this.state,hidden:[]});this.fit();}
  vertices(ids) {return Array.from(ids,k=>this.view.nodes.get(k)).filter(Boolean);}
  expand(ids,dir,expand) {
    const targets=this.vertices(ids).filter(v=>!v.cycle);
    const anchor=targets[0];if(!anchor) return;
    const keys=targets.map(v=>v.id);
    this.commit(changeBranches(this.state,keys,dir,expand));
    const current=this.view.nodes.get(anchor.id);
    if(!current) return;
    this.camera.x+=current.x-anchor.x;
    this.camera.y+=current.y-anchor.y;
    if(expand) {
      const layer=[];
      for(const v of this.vertices(keys)) {
        layer.push(v);
        if(dir&UP) layer.push(...v.parents);
        if(dir&DOWN) layer.push(...v.children);
      }
      const {left,right,top,bottom}=bounds(layer);
      const w=this.stage.clientWidth-32,h=this.stage.clientHeight-32;
      const min=Math.min(.55,this.scale);
      this.scale=Math.max(min,Math.min(this.scale,w/(right-left),h/(bottom-top)));
      const x=w/2/this.scale,y=h/2/this.scale;
      this.camera.x=right-left>2*x?current.x:clamp(this.camera.x,right-x,left+x);
      this.camera.y=bottom-top>2*y?current.y+35:clamp(this.camera.y,bottom-y,top+y);
    }
    this.requestDraw();
  }


  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h) return;
    const dpr = this.win.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    if (!this.initialized) {
      this.initialized = true;
      const c=this.state.camera;
      if(c){this.camera={x:c.x,y:c.y};this.scale=c.scale;this.requestDraw();}
      else this.fit(true);
    } else this.requestDraw();
  }
  center() {
    const v = this.view.nodes.get(this.state.root);
    if (!v) {
      this.fit();
      return;
    }
    this.camera = { x: v.x, y: v.y };
    this.scale = 1;
    this.requestDraw();
  }
  fit(first = false, nodes) {
    const { left, right, top, bottom } = nodes ? bounds(nodes) : this.view;
    const fit = Math.min(1, (this.stage.clientWidth - 36) / (right - left), (this.stage.clientHeight - 36) / (bottom - top));
    if (first && fit < 0.46 && this.view.nodes.has(this.state.root)) {
      this.center();
      return;
    }
    this.scale = Math.max(fit, Number.EPSILON);
    this.camera = { x: (left + right) / 2, y: (top + bottom) / 2 };
    this.requestDraw();
  }
  zoom(scale, at = { x: 0, y: 0 }) {
    const next = clamp(scale, Math.min(0.035, this.scale), 3);
    this.camera.x += at.x * (1 / this.scale - 1 / next);
    this.camera.y += at.y * (1 / this.scale - 1 / next);
    this.scale = next;
    this.requestDraw();
  }
  command(key, ids=[...this.selected]) {
    const nodes=this.vertices(ids);
    switch(key) {
      case "e": this.expand(ids,this.state.mode==="map"?DOWN:BOTH,true);break;
      case "d": this.expand(ids,DOWN,true);break;
      case "b": this.expand(ids,UP,true);break;
      case "c": this.expand(ids,BOTH,false);break;
      case "h": {
        const hide=ids.filter(k=>k!==this.state.root&&k!==this.state.focus);
        if(hide.length) this.commit({...this.state,hidden:unique([...this.state.hidden,...hide])});
        else this.host.notice("Keep the starting or focused note visible. Collapse its branches instead.");
        break;
      }
      case "a": this.setSelection(this.view.nodes.keys());break;
      case "i": this.setSelection([...this.view.nodes.keys()].filter(k=>!this.selected.has(k)));break;
      case "n": {
        const items=new Set(), chosen=new Set(ids);
        for(const e of this.view.edges) {
          if(chosen.has(e.source.id)) items.add(e.target.id);
          if(chosen.has(e.target.id)) items.add(e.source.id);
        }
        this.setSelection(items);break;
      }
      case "p": case "u":this.commit(place(this.state,nodes,key==="p"));break;
      case "f": if(nodes.length) this.fit(false,nodes);break;
      case "v": this.fit();break;
      case "q": if(nodes.length===1) this.focus(nodes[0].id);break;
      case "t": if(nodes.length===1) this.focus(nodes[0].id,true);break;
    }
    this.stage.focus({preventScroll:true});
  }
  menu(point,id) {
    if(id&&!this.selected.has(id)) this.setSelection([id]);
    const ids=[...this.selected],nodes=this.vertices(ids), single=nodes.length===1?nodes[0]:null;
    const actions=[];
    const add=(key,name,icon)=>actions.push({key:key.toUpperCase(),name,icon,run:()=>this.command(key,ids)});
    if(single) {
      const n=single.note;
      if(single.cycle) actions.push({name:"Jump to earlier occurrence",icon:"corner-left-up",run:()=>this.reveal(single.cycle.id)});
      else {add("q","Focus note","scan"); add("t","Focus branch","git-branch");}
      if(n.path!==this.state.root) actions.push({name:"Start here",icon:"network",run:()=>this.select(n.path)});
      actions.push({name:"Open graph in new window",icon:"external-link",run:()=>this.host.openWindow(n.path)},
        {name:"Links and other locations",icon:"link",run:()=>this.related(single)},
        {name:"Set display name…",icon:"pencil",run:()=>this.host.label(n)});
    }
    if(!id) {
      add("a","Select all","square-dashed");add("i","Invert selection","flip-horizontal");
      if(ids.length) {add("n","Select neighbors","network");add("f","Fit selection","scan");}
    }
    if(ids.length) {
      const up=nodes.some(v=>v.up.length&&!(v.mask&UP)),down=nodes.some(v=>v.down.length&&!(v.mask&DOWN));
      if(down) add("d",this.state.mode==="map"?"Expand children":"Expand outgoing","arrow-down");
      if(up) add("b",this.state.mode==="map"?"Expand parents":"Expand backlinks","arrow-up");
      if(this.state.mode==="network"&&(up||down)) add("e","Expand both directions","expand");
      if(nodes.some(v=>v.mask)) add("c","Collapse selection","shrink");
      if(ids.some(k=>!this.pinned.has(k))) add("p","Pin selection","pin");
      if(ids.some(k=>this.pinned.has(k))) add("u","Unpin selection","pin-off");
      if(ids.some(k=>k!==this.state.root&&k!==this.state.focus)) add("h","Hide selection","eye-off");
    }
    this.host.menu(point,actions);
  }
  related(v) {
    const n=v.note,rows=[];
    for(const other of this.view.nodes.values()) if(other!==v&&other.note===n)
      rows.push({title:"On this map",detail:lineage(other).map(x=>x.label).join(" › "),id:other.id});
    for(const [title,list] of [["Parent",n.up],["Child",n.down],["Other backlink",n.back.filter(p=>!n.up.includes(p))],
        ["Other outgoing link",n.links.filter(p=>!n.down.includes(p))]]) for(const path of list)
      rows.push({title:title+" · "+bare(path),detail:path,path});
    if(!rows.length) return this.host.notice("No other note links here.");
    this.host.pick("Jump to a placement or read a linked note",rows,row=>row.id?this.reveal(row.id):this.host.read(row.path));
  }
  inspect() {
    this.host.inspect(this.state.root);
  }
  settings(point) {
    const s=this.state,actions=[];
    const add=(name,icon,run)=>actions.push({name,icon,run});
    if(this.undos.length) add("Undo graph change","undo",()=>this.history(false));
    if(this.redos.length) add("Redo graph change","redo",()=>this.history(true));
    if(!this.focusStack.length && s.root) add("Save view…","bookmark",()=>this.host.named(this.snapshot()));
    add("Open saved view…","book-open",()=>this.host.views(v=>this.navigate(v)));
    add("Display and navigation…","settings",()=>this.host.display(this));
    add("Inspect links and hierarchy","list-checks",()=>this.inspect());
    add("Keyboard shortcuts","keyboard",()=>this.host.help());
    if(this.focusStack.length) add("Exit focus","x",()=>this.exit());
    this.host.menu(point,actions);
  }
  activateNode(id,additive) {
    const v=this.view.nodes.get(id);if(!v) return;
    if(v.cycle&&!additive) return this.reveal(v.cycle.id);
    const next=additive?new Set(this.selected):new Set();
    if(next.has(id)) next.delete(id);else next.add(id);
    this.setSelection(next);
    if(!additive) this.host.read(v.note.path);
  }
  dismissPreview() {
    clearTimeout(this.previewTimer);this.previewId=null;
    if(this.preview) this.preview.hidden=true;
  }
  showPreview(v,anchor) {
    this.dismissPreview();
    this.previewId=v.id;
    this.previewTimer=setTimeout(async()=>{
      if(this.gesture||this.disposed||this.previewId!==v.id) return;
      const n=v.note,preview=this.preview,box=anchor.getBoundingClientRect(),parent=this.container.getBoundingClientRect();
      preview.replaceChildren();
      const heading=el(preview,"strong","preview-title");
      this.host.typeset(heading,n.title,this.state.math);
      if(n.up.length>1) el(preview,"div","preview-parents","Appears under "+n.up.map(bare).join(" · "));
      if(v.cycle) el(preview,"div","preview-parents","This link returns to an ancestor. Click to jump back.");
      if(this.state.warnings && n.missing.length) el(preview,"div","preview-warn","Unresolved down · "+n.missing.join(", "));
      if(this.state.mode==="map"&&!n.down.length&&n.links.length) el(preview,"div","preview-parents","Use ↗ to read linked notes outside the hierarchy.");
      if(this.state.previews) {
        const text=await this.host.excerpt(n.path);
        if(this.previewId!==v.id||this.disposed||this.gesture) return;
        if(text) this.host.typeset(el(preview,"div","excerpt"),text,this.state.math);
      }
      preview.hidden=false;
      preview.style.left=clamp(box.left-parent.left+box.width/2-preview.offsetWidth/2,6,Math.max(6,parent.width-preview.offsetWidth-6))+"px";
      const top=box.top-parent.top-preview.offsetHeight-10;
      preview.style.top=(top>5?top:Math.max(5,Math.min(box.bottom-parent.top+10,parent.height-preview.offsetHeight-6)))+"px";
    },480);
  }
  makeCard(v) {
    const {note,id}=v, map=this.state.mode==="map";
    const card=el(this.deck,"div","card");
    card.dataset.path=id;
    card.dataset.file=note.path;
    card.style.width=v.w+"px";card.style.marginLeft=-v.w/2+"px";
    card.dataset.level=id===this.state.root?"root":v.level<0?"up":"down";
    const activate=e=>this.activateNode(id,e.ctrlKey||e.metaKey||e.shiftKey);
    const dot=button(card,"Select "+note.title,null,activate);
    dot.classList.add("bn-dot");
    dot.title=note.path+" · "+note.up.length+" parents · "+note.back.length+" backlinks";
    dot.ondblclick=()=>{if(!v.cycle)this.expand([id],map?DOWN:BOTH,true);};
    if(this.pinned.has(id)) icon(el(card,"span","pinned"),"pin");
    const head=el(card,"div","head");
    const open=button(head,v.cycle?"Jump to "+note.title:"Open "+note.path,null,activate);
    open.classList.add("bn-name");open.removeAttribute("title");
    this.host.typeset(el(open,"span","label"),v.label,this.state.math);
    const more=button(head,"Actions for "+note.title,"more",()=>this.menu(centerOf(more),id));
    more.classList.add("bn-more");
    const marker=(label,glyph,fn,cls)=>{
      const b=button(head,label,null,fn);b.textContent=glyph;b.classList.add("bn-flag","bn-"+cls);
    };
    if(v.cycle) marker("Return to "+v.cycle.label,"↩",()=>this.reveal(v.cycle.id),"return");
    else if(map && note.up.length>1) marker("Also under "+note.up.map(bare).join(", "),"↗"+note.up.length,()=>this.related(v),"shared");
    else if(map&&!note.down.length&&note.links.length)
      marker("Links in this note · "+note.links.length,"↗",()=>this.related(v),"shared");
    if(this.state.warnings && (note.missing.length||note.broken.length))
      marker("Unresolved links · "+[...note.missing,...note.broken].join(", "),"!",()=>this.host.inspect(this.state.root,note.path),"warning");
    if(!v.cycle) {
      const links=el(card,"div","links");
      for(const [dir,list,name,glyph] of [[UP,v.up,map?"parents":"backlinks","up"],[DOWN,v.down,map?"children":"outgoing links","down"]]) {
        const count=list.length, show=!(v.mask&dir);
        const label=count?(show?"Expand ":"Collapse ")+name+" ("+count+")":"No "+name;
        const control=button(links,label,glyph,()=>this.expand([id],dir,show));
        control.disabled=!count;control.setAttribute("aria-expanded",String(!!count&&!show));
        el(control,"span","number",count.toLocaleString());
        if(count) icon(control,show?"plus":"minus");
      }
    }
    open.onpointerenter=e=>{if(e.pointerType!=="touch")this.showPreview(v,open);};
    open.onpointerleave=()=>this.dismissPreview();
    card.addEventListener("focusin",e=>{if(e.target.matches(":focus-visible")) this.trace(id,true);});
    card.addEventListener("focusout",()=>{if(this.keyboardTrace&&this.traced===id) this.trace("");});
    this.cards.set(id,card);return card;
  }


  paintBranch(ctx,edge,color,highlight) {
    const a=edge.source,b=edge.target;
    let ax=a.x,ay=a.y,bx=b.x,by=b.y;
    const horizontal=this.state.layout!=="top",leftward=bx<ax;
    const sign=horizontal?(leftward?-1:1):(by<ay?-1:1);
    if(horizontal) {
      ax+=sign*(RADIUS+3); bx-=sign*(RADIUS+3);
    } else {
      ay+=sign>0?(this.scale<.38?18:a.h-2):-15;
      by-=sign>0?15:(this.scale<.38?18:b.h-2);
    }
    const radius=clamp(4/this.scale,3,7);
    ctx.beginPath();
    if(!horizontal && sign>0 && this.scale>=.38) {
      ctx.moveTo(a.x,a.y+14);ctx.lineTo(ax,ay);
    } else ctx.moveTo(ax,ay);
    if(horizontal) {
      // Route outside the card sides before turning to the next depth.
      const mid=(ax+bx)/2+(a.w-b.w)*sign/4;
      ctx.bezierCurveTo(mid,ay,mid,by,bx,by);
    } else {
      const mid=(ay+by)/2;
      ctx.bezierCurveTo(ax,mid,bx,mid,bx,by);
    }
    ctx.lineWidth=(highlight?2.4:1.35)/Math.max(.33,this.scale);
    ctx.strokeStyle=color;
    if(a.cycle||b.cycle) ctx.setLineDash([5,5]);
    if(!horizontal && sign<0 && this.scale>=.38) ctx.lineTo(b.x,b.y+15);
    ctx.stroke();ctx.setLineDash([]);
    if(this.scale>.32) {
      ctx.beginPath();ctx.moveTo(bx,by);
      for(const d of [-1,1]) ctx.lineTo(bx+(horizontal?-sign*radius*1.6:d*radius),by+(horizontal?d*radius:-sign*radius*1.6));
      ctx.closePath();ctx.fillStyle=color;ctx.fill();
    }
  }
  overview(w,h,colors) {
    const canvas=this.mapCanvas,view=this.view;
    const width=view.right-view.left,height=view.bottom-view.top;
    const active=this.state.mini&&w>=480&&h>=290&&view.nodes.size>2&&
      (this.scale*(width+2*Math.abs(this.camera.x-(view.left+view.right)/2))>w-10||
       this.scale*(height+2*Math.abs(this.camera.y-(view.top+view.bottom)/2))>h-10);
    canvas.hidden=!active;
    if(!active) return;
    const cw=canvas.clientWidth||146,ch=canvas.clientHeight||88;
    const dpi=this.win.devicePixelRatio||1;
    const targetW=Math.round(cw*dpi),targetH=Math.round(ch*dpi);
    if(canvas.width!==targetW||canvas.height!==targetH){canvas.width=targetW;canvas.height=targetH;}
    canvas.style.bottom=(this.container.getBoundingClientRect().bottom-this.stage.getBoundingClientRect().bottom+9)+"px";
    const ctx=canvas.getContext("2d");
    ctx.setTransform(dpi,0,0,dpi,0,0);ctx.clearRect(0,0,cw,ch);
    const z=Math.min((cw-16)/width,(ch-16)/height),x=(cw-(view.right+view.left)*z)/2,y=(ch-(view.bottom+view.top)*z)/2;
    this.mapTransform={x,y,z};
    ctx.lineWidth=.7;ctx.strokeStyle=colors.edge;ctx.beginPath();
    for(const e of view.edges) {ctx.moveTo(x+z*e.source.x,y+z*e.source.y);ctx.lineTo(x+z*e.target.x,y+z*e.target.y);}
    ctx.stroke();
    for(const v of view.nodes.values()) {
      ctx.fillStyle=this.selected.has(v.id)?colors.hot:colors.dot;
      ctx.fillRect(x+z*v.x-1.4,y+z*v.y-1.4,2.8,2.8);
    }
    ctx.lineWidth=1.6;ctx.strokeStyle=colors.active;ctx.fillStyle=colors.active;
    const rect=[x+z*(this.camera.x-w/2/this.scale),y+z*(this.camera.y-h/2/this.scale),w*z/this.scale,h*z/this.scale];
    ctx.globalAlpha=.13;ctx.fillRect(...rect);ctx.globalAlpha=1;ctx.strokeRect(...rect);
  }


  trace(path, keyboard = false) {
    this.keyboardTrace = keyboard;
    if (keyboard) this.cursor = void 0;
    if (path === this.traced) return;
    this.traced = path;
    this.requestDraw();
  }
  requestDraw() {
    if(this.disposed) return;
    if (!this.frame) this.frame = this.win.requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();this.save();
    });
  }
  draw() {
    const { camera, scale, stage, canvas, view } = this;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const x = w / 2 - camera.x * scale, y = h / 2 - camera.y * scale;
    const outline = scale < 0.38;
    this.zoomText.textContent = scale < 0.01 ? "<1%" : Math.round(scale * 100) + "%";
    this.info.textContent = outline ? "Click a branch to zoom in" : "Left-drag to select  \xB7  Right-drag to pan";
    this.deck.style.setProperty("--bn-name-size", clamp(11 / scale, this.state.font, this.state.font + 4) + "px");
    this.deck.style.setProperty("--bn-count-size", clamp(10 / scale, 12, 18) + "px");
    this.deck.style.transform = "translate(" + x + "px," + y + "px) scale(" + scale + ")";
    const ctx = canvas.getContext("2d");
    const dpr = canvas.width / w;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const left = -x / scale - 130, right = (w - x) / scale + 130;
    const top = -y / scale - 140, bottom = (h - y) / scale + ABOVE;
    const style = this.win.getComputedStyle(stage);
    const color = (key) => style.getPropertyValue("--bn-" + key).trim();
    const neutral = color("edge"), active = color("active"), ink = color("ink");
    const orange = color("hot"), dot = color("dot"), tip = color("tip");
    const source = this.traced;
    const neighbors = new Map();
    const roles = ["", "parent", "child", "reciprocal"];
    const colors = { source: orange, child: orange, parent: color("parent"), reciprocal: color("reciprocal") };
    const rim = color("reciprocal-rim");
    const shown = /* @__PURE__ */ new Set();
    const selected = this.selected;
    const drawHead = (head) => {
      ctx.moveTo(head.left.x, head.left.y);
      ctx.lineTo(head.tip.x, head.tip.y);
      ctx.lineTo(head.right.x, head.right.y);
      ctx.closePath();
    };
    const paint = (edge, role, line) => {
      if(edge.tree) {
        this.paintBranch(ctx,edge,colors[role]||neutral,!!colors[role]);return;
      }
      const { source: a, target: b } = edge;
      if (Math.min(a.y, b.y) > bottom + 82 || Math.max(a.y, b.y) < top || Math.min(a.x, b.x) > right + 118 || Math.max(a.x, b.x) < left - 118) return;
      if (line === void 0) line = arrow(a, b, scale, edge.secondary);
      if (!line) return;
      const { start, arc, base } = line;
      const highlight = colors[role];
      const width = highlight ? Math.max(3.2, 1.35 / scale) : Math.max(1.65, 0.6 / scale);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      if (arc) ctx.bezierCurveTo(arc[0].x, arc[0].y, arc[1].x, arc[1].y, base.x, base.y);
      else ctx.lineTo(base.x, base.y);
      if (line.reverse && rim) {
        ctx.strokeStyle = rim;
        ctx.lineWidth = width + 1.8 / scale;
        ctx.stroke();
      }
      ctx.strokeStyle = highlight || neutral;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.beginPath();
      drawHead(line);
      if (line.reverse) drawHead(line.reverse);
      if (line.reverse && rim) {
        ctx.strokeStyle = rim;
        ctx.lineWidth = 1.8 / scale;
        ctx.stroke();
      }
      ctx.fillStyle = highlight || tip;
      ctx.fill();
    };
    // Only the directed edges determine the role, even after dragging or re-layout.
    for (const edge of view.edges) {
      const a = edge.source.id, b = edge.target.id;
      if (source !== a && source !== b) {
        paint(edge);
        continue;
      }
      const path = source === a ? b : a;
      const direction = source === a ? DOWN : UP;
      const neighbor = neighbors.get(path);
      if (neighbor) neighbor.mask |= direction;
      else neighbors.set(path, { edge, mask: direction });
    }
    if (neighbors.size && this.state.mode==="network") spaceIncoming(view.nodes.get(source), neighbors, scale);
    for (const { edge, mask, line } of neighbors.values()) paint(edge, roles[mask], line);
    for (const [path, v] of view.nodes) {
      if (v.x < left || v.x > right || v.y < top || v.y > bottom) continue;
      const role = path === source ? "source" : roles[neighbors.get(path)?.mask || 0];
      if (outline) {
        ctx.beginPath();
        ctx.arc(v.x, v.y, Math.max(RADIUS, 1 / scale), 0, Math.PI * 2);
        ctx.fillStyle = colors[role] || (selected.has(path) ? active : dot);
        ctx.fill();
        if (role === "reciprocal" && rim) {
          ctx.strokeStyle = rim;
          ctx.lineWidth = 1 / scale;
          ctx.stroke();
        }
        if (selected.has(path)) {
          ctx.strokeStyle = active;
          ctx.lineWidth = 1.5 / scale;
          ctx.stroke();
        }
        const important=selected.has(path)||path===this.state.root||v.level===1||role;
        if(scale>.22||important) {
          ctx.fillStyle=ink;ctx.textAlign="center";
          const px=important?Math.min(14/scale,48):Math.min(10/scale,32);
          ctx.font="600 "+px+"px system-ui";
          if(scale>.1 || selected.has(path)||path===this.state.root)
            ctx.fillText(v.label,v.x,v.y+px+15,v.w-8);
        }
      } else {
        const card = this.cards.get(path) ?? this.makeCard(v);
        card.style.left = v.x + "px";
        card.style.top = v.y + "px";
        if (role && card.dataset.trace !== role) card.dataset.trace = role;
        else if (!role && card.dataset.trace) delete card.dataset.trace;
        const isSelected = selected.has(path);
        if (card.classList.contains("bn-selected") !== isSelected || !card.firstElementChild.hasAttribute("aria-pressed")) {
          card.classList.toggle("bn-selected", isSelected);
          card.firstElementChild.setAttribute("aria-pressed", String(isSelected));
        }
        shown.add(path);
      }
    }
    for (const [path, card] of this.cards) {
      if (shown.has(path)) continue;
      if (this.traced === path) this.trace("");
      card.remove();
      this.cards.delete(path);
    }
    this.overview(w,h,{active,edge:neutral,dot,hot:orange});
    if (this.cursor && !this.gesture && !this.pointers.size) {
      const { x: x2, y: y2 } = this.cursor;
      const el2 = stage.ownerDocument.elementFromPoint(x2, y2);
      if (el2 && stage.contains(el2)) {
        const box = stage.getBoundingClientRect();
        this.trace(this.nodeAt(el2, { x: x2 - box.left - box.width / 2, y: y2 - box.top - box.height / 2 }));
      } else this.trace("");
    }
  }
  world(p) {
    return { x: this.camera.x + p.x / this.scale, y: this.camera.y + p.y / this.scale };
  }
  nodeAt(target, point) {
    if (this.scale >= 0.38) return target.closest(".bn-card")?.dataset.path || "";
    const world = this.world(point);
    let distance = 10 / this.scale, path = "";
    for (const [p, v] of this.view.nodes) {
      const d = Math.hypot(v.x - world.x, v.y - world.y);
      if (d < distance) {
        distance = d;
        path = p;
      }
    }
    return path;
  }
  bind() {
    const stage = this.stage;
    const local = (e) => {
      const box = stage.getBoundingClientRect();
      return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 };
    };
    const cancelHold = () => clearTimeout(this.touchTimer);
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (this.gesture) return;
      this.trace("");
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1);
      this.zoom(this.scale * Math.exp(clamp(-dy * 2e-3, -1, 1)), local(e));
    }, { passive: false });
    stage.oncontextmenu = (e) => {
      if (this.empty.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const path = this.nodeAt(e.target, local(e));
      if (path && !this.suppressClick && !this.gesture?.moved && this.gesture?.kind !== "pan") {
        cancelHold();
        this.menu({ x: e.clientX, y: e.clientY }, path);
      }
    };
    stage.onpointerdown = (e) => {
      if (this.empty.contains(e.target)) return;
      cancelHold();
      this.suppressClick = false;
      this.cursor = void 0;
      const point = local(e), target = e.target;
      const path = this.nodeAt(target, point);
      if (e.button === 2 && path) return;
      if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      this.pointers.set(e.pointerId, point);
      if (this.pointers.size > 1) {
        this.suppressClick = true;
        this.gesture = void 0;
        this.marquee.hidden = true;
        stage.setPointerCapture(e.pointerId);
        return;
      }
      const touch = e.pointerType === "touch";
      const v = this.view.nodes.get(path);
      const control = target.closest(".bn-links,.bn-more,.bn-flag");
      const pan = e.button === 1 || e.button === 2 || this.space || touch && !path;
      const kind = pan ? "pan" : control ? "tap" : path ? "move" : "box";
      this.gesture = {
        kind,
        id: e.pointerId,
        origin: point,
        last: point,
        path,
        start: { x: v?.x || 0, y: v?.y || 0 },
        previous: this.selected,
        additive: e.shiftKey || e.ctrlKey || e.metaKey,
        group: kind==="move" && path ? this.vertices(this.selected.has(path)?this.selected:[path]).map(v=>[v.id,v.x,v.y]):[],
        moved: false
      };
      if (kind === "pan" || kind === "box") {
        stage.focus({ preventScroll: true });
        stage.setPointerCapture(e.pointerId);
        e.preventDefault();
      } else if (!target.closest(":disabled")) target.setPointerCapture(e.pointerId);
      if (touch && path) this.touchTimer = setTimeout(() => {
        this.suppressClick = true;
        this.gesture = void 0;
        this.menu({ x: e.clientX, y: e.clientY }, path);
      }, 480);
    };
    stage.onpointerleave = () => {
      this.cursor = void 0;
      this.trace("");
    };
    stage.onpointermove = (e) => {
      const now = local(e);
      const old = this.pointers.get(e.pointerId);
      if (!old) {
        if (e.pointerType !== "touch") {
          this.cursor = { x: e.clientX, y: e.clientY };
          this.trace(this.nodeAt(e.target, now));
        }
        return;
      }
      this.pointers.set(e.pointerId, now);
      const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(old.x - other.x, old.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        if (before > 1 && after > 1) this.zoom(this.scale * after / before, other);
        return;
      }
      const g = this.gesture;
      if (!g || g.id !== e.pointerId) return;
      if (!g.moved && Math.hypot(now.x - g.origin.x, now.y - g.origin.y) < 4) return;
      cancelHold();
      this.suppressClick = true;
      this.trace("");
      if (!g.moved) {
        g.moved = true;
        stage.setPointerCapture(e.pointerId);
        if (g.kind === "pan" || g.kind === "move") stage.classList.add("bn-dragging");
      }
      if (g.kind === "pan") {
        this.camera.x -= (now.x - g.last.x) / this.scale;
        this.camera.y -= (now.y - g.last.y) / this.scale;
      } else if (g.kind === "move") {
        for(const [id,x,y] of g.group) {
          const v=this.view.nodes.get(id);
          if(v){v.x=x+(now.x-g.origin.x)/this.scale;v.y=y+(now.y-g.origin.y)/this.scale;}
        }
      } else if (g.kind === "box") {
        const a = this.world(g.origin), b = this.world(now);
        const box = this.marquee;
        box.hidden = false;
        box.style.left = stage.clientWidth / 2 + Math.min(g.origin.x, now.x) + "px";
        box.style.top = stage.clientHeight / 2 + Math.min(g.origin.y, now.y) + "px";
        box.style.width = Math.abs(now.x - g.origin.x) + "px";
        box.style.height = Math.abs(now.y - g.origin.y) + "px";
        const found = new Set(g.additive ? g.previous : []);
        for (const [path, v] of this.view.nodes) if (inside(v, a, b)) found.add(path);
        this.setSelection(found);
      }
      g.last = now;
      this.requestDraw();
    };
    const finish = (e) => {
      if (e.type === "lostpointercapture" && stage.hasPointerCapture(e.pointerId)) return;
      if (!this.pointers.delete(e.pointerId)) return;
      cancelHold();
      this.marquee.hidden = true;
      stage.classList.remove("bn-dragging");
      const g = this.gesture;
      if (!g || g.id !== e.pointerId) return;
      this.gesture = void 0;
      if (g.moved && g.kind === "move") {
        if(e.type==="pointercancel") this.replace(this.index,this.state,true);
        else this.commit(place(this.state,this.vertices(g.group.map(item=>item[0]))));
        stage.focus({ preventScroll: true });
      } else if (!g.moved && e.type === "pointerup" && e.button === 0 && !this.suppressClick) {
        if (this.scale < 0.38) {
          if (g.path) this.activateNode(g.path, g.additive);
          this.camera = this.world(g.origin);
          this.zoom(0.85);
        } else if (g.kind === "box" && !g.additive) this.setSelection([]);
      }
    };
    stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = finish;
    stage.addEventListener("click", (e) => {
      if (this.suppressClick && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    stage.onkeyup = (e) => {
      if (e.key === " ") this.space = false;
    };
    stage.onblur = () => {
      this.space = false;
    };
    stage.onkeydown = (e) => {
      const shortcut=e.key.toLowerCase();
      if((e.ctrlKey||e.metaKey)&&!e.altKey&&["z","y","f"].includes(shortcut)){
        e.preventDefault();e.stopPropagation();
        if(shortcut==="f") this.find(); else this.history(shortcut==="y"||e.shiftKey);
        return;
      }
      if(e.altKey&&["ArrowLeft","ArrowRight"].includes(e.key)){
        e.preventDefault(); e.stopPropagation();this.travel(e.key==="ArrowLeft"?-1:1);return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      const path = target.closest(".bn-card")?.dataset.path;
      if (e.key === "ContextMenu" || e.key === "F10" && e.shiftKey) {
        e.preventDefault();
        this.menu(centerOf(target), path);
        return;
      }
      if (e.key === " " && target === stage) {
        this.space = true;
        e.preventDefault();
        return;
      }
      const key = e.key.toLowerCase();
      const chosen = this.selected.size ? [...this.selected] : path ? [path] : [];
      if (["a", "i", "v"].includes(key) || chosen.length && ["d","b","q","t","e", "c", "h", "p", "u", "n", "f"].includes(key)) {
        this.command(key, chosen);
      } else switch (e.key) {
        case "Escape":
          this.escape();
          break;
        case "+":
        case "=":
          this.zoom(this.scale * 1.25);
          break;
        case "-":
          this.zoom(this.scale / 1.25);
          break;
        case "0":
          this.fit();
          break;
        case "Home":
          this.center();
          break;
        case "ArrowLeft":
          this.camera.x -= 95 / this.scale;
          break;
        case "ArrowRight":
          this.camera.x += 95 / this.scale;
          break;
        case "ArrowUp":
          this.camera.y -= 95 / this.scale;
          break;
        case "ArrowDown":
          this.camera.y += 95 / this.scale;
          break;
        default:
          return;
      }
      this.requestDraw();
      e.preventDefault();
      e.stopPropagation();
    };
  }
};

// src/main.ts
var VIEW = "branch-notes-hierarchy";
var PickNote = class extends import_obsidian.FuzzySuggestModal {
  constructor(app, choose) {
    super(app);
    this.choose = choose;
    this.setPlaceholder("Choose a starting note\u2026");
  }
  getItems() {
    return this.app.vault.getMarkdownFiles();
  }
  getItemText(file) {
    return file.path.replace(/\.md$/i, "");
  }
  onChooseItem(file) {
    this.choose(file.path);
  }
};
// Dialogs are local to the active graph. They never change Markdown files.
class ListPicker extends import_obsidian.FuzzySuggestModal {
  constructor(app,title,rows,choose) {
    super(app); this.rows=rows;this.choose=choose;this.setPlaceholder(title);
  }
  getItems(){return this.rows;}
  getItemText(row){return row.title+" "+row.detail;}
  renderSuggestion(match,box) {
    const row=match.item;
    el(box,"strong","result-name",row.title); el(box,"div","result-info",row.detail);
  }
  onChooseItem(row){this.choose(row);}
}
function panel(app,title,fill) {
  const modal=new import_obsidian.Modal(app);
  modal.onOpen=()=>{
    const content=modal.contentEl;
    content.classList.add("bn-panel");
    el(content,"h2","panel-title",title);
    fill(content,()=>modal.close());
  };
  modal.onClose=()=>modal.contentEl.replaceChildren();
  modal.open();return modal;
}
function action(parent,title,fn,primary=false) {
  const b=el(parent,"button","action",title);b.type="button";b.onclick=fn;
  if(primary)b.classList.add("mod-cta");return b;
}
function editText(app,title,description,current,placeholder,submit) {
  panel(app,title,(box,close)=>{
    el(box,"p","hint",description);
    const field=el(box,"input","field");field.type="text";field.value=current;field.placeholder=placeholder;
    field.setAttribute("aria-label",title);
    const help=el(box,"div","hint");
    const bar=el(box,"div","panel-bar");
    const save=()=>{const message=submit(field.value.trim());if(message)help.textContent=message;else close();};
    action(bar,"Cancel",close);action(bar,"Save",save,true);
    field.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();save();}};
    field.focus();field.select();
  });
}
function displayPanel(app,tree) {
  panel(app,"Display and navigation",(box,close)=>{
    const s=tree.state;
    const row=(label,detail)=>{
      const line=el(box,"label","pref"),info=el(line,"div","pref-info");
      el(info,"strong","pref-label",label);el(info,"div","hint",detail);
      return line;
    };
    if(s.mode==="map") {
      const line=row("Branch order","Use the order in each note’s down property or sort by title.");
      const order=el(line,"select","pref-field");
      for(const [key,label] of [["source","As written"],["alpha","Alphabetical"]]) el(order,"option","item",label).value=key;
      order.value=s.order;order.onchange=()=>tree.pref("order",order.value);
    }
    const size=row("Label size","Base text size, independent of graph zoom.");
    const font=el(size,"select","pref-field");
    for(let n=12;n<=22;n++) el(font,"option","item",n+" px").value=String(n);
    font.value=String(s.font);font.onchange=()=>tree.pref("font",Number(font.value));
    for(const [k,label,desc] of [
      ["aliases","Short names","Use graph-label or the first alias when available. A custom display name takes priority."],
      ["math","Math labels","Render LaTeX between dollar signs in labels and previews."],
      ["previews","Note previews","Hover over a title for the full name and a short excerpt."],
      ["mini","Minimap","Show a clickable overview on larger panes when the graph extends off screen."],
      ["siblings","Show siblings in focus","Include notes with the same immediate parent."],
      ["warnings","Link warnings","Mark unresolved links. Inspect the details without editing notes."]
    ]) {
      const toggle=el(row(label,desc),"input","toggle"); toggle.type="checkbox";toggle.checked=s[k];
      toggle.onchange=()=>tree.pref(k,toggle.checked);
    }
    const bar=el(box,"div","panel-bar");action(bar,"Done",close,true);
  });
}
function inspectPanel(app,index,root,read,only) {
  panel(app,"Graph inspector",(box,close)=>{
    el(box,"p","hint",only?"Review links from "+bare(only):"Following down properties from "+(root?bare(root):"the starting note")+". Shared notes, cycles and alternate routes can be intentional. Choose a result to read the source.");
    const line=el(box,"div","filters");
    const scope=el(line,"select","pref-field");
    scope.setAttribute("aria-label","Scope");
    if(only) el(scope,"option","option","Selected note").value="one";
    if(root) el(scope,"option","option","Starting folder").value="local";
    el(scope,"option","option","Whole vault").value="all";
    const kind=el(line,"select","pref-field");kind.setAttribute("aria-label","Relationship");
    const field=el(box,"input","field");field.type="search";field.placeholder="Filter results…";
    const summary=el(box,"div","hint");summary.setAttribute("role","status");
    const results=el(box,"div","results");
    let all=[],limit=80;
    const render=()=>{
      const search=field.value.trim().toLowerCase();
      const filtered=all.filter(item=>(!kind.value||item.type===kind.value)&&
        (!search||(item.type+" "+item.path+" "+item.text).toLowerCase().includes(search)));
      summary.textContent=filtered.length?filtered.length+" results · Read only":"No matching issues or relationships";
      results.replaceChildren();
      for(const item of filtered.slice(0,limit)) {
        const result=action(results,"",()=>{close();read(item.path);});
        result.classList.add("bn-result");result.title=item.path;
        el(result,"strong","result-name",item.type+" · "+bare(item.path));
        el(result,"span","result-info",item.text);
      }
      if(filtered.length>limit) action(results,"Show more",()=>{limit+=80;render();});
    };
    function reload() {
      all=inspectGraph(index,root,scope.value==="local");
      if(scope.value==="one") all=all.filter(x=>x.path===only);
      kind.replaceChildren();el(kind,"option","option","All relationships").value="";
      const counts=new Map();
      for(const item of all) counts.set(item.type,(counts.get(item.type)||0)+1);
      for(const [type,count] of counts) el(kind,"option","option",type+" ("+count+")").value=type;
      render();
    }
    scope.onchange=reload;kind.onchange=field.oninput=()=>{limit=80;render();};reload();
  });
}
function showKeys(app) {
  panel(app,"New Juggl shortcuts",(box,close)=>{
    for(const [key,text] of [
      ["E","Expand children in Mind Map or both directions in Network"],
      ["D / B","Expand children / parents or outgoing links / backlinks"],
      ["C / H","Collapse / hide the selection"],["Q / T","Focus a note / its open branch"],["Esc","Leave focus or clear selection"],
      ["Ctrl F","Find a note in this graph"],["Alt ← / →","Previous / next starting point"],["Ctrl Z / Y","Undo / redo a graph edit"],
      ["P / U","Pin / unpin"],["A / I / N","Select all / invert / select neighbors"],["F / V","Fit selection / fit all"],
      ["Home","Center the starting note"],["Arrows / + / −","Pan / zoom"],["Drag","Select an area or move selected notes together"],
      ["Shift + click","Add to or remove from the selection"],["Right-drag","Pan the graph"],["Right-click","Actions for a note or selection"]
    ]) {const item=el(box,"div","shortcut");el(item,"kbd","key",key);el(item,"span","shortcut-text",text);}
    const bar=el(box,"div","panel-bar");action(bar,"Done",close,true);
  });
}
function typeset(node,label,enabled) {
  node.textContent=label;
  if(!enabled || !/\$[^$]+\$/.test(label) || !import_obsidian.renderMath) return;
  const render=()=>{
    if(!node.isConnected) return;
    const fragment=node.ownerDocument.createDocumentFragment();
    let i=0;
    for(const match of label.matchAll(/\$\$([^$]+)\$\$|\$([^$\n]+)\$/g)) {
      fragment.append(label.slice(i,match.index));
      try { fragment.append(import_obsidian.renderMath((match[1]||match[2]).trim(),false)); }
      catch { fragment.append(match[0]); }
      i=match.index+match[0].length;
    }
    fragment.append(label.slice(i));
    node.replaceChildren(fragment);
    return import_obsidian.finishRenderMath?.();
  };
  Promise.resolve(import_obsidian.loadMathJax?.()).then(render).catch(()=>{node.textContent=label;});
}
async function excerpt(app,path) {
  try {
    const f=app.vault.getAbstractFileByPath(path);if(!f) return "";
    let text=(await app.vault.cachedRead(f)).replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,"").slice(0,5000);
    text=text.replace(/!\[\[[^\]]*\]\]/g,"").replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,(_,file,alias)=>alias||file)
      .replace(/^\s*(?:[#>]+[ \t]*)+/gm,"").replace(/\*\*/g,"").replace(/\[![^\]]+\]/g,"").replace(/\n{3,}/g,"\n\n").trim();
    return text.length>330?text.slice(0,330)+"…":text;
  } catch {return "";}
}


// Each leaf owns its graph, viewport and paired reader. Only the last active view is a fallback.
class TreeView extends import_obsidian.ItemView {
  constructor(leaf,plugin) {
    super(leaf);this.plugin=plugin;this.reading=Promise.resolve();this.readRequest=0;
    this.scope=new import_obsidian.Scope(this.app.scope);
    this.scope.register([],"Escape",()=>{if(this.tree?.escape())return false;});
    // Register these here as Obsidian can handle application shortcuts before a pane sees keydown.
    const bind=(mods,key,run)=>this.scope.register(mods,key,e=>{
      if(!this.tree||e?.target?.closest?.("input,textarea,[contenteditable=true]"))return;
      run(this.tree);return false;
    });
    bind(["Mod"],"f",t=>t.find());
    bind(["Mod"],"z",t=>t.history(false));
    bind(["Mod","Shift"],"z",t=>t.history(true));
    bind(["Mod"],"y",t=>t.history(true));
    bind(["Alt"],"ArrowLeft",t=>t.travel(-1));
    bind(["Alt"],"ArrowRight",t=>t.travel(1));
  }
  getDisplayText(){return this.plugin.manifest.name;}
  getViewType(){return VIEW;}
  getIcon(){return "network";}
  getState(){
    return {readerId:this.readerId,graph:this.tree?.persistent()??this.pending};
  }
  async setState(state,result) {
    const restored=restore(state?.graph);
    if(restored) {
      this.pending=restored;
      if(this.tree) this.tree.install(restored);
    }
    if(typeof state?.readerId==="string") this.readerId=state.readerId;
    await super.setState(state,result);
  }
  async onOpen() {
    const p=this.plugin, app=this.app, index=p.index;
    const start=this.pending??p.startFor(this.leaf);
    this.tree=new Tree(this.contentEl,index,start,{
      choose:()=>new PickNote(app,path=>this.go(path)).open(),
      openWindow:path=>void p.openWindow(path),
      read:path=>this.readNote(path),
      save:state=>{p.remember(state,this);app.workspace.requestSaveLayout();},
      notice:text=>new import_obsidian.Notice(text),
      menu:(point,actions)=>{
        const menu=new import_obsidian.Menu();
        for(const action of actions) {
          const title=action.key?action.name+" ("+action.key+")":action.name;
          menu.addItem(item=>item.setIcon(action.icon).setTitle(title).onClick(action.run));
        }
        menu.showAtPosition(point,this.contentEl.ownerDocument);
      },
      pick:(title,rows,choose)=>new ListPicker(app,title,rows,choose).open(),
      help:()=>showKeys(app),
      display:tree=>displayPanel(app,tree),
      inspect:(root,only)=>inspectPanel(app,index,root,path=>this.readNote(path),only),
      typeset,excerpt:path=>excerpt(app,path),
      label:n=>editText(app,"Display name","Applies to all placements of this note. Leave blank to restore its default name. Include $…$ for math.",index.labels.get(n.path)||"",n.title,text=>{
        if(text) index.labels.set(n.path,text);else index.labels.delete(n.path);
        p.refreshViews();p.persist();
      }),
      named:state=>editText(app,"Save view","Save the current root, branches, pins, selection and zoom.","",bare(state.root),name=>{
        if(!name) return "Enter a name.";
        if(p.named.has(name)) return "Choose another name, or use Update in Open saved view.";
        p.named.set(name,copy(state));p.persist();
        new import_obsidian.Notice("Saved "+name);
      }),
      views:choose=>panel(app,"Saved views",(box,close)=>{
        if(!p.named.size) el(box,"p","hint","Use Save view to keep a map and its current zoom here.");
        for(const [name,state] of p.named) {
          const line=el(box,"div","saved");
          const info=el(line,"div","saved-info");
          const b=action(info,name,()=>{close();choose(restore(copy(state)));});
          b.disabled=!index.has(state.root);
          el(info,"div","hint",(b.disabled?"Unavailable · ":"")+bare(state.root)+" · "+(state.mode==="map"?"Mind Map":"Network"));
          const update=action(line,"Update",()=>{
            if(update.textContent!=="Confirm update") {update.textContent="Confirm update";return;}
            p.named.set(name,copy(this.tree.persistent()));p.persist();close();
          });
          update.disabled=!this.tree.state.root||!!this.tree.focusStack.length;
          const remove=action(line,"Remove",()=>{
            if(remove.textContent!=="Confirm removal"){remove.textContent="Confirm removal";return;}
            p.named.delete(name);p.persist();line.remove();
          });
        }
      })
    },this.leaf.getContainer().win);
    p.views.add(this);
    this.registerEvent(app.workspace.on("css-change",()=>this.tree?.requestDraw()));
  }
  go(path) {
    if(!this.tree)return;
    if(!this.plugin.index.has(path)) this.plugin.index.refresh(path);
    this.tree.select(path);
  }
  async onClose() {
    ++this.readRequest;this.tree?.destroy();this.plugin.views.delete(this);
    this.tree=undefined;
  }


  readNote(path) {
    const request = ++this.readRequest;
    this.reading = this.reading.then(async () => {
      if (request !== this.readRequest) return;
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof import_obsidian.TFile)) {
        new import_obsidian.Notice("This note is no longer available.");
        return;
      }
      const workspace = this.app.workspace;
      const inSidebar = workspace.rightSplit && this.leaf.getRoot() === workspace.rightSplit;
      const group = this.leaf.parent;
      const siblings = group.parent?.direction === "vertical" ? group.parent.children : [];
      const index = siblings.indexOf(group);
      const neighbors = [siblings[index - 1], siblings[index + 1]];
      let reader = this.readerId ? workspace.getLeafById(this.readerId) : null;
      if (!reader || (inSidebar ? reader.getRoot() !== workspace.rootSplit : !neighbors.includes(reader.parent)) || reader.getViewState().pinned ||
          !["markdown", "empty"].includes(reader.getViewState().type)) {
        if (inSidebar) {
          // Keep the narrow sidebar for the graph. Give it a reader in the main workspace.
          const tabs = workspace.getMostRecentLeaf(workspace.rootSplit)?.parent;
          reader = tabs ? workspace.createLeafInParent(tabs, tabs.children.length) : workspace.getLeaf("tab");
        } else {
          const adjacent = neighbors.find(tabs =>
            tabs?.type === "tabs" && tabs.children.some(leaf =>
              ["markdown", "empty"].includes(leaf.getViewState().type)));
          reader = adjacent
            ? workspace.createLeafInParent(adjacent, adjacent.children.length)
            : workspace.createLeafBySplit(this.leaf, "vertical", true);
        }
        this.readerId = reader.id;
        workspace.requestSaveLayout();
      }
      await reader.openFile(file, { active: false, state: { mode: "preview" } });
      if (!reader.view.containerEl.isShown()) await workspace.revealLeaf(reader);
    }).catch(() => new import_obsidian.Notice("Could not show the note beside the graph."));
  }
};
class BranchNotes extends import_obsidian.Plugin {
  constructor(...args) {
    super(...args);
    this.last=null;this.saving=Promise.resolve();
    this.launches=new WeakMap();
    this.views=new Set();this.named=new Map();
  }
  startFor(leaf) {
    const path=this.launches.get(leaf);
    return path?initial(path,this.last):restore(copy(this.last))??initial();
  }


  async openWindow(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian.TFile)) {
      new import_obsidian.Notice("This note is no longer available.");
      return;
    }
    if (import_obsidian.Platform.isMobile) {
      new import_obsidian.Notice("Opened in a new tab. Separate windows require Obsidian Desktop.");
      return this.show(file, "tab");
    }
    return this.show(file, "window");
  }
  remember(state,view) {
    if(!this.last || this.app.workspace.activeLeaf===view.leaf || this.views.size<=1 ||
       this.app.workspace.activeLeaf?.view?.getViewType?.()!==VIEW) {
      this.last=copy(state);this.persist();
    }
  }
  persist() {
    const data={schema:2,last:this.last,named:[...this.named],labels:[...this.index.labels]};
    const snapshot=copy(data);
    this.saving=this.saving.then(()=>this.saveData(snapshot)).catch(()=>{
      new import_obsidian.Notice("New Juggl could not save your views.");
    });
  }
  refreshViews() {
    for(const view of this.views) if(view.tree) view.tree.replace(this.index,view.tree.state,true);
  }
  renameAll(from,to) {
    const states=new Set([this.last,...this.named.values()]);
    for(const view of this.views) {
      const t=view.tree;if(!t)continue;
      for(const s of [t.state,...t.previous,...t.future,...t.undos,...t.redos])states.add(s);
      for(const focus of t.focusStack) for(const s of [focus.snapshot,...focus.undos,...focus.redos]) states.add(s);
      t.state.selected=[...t.selected];
    }
    for(const s of states) rename(s,from,to);
    for(const view of this.views) if(view.tree)view.tree.selected=new Set(view.tree.state.selected);
    for(const [k,v] of [...this.index.labels]) if(k===from||k.startsWith(from+"/")){
      this.index.labels.delete(k);this.index.labels.set(to+k.slice(from.length),v);
    }
    this.persist();
  }
  async onload() {
    const data=await this.loadData();
    this.last=restore(data?.schema===2?data.last:data);
    this.index=new VaultGraph(this.app);
    const pairs=a=>Array.isArray(a)?a.filter(p=>Array.isArray(p)&&typeof p[0]==="string"):[];
    for(const [name,state] of pairs(data?.named)) {
      const s=restore(state);
      if(s) this.named.set(name,s);
    }
    this.index.labels=new Map(pairs(data?.labels).filter(([,value])=>typeof value==="string"));
    const dirty=new Set(),mc=this.app.metadataCache,vault=this.app.vault;
    let timer,full=false,closed=false;
    const flush=()=>{
      clearTimeout(timer);
      if(closed||(!full&&!dirty.size))return;
      if(full)this.index.reset();
      else for(const path of dirty)this.index.refresh(path);
      dirty.clear();full=false;this.refreshViews();
    };
    const update=(file,rebuild=false)=>{
      if(closed)return;
      if(rebuild)full=true;
      else if(file?.extension==="md") dirty.add(file.path);
      else return;
      clearTimeout(timer);timer=setTimeout(flush,160);
    };
    this.register(()=>{closed=true;clearTimeout(timer);});
    this.registerEvent(mc.on("changed",file=>update(file)));
    this.registerEvent(mc.on("resolve",file=>update(file)));
    this.registerEvent(mc.on("resolved",flush));
    this.registerEvent(vault.on("create",file=>{
      if(file.extension!=="md")return;
      // A new note can satisfy a previously unresolved short name or a plain down entry.
      if(!this.index.has(file.path))this.index.set(file.path,blankNote(file.path));
      for(const source of this.index.values()) if(source.missing.length||source.broken.length) dirty.add(source.path);
      update(file);
    }));
    this.registerEvent(vault.on("delete",file=>{
      const old=this.index.get(file.path);
      if(old) for(const p of [...old.up,...old.back])dirty.add(p);
      update(file,!!file.children);
    }));
    this.registerEvent(vault.on("rename",(file,oldPath)=>{
      if(file.extension!=="md"&&!file.children)return;
      this.renameAll(oldPath,file.path);
      // A path move can change the resolution of ambiguous links throughout the vault.
      update(file,true);
    }));
    this.app.workspace.onLayoutReady(()=>update(null,true));


    this.registerView(VIEW, (leaf) => new TreeView(leaf, this));
    // Obsidian uses the original registration title as the saved ribbon position key.
    const ribbon = this.addRibbonIcon("network", "Open New Juggl", () => void this.show(this.app.workspace.getActiveFile()));
    ribbon?.setAttribute("aria-label", "New Juggl");
    this.addCommand({ id: "open-tree", name: "Open hierarchy for current note", callback: () => void this.show(this.app.workspace.getActiveFile()) });
    this.addCommand({ id: "resume-tree", name: "Resume last hierarchy", callback: () => void this.show(null) });
    this.addCommand({ id: "choose-note", name: "Choose starting note", callback: () => {
      new PickNote(this.app, (path) => void this.show(this.app.vault.getFileByPath(path))).open();
    } });
    const menus = /* @__PURE__ */ new WeakSet();
    const openMenu = (menu, file) => {
      if (!(file instanceof import_obsidian.TFile) || file.extension.toLowerCase() !== "md" || menus.has(menu)) return;
      menus.add(menu);
      menu.addItem(item => {
        item.setTitle("New Juggl").setIcon("network");
        const options = [
          ["Open", "reuse", "network"],
          ["Open in new tab", "tab", "plus-square"],
          ["Open in new tab group", "split", "separator-vertical"],
          ["Open in side panel", "side", "panel-right"]
        ];
        if (!import_obsidian.Platform.isMobile) options.push(["Open in new window", "window", "picture-in-picture-2"]);
        const populate = submenu => {
          for (const [title, destination, icon] of options) {
            submenu.addItem(choice => choice.setTitle(title).setIcon(icon)
              .onClick(() => this.show(file, destination)));
          }
        };
        if (typeof item.setSubmenu === "function") populate(item.setSubmenu());
        else item.onClick(event => {
          const popup = new import_obsidian.Menu();
          populate(popup);
          popup.showAtMouseEvent(event);
        });
      });
    };
    this.registerEvent(this.app.workspace.on("file-menu", openMenu));
    this.registerEvent(this.app.workspace.on("editor-menu", (menu, _editor, info) => openMenu(menu, info?.file)));
  }
  async show(file, destination = "reuse") {
    const workspace = this.app.workspace;
    const path = file?.extension?.toLowerCase() === "md" ? file.path : null;
    if (path && this.app.vault.getAbstractFileByPath(path) !== file) {
      new import_obsidian.Notice("This note is no longer available.");
      return;
    }
    let leaf;
    try {
      if (destination === "reuse" || destination === "side") {
        const root = destination === "side" ? workspace.rightSplit : workspace.rootSplit;
        const matches = workspace.getLeavesOfType(VIEW).filter(l => l.getRoot() === root);
        leaf = matches.includes(workspace.activeLeaf) ? workspace.activeLeaf : matches[0];
        if (leaf) {
          await workspace.revealLeaf(leaf);
          if (path) leaf.view.go(path);
          return;
        }
      }
      leaf = destination === "side" ? workspace.getRightLeaf(false)
        : workspace.getLeaf(destination === "reuse" ? "tab" : destination);
      if (!leaf) throw new Error("No workspace pane available");
      if (path && !this.index.has(path)) this.index.refresh(path);
      if (path) this.launches.set(leaf, path);
      try {
        await leaf.setViewState({ type: VIEW, active: true });
        await workspace.revealLeaf(leaf);
        if (destination === "window") leaf.view.tree?.bindWindow(leaf.getContainer().win);
      } finally {
        this.launches.delete(leaf);
      }
    } catch (error) {
      console.error("New Juggl could not open the graph", error);
      new import_obsidian.Notice("Could not open the New Juggl graph here.");
    }
  }
};

module.exports=BranchNotes;
