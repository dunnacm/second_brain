---
entry_type: protocol
---

# Filing from the Linguistics Inbox

Start by reading this protocol and opening the current `Linguistics/Entries/Flout.md` in source mode. Flout sets the visible layout, down to the indentation and emphasis of its examples. Compare `Linguistics/Family/Flouter.md` for the same layout on a dictionary-discovered relative. These two files and the rules below are the handoff for any assistant continuing the project.

## Resuming in another chat

The working vault is `second_brain`. Open `Linguistics/LINGUISTICS.md` for the project hub and `Linguistics/Categories.md` for the current Obsidian hierarchy. The EdrawMind files are in `C:\Users\dunnc\OneDrive\Desktop\mind_map\Academic\Linguistics`. Check the files there when resuming, since the user also edits maps in EdrawMind.

| Work to resume | Starting file | Decision as of November 26, 2026 |
| --- | --- | --- |
| Standalone grammar map | `Conjunctions and prepositions.mm` | The two main branches are Prepositions and Conjunctions. Each word-list category opens directly to its words or expressions. Examples and finer distinctions belong in topic notes. Apply this throughout the map. For instance, *Addition and alternatives* opens to *and*, *or*, and *nor*. |
| Proposed vocabulary reorganization | `Linguistics - proposed categories.emmx` and its FreeMind preview `Linguistics - proposed categories.mm` | Eight relationship categories and a Word classes and usage guide were prepared for review. Adoption in Obsidian is still the user's decision. Check the native EdrawMind copy for edits before revising the proposal. |
| Current vocabulary project | `Linguistics/LINGUISTICS.md` in the vault and `Linguistics graph.mm` on the Desktop | The exported graph follows the live vault. Use the session-close procedure below to refresh it. The separate grammar map has its own contents and editing history. |

## Intake

When an Inbox word or expression has no supplied origin, ask **“Where did you learn this word or expression?”** For a batch, ask which items share an origin. Use an origin already supplied. A book title and author are sufficient to start. A remembered section or phrase can help locate the passage. Keep the item in the Inbox until its origin is confirmed, or identify it as a personal comparison term when the user says so.

## Entry and family pages

Search Entries and Family for the headword, expression, and spelling variants. Reuse an existing page when it fits. Append a new encounter if the same word occurs in another work.

Consult Merriam-Webster for the relevant sense, grammatical use, listed derivatives, compounds, and expressions. Follow related entries to verify family membership. Keep ordinary inflections in the headword’s Forms inventory. Create pages for verified distinct relatives within the relevant scope. Alphabetical proximity is a lead to investigate. Record unresolved candidates and identify any supplementary dictionary used.

File each independently collected word, expression, or personal comparison term under the appropriate existing category or categories. Put the category links in the entry’s `categories` property and the entry in each category’s `down` list.

Add a second category to a collected entry when it provides a distinct way to recall it, such as through an image and through its meaning in the passage. Record both links on the entry and in the respective categories’ down lists.

File a dictionary-discovered relative under its immediate lexical parent. Put the relative in that parent’s `down` list. Omit `categories` and `books` from the relative, and omit the relative from every category’s `down` list. Apply this at every depth. The paths *Pride and ridicule → Flout → Flouter* and *Expulsion and surrender → Yield → Unyielding → Unyieldingly* illustrate the rule. The category tree follows these links automatically.

If the user later encounters a family word independently, record that encounter on the existing note, retain its family relationship, and apply the category and source rules for independently collected entries. Keep a single note for the word and sense. Add a book to `books` only when the particular word or expression was encountered in it.

## Titles

Enclose expression filenames and visible link labels in one pair of straight single quotation marks. Use full-width brackets for placeholders. For example, the expression title is 'Drive out ［someone］'. Use the current note title as the link target. Omit the aliases property on all Linguistics notes. Ordinary single-word entries and compound-noun terms use their headwords as titles.

## Flout layout

The user-edited *Flout* page is the reference. Use the following main sections in this order.

1. Write `## Meaning:`. For each grammatical use, write a third-level heading, then a concise definition beginning with a colon and a space on the next line. Give a matching usage example immediately below it, indented by one tab. Italicize the word or expression as used, including its inflected form. Write illustrative sentences without an attribution label. Use quotation marks and attribute an example to a source only when its exact wording and origin have been verified. Keep register and field labels such as *obsolete* or *finance* with the grammatical heading.
2. Write `## Source:` on every page. Fill it only with that entry’s own encounter. Leave the body completely empty when there is no encounter to cite. This includes dictionary-discovered family words and the personal comparison concepts. Retain `origin: personal` on the latter.
3. Write `## Synonyms:`. For each candidate, start a bullet with the comparison word in plain uppercase and explain its particular emphasis. On the next line, indent one usage example by a tab and italicize the comparison word in context. Leave a blank line between candidates. These usage illustrations may be original. The user chooses which synonyms to keep. Identify technical neighbors or explanatory wording as such.

