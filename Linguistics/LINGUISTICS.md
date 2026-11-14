---
entry_type: project
down:
  - "[[Categories|Categories]]"
  - "[[Linguistics Inbox|Inbox]]"
tags:
  - linguistics
---

## Browse

- [[Categories|Categories]] · Follow the mind map from a branch to its words and expressions.
- [[Linguistics Inbox|Inbox]] · Capture new vocabulary and expressions here.

## Vocabulary

```base
filters:
  and:
    - '(file.inFolder("Linguistics/Entries") || file.inFolder("Linguistics/Family"))'
    - 'file.ext == "md"'
properties:
  note.categories:
    displayName: Categories
  note.books:
    displayName: Books
  file.name:
    displayName: Entry
  note.entry_type:
    displayName: Type
views:
  - type: table
    name: Collected entries
    filters: 'file.inFolder("Linguistics/Entries")'
    order:
      - file.name
      - categories
      - books
    sort:
      - property: file.name
        direction: ASC
  - type: table
    name: All entries
    order:
      - file.name
      - entry_type
      - categories
      - books
    sort:
      - property: file.name
        direction: ASC
  - type: table
    name: Family pages
    filters: 'entry_type == "family"'
    order:
      - file.name
      - entry_type
      - categories
      - books
    sort:
      - property: file.name
        direction: ASC
  - type: table
    name: The Screwtape Letters
    filters: 'books && books.contains("The Screwtape Letters")'
    order:
      - file.name
      - entry_type
      - categories
      - books
    sort:
      - property: file.name
        direction: ASC
  - type: table
    name: Mythos
    filters: 'books && books.contains("Mythos")'
    order:
      - file.name
      - entry_type
      - categories
      - books
    sort:
      - property: file.name
        direction: ASC
  - type: table
    name: Chains and weaving in Mythos
    filters: 'file.hasLink("Linguistics/Categories/Chains and weaving.md") && books && books.contains("Mythos")'
    order:
      - file.name
      - entry_type
      - categories
      - books
    sort:
      - property: file.name
        direction: ASC
  - type: table
    name: Personal concepts
    filters: 'origin == "personal"'
    order:
      - file.name
      - entry_type
      - categories
      - books
    sort:
      - property: file.name
        direction: ASC
```

## Filing an entry

Follow the [[Linguistics Protocol|Linguistics protocol]] when filing Inbox words and expressions. It defines the Flout layout, family-page creation, and the nested Source tree.

Describe a mnemonic scene on the category where you want to recall it. One image can serve several entries. You choose the scene unless you explicitly delegate it. The existing Luck illustration provides the style reference for painterly realism, restrained color, soft light, and closely observed textures.
