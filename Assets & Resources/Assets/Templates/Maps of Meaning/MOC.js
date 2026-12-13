// Shared Map of Meaning renderer for Dataview.
// input.style is "nested" or "tree". Nested maps can use collapsible branches.
const options = { style: "nested", includeRoot: true, links: true, collapsible: false, ...input };
const root = dv.current();
if (!root?.file) return;

const collapsible = options.style === "nested" && options.collapsible;
const stateKey = JSON.stringify(["moc-open", dv.app.vault.getName(), root.file.path, options.includeRoot]);

function readOpenState() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(stateKey));
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

const openState = collapsible ? readOpenState() : {};

function rememberBranch(key, open) {
  const state = readOpenState();
  state[key] = open;
  sessionStorage.setItem(stateKey, JSON.stringify(state));
}

const pageCache = new Map();
const childCache = new Map();

function pageAt(path) {
  if (!pageCache.has(path)) pageCache.set(path, dv.api.page(path, root.file.path));
  return pageCache.get(path);
}

function resolve(reference, sourcePath) {
  const raw = typeof reference === "string" ? reference : reference?.path;
  if (!raw) return null;
  const path = raw.trim().replace(/^\[\[|\]\]$/g, "").split("|")[0].split("#")[0];
  if (!path) return null;

  const file = dv.app.metadataCache.getFirstLinkpathDest(path, sourcePath);
  if (file) return { path: file.path, name: file.basename ?? file.name, exists: true };
  return { path, name: path.split("/").pop().replace(/\.md$/, ""), exists: false };
}

function childrenOf(node) {
  if (!node.exists) return [];
  if (childCache.has(node.path)) return childCache.get(node.path);

  const page = pageAt(node.path);
  const children = [];
  const siblings = new Set();
  for (const reference of dv.array(page?.down ?? [])) {
    const child = resolve(reference, node.path);
    if (!child || siblings.has(child.path)) continue;
    siblings.add(child.path);
    children.push(child);
  }
  childCache.set(node.path, children);
  return children;
}

function appendName(parent, node, cycle) {
  const label = options.links ? document.createElement("a") : document.createElement("span");
  label.textContent = node.name;
  if (options.links) {
    label.className = node.exists ? "internal-link" : "internal-link is-unresolved";
    label.dataset.href = node.path;
    label.setAttribute("href", node.path);
  }
  label.title = node.path;
  parent.appendChild(label);
  if (!node.exists) parent.append(" (missing)");
  if (cycle) parent.append(" ↩");
}

function renderNode(parent, node, ancestors, prefix = "", last = true, top = true) {
  const cycle = ancestors.has(node.path);
  const children = cycle ? [] : childrenOf(node);
  const item = options.style === "tree" ? parent : document.createElement("li");
  if (options.style === "tree") item.append(prefix + (top ? "" : last ? "└── " : "├── "));

  let branchContainer = item;
  if (collapsible && children.length) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const branchKey = JSON.stringify([...ancestors, node.path]);
    details.open = Object.hasOwn(openState, branchKey) ? openState[branchKey] : options.includeRoot && top;
    details.addEventListener("toggle", () => rememberBranch(branchKey, details.open));
    appendName(summary, node, false);
    details.appendChild(summary);
    item.appendChild(details);
    branchContainer = details;
  } else {
    appendName(item, node, cycle);
    item.classList.add("moc-leaf");
  }

  if (options.style === "tree") item.append("\n");
  else parent.appendChild(item);
  if (!children.length) return;
  const branch = new Set(ancestors);
  branch.add(node.path);

  const list = options.style === "tree" ? parent : document.createElement("ul");
  if (options.style !== "tree") branchContainer.appendChild(list);
  const nextPrefix = prefix + (top ? "" : last ? "    " : "│   ");
  children.forEach((child, index) =>
    renderNode(list, child, branch, nextPrefix, index === children.length - 1, false));
}

const output = document.createElement(options.style === "tree" ? "pre" : "div");
output.className = collapsible ? "moc-tree moc-tree-collapsible" : "moc-tree";
const list = options.style === "tree" ? output : document.createElement("ul");
if (options.style !== "tree") output.appendChild(list);

const rootNode = { path: root.file.path, name: root.file.name, exists: true };
pageCache.set(rootNode.path, root);
if (options.includeRoot) {
  renderNode(list, rootNode, new Set());
} else {
  const children = childrenOf(rootNode);
  children.forEach((child, index) =>
    renderNode(list, child, new Set([rootNode.path]), "", index === children.length - 1));
}
dv.container.replaceChildren(output);
