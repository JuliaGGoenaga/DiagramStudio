# Diagram Studio — agent instructions (Claude Code, Codex, Copilot, Cursor…)

This folder is a diagram editor. Figures live in `diagrams/` and its sub-folders (e.g. `diagrams/Chapter 2/fig_workflow.json`), which the user organises from the app; the app (`node server.mjs` → http://localhost:5178) shows them and **reloads automatically when you save a file**.

**Before creating or editing a diagram, read `PROMPT.md`**: it holds the JSON schema, the variants and the design rules. Follow it exactly.

How to work here:
1. The user's current selection and request are in `diagrams/.selection.json` (`file`, `selected` ids, `request`). When the user says "this", "the selected boxes" or "apply my request", use that file.
2. Edit the diagram JSON file in place (`diagrams/<name>.json`). Keep ids, positions and texts you were not asked to change. Write valid JSON only (no comments).
3. To create a new figure, write `diagrams/<short_name>.json`; it appears in the app's list. If the user gives a reference image, reproduce its structure with the variants of `PROMPT.md` (don't copy colours literally: map them to dark / light / accent roles).
4. Do not edit `js/`, `index.html` or `app.css` unless the user asks to change the app itself.
5. Copies of earlier versions are kept automatically in `diagrams/.history/`.
6. After a change, say in one line what changed. If you can look at the page (a browser preview), check it for overlaps and crossing arrows.