Merriam-Webster is the default dictionary. Consult it during research and omit its URLs and routine attribution lines from every lexical page, including Flout. Preserve the user’s wording, their chosen comparisons, and their literary quotations. Keep optional inflection inventories, derivation details, and supplementary dictionary references in an Obsidian comment delimited by `%%` after Synonyms. Keep any uncertainty that affects a meaning visible beside that meaning.

For example, a new family page can use this body. The indentation before each usage sentence is a tab.

```markdown
## Meaning:

### Noun
: someone who openly disregards a rule or custom
	A habitual *flouter* of the dress code, he arrived in slippers.

## Source:

## Synonyms:

- SCOFFER emphasizes ridicule or disbelief.
	The village *scoffer* laughed at the warning.
```

## Source tree

Use an indented bullet list in the order **author → book → section → excerpt**. Use a chapter, letter, foreword, or epigraph as the location. If only the book is known, stop at the book until a section can be verified. Omit exact page numbers and PDF links. Emphasize the word or expression as it appears in the excerpt.

- C. S. Lewis
    - *The Screwtape Letters*
        - Epigraph attributed to Martin Luther
            - “yield to texts of Scripture”

Group encounters from the same section under one branch. Add another branch for a different section, work, or author. If the passage is unavailable, retain its known origin and record that the wording needs verification. For other media, use the creator, work, and episode or scene when known. A parent’s excerpt belongs on the parent alone. Dictionary research and original usage examples do not supply an encounter.

## Categories and the project hub

The Categories page uses the nested indented bullet-list Map of Meaning template from Assets & Resources. Render the existing down hierarchy. Show a shared branch under each parent and stop recursion when a branch returns to an ancestor. The nested list uses expandable branches and clickable names. Branches start collapsed and their open state is remembered for the current Obsidian session. An included root starts open. The shared MOC.js renderer caches page lookups, resolves references from their parent pages, preserves sibling order, and identifies missing references. The down properties supply graph links.

Every category page uses the same expandable MOC.js renderer as Categories. Place the view below the category description and above any mnemonic scene. Use the nested style, clickable links, collapsible branches, and includeRoot set to false. The view follows the category's down links through its words and their family pages. Its open state is tracked separately for each category. Maintain the hierarchy in down properties. Category pages have no Entries subtitle. Refine a category name when it is vague or misrepresents its contents. Preserve mnemonic cues in the category description when renaming a page. Update names, link labels, properties, parent links, and embedded Base filters together.

Keep the Base embedded in LINGUISTICS. Its first view, Collected entries, shows Entry, Categories, and Books for notes in Linguistics/Entries. The protocol's only internal connection is to LINGUISTICS. The user describes mnemonic scenes unless the task is expressly delegated. Follow the Luck image's style unless instructed otherwise.

## Before filing is complete

Compare the rendered entry with Flout and check its expression quotation marks, link targets, and Base visibility. Starting at the category, expand the collected word and follow its relatives to the last level. Each dictionary-only relative should appear through its lexical parent, have an empty Source section, and contain a usage example. Check that encounter excerpts and book properties belong to the word on the page and that no lexical note contains a Merriam-Webster link. Resolve discrepancies before clearing the processed item from the Inbox.

## Closing each Linguistics session

After saving the final notes of every Linguistics session, refresh the EdrawMind export before sending the closing message. Run the following from the root of the second_brain vault, including on days when the hierarchy appears unchanged.

```powershell
python "Linguistics/export_graph.py"
```

The exporter writes the current hierarchy in FreeMind format to C:\Users\dunnc\OneDrive\Desktop\mind_map\Academic\Linguistics\Linguistics graph.mm. Use this Desktop file for EdrawMind. It also refreshes the matching copy at Linguistics/Linguistics graph.mm so the export remains included in the Git history. It follows the hub, the ordered down links and the mnemonic links. Resolve user edits from a returned EdrawMind outline against the previous export and the live notes before refreshing the map. A shared note appears under each applicable parent. The exporter reads the generated file back and checks its topics and branches against the project before replacing the previous export.

Check that the command succeeds. If it reports a broken link, circular branch or unreachable note, inspect the reported location and rerun after resolving it. If the intended placement requires the user's judgment, identify the affected note and report that the previous export is still in place.

Verify that both copies match, and provide the refreshed Desktop file in the session handoff. To use it, select **Import → FreeMind** in EdrawMind and choose **Linguistics graph.mm**. Make hierarchy changes in the vault so future exports include them.
