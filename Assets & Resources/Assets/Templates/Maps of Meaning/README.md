# Expandable Maps of Meaning

MOC.js renders a note’s `down` hierarchy. It works with notes anywhere in this vault. Each note supplies its children, so a category can lead to words and a word can lead to its family pages.

## Add a tree to a note

Add links to the note’s immediate children in its properties. For example, a subject note could begin with the following.

```yaml
---
down:
  - "[[Folder/First topic]]"
  - "[[Folder/Second topic]]"
---
```

Give those topic notes their own `down` lists when they have children. Then paste this block into the subject note, or insert the existing nested-list template.

```dataviewjs
await dv.view("Assets & Resources/Assets/Templates/Maps of Meaning/MOC", {
  style: "nested",
  includeRoot: false,
  links: true,
  collapsible: true
});
```

Click an arrow to expand a branch. Click a name to open the linked note. Open branches are remembered during the current Obsidian session. An included root starts open.

## Options

| Option | Effect |
|---|---|
| `style: "nested"` | A nested list with the vault’s MOC styling. |
| `style: "tree"` | A tree drawn with text connectors, as in the mind-map template. |
| `includeRoot: false` | Start with the current note’s children. |
| `includeRoot: true` | Include the current note as the first node. |
| `links: true` | Make note names clickable. |
| `links: false` | Render names as plain text. |
| `collapsible: true` | Give nested-list branches disclosure arrows. |

The view follows explicit `down` links in their existing order. A shared note appears beneath each parent. A circular link is shown with a return arrow and that branch stops expanding. Missing targets remain visible so they can be repaired.

## Files and settings

- `MOC.js` is the shared renderer. Both templates call it.
- `MOCs (nested indented bullet point style).md` supplies the expandable view.
- `MOCs (mind map style).md` supplies the text tree.
- The active `moc-tree` CSS snippet in Obsidian supplies indentation guides and disclosure styling.

Dataview and its JavaScript queries must be enabled. They are enabled in the current vault. Copy the call into another folder’s index note and set that note’s `down` links to use the same renderer there.
