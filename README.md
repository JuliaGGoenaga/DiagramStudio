# Diagram Studio

A small, dependency-free editor for **clean, editable research figures** (workflows, methods, architectures). Each figure is a **JSON** file (boxes, groups, arrows, texts) drawn as SVG with a shared **theme** (font, colours by meaning, hierarchy). An AI drafts the first version, you refine it by hand, and you export **SVG**, **PNG** (transparent, ×1–×8) or **PowerPoint** with native, editable shapes.

Interface in **Spanish and English** (button at the top right). No build step, no API keys.

## Two ways to use it

| | Browser (static, e.g. GitHub Pages) | Local · with a coding agent |
|---|---|---|
| Open | the Pages URL, or any static server | `node server.mjs` → http://localhost:5178 |
| AI | *Copy prompt* → paste into Copilot / ChatGPT / Claude → *Paste reply* | Claude Code, GitHub Copilot (VS Code) or Codex edit `diagrams/*.json`; the view **reloads by itself** |
| Where figures are saved | in **your browser** (localStorage) — plus *Download JSON*, or *Link file* (Chrome/Edge) to keep a `.json` on disk in sync | in `diagrams/` on **your computer** (with backups in `diagrams/.history/`) |

Nothing is uploaded anywhere unless you choose to: each person's figures stay in their own browser or on their own computer.

### Sync across computers (GitHub Gist)

The **Gist** button keeps all your figures, folders and images in a **secret Gist** in your own GitHub account and syncs them at the moments that matter (when the app opens, when you switch figure and when you leave the tab; not while you edit, so it uses few of GitHub's 5000 calls an hour; reads of an unchanged Gist are free), in both the browser and the local version.

1. Create a token at [github.com/settings/tokens/new](https://github.com/settings/tokens/new?scopes=gist&description=Diagram%20Studio): *Classic*, tick only **gist**.
2. Click **Gist**, paste the token and leave the ID empty: the app creates the Gist.
3. On another computer or browser, paste the same token and the Gist ID.

The newest version of each figure wins; deletions and moves travel too. Images go to a second secret Gist, one file per image. The token is stored only in your browser and only sent to GitHub. Secret Gists are not listed anywhere, but anyone with the link can open them.

Each figure is one readable `.json` file in the Gist (folders are joined with `__`, e.g. `Chapter 2__fig_workflow.json`). The Gist also holds `_selection.json` (open figure, selected ids, your request) and `_instructions.md` (how an AI agent should edit the figures).

### AI agents on the Gist (no local server)

Any AI client that speaks MCP can edit your figures through **GitHub's MCP server**, limited to Gists: `https://api.githubcopilot.com/mcp/x/gists` (tools `get_gist`, `update_gist`…). In VS Code + Copilot sign in with GitHub; in Claude Code or other clients use a GitHub token with the `gist` scope. Then, in the app, open **Ask the AI → B**, select what you want to change, write the request and click **Send to the Gist and copy message**; paste the message into your AI. The app checks the Gist every 20 seconds for 10 minutes after sending and picks up the edited figure (⌘Z undoes it); figure files the agent creates appear in the list.

### Local (recommended)

```bash
git clone https://github.com/JuliaGGoenaga/DiagramStudio.git
cd DiagramStudio
node server.mjs          # Node 18+, no npm install needed
```

Open http://localhost:5178. In your coding agent's chat ask, e.g., *“in the open figure, put the selected boxes in a row”*. The agent reads `AGENTS.md` / `CLAUDE.md` / `.github/copilot-instructions.md` and `PROMPT.md` (schema and design rules). The figure you have open and your selection are written to `diagrams/.selection.json`, so “the selected boxes” just works.

You can also attach a **photo of a hand sketch** or a screenshot of a reference figure and ask the agent to rebuild it.

### Browser only

Serve the folder (`python3 -m http.server`) or publish it on GitHub Pages (*Settings → Pages → Deploy from branch → main / root*). Then use the **Ask the AI** tab: write the request → *Copy prompt* → paste it into a chat (attach your sketch if you have one) → copy the reply → *Paste reply*.

## Editing

- Toolbar: insert boxes, images, groups, labels; connect, duplicate, layers (front/back), align and distribute.
- Click to select · Shift-click or the multiple-selection button to add · drag on empty space or inside a group to select by area.
- Double-click to edit text · arrows move 1 px (Shift 8 px) · ⌘Z / ⇧⌘Z · ⌘D duplicate.
- **Properties**: text, sizes, colour by meaning, alignment, arrow sides and labels.
- **Theme**: font, sizes, corners, line widths and colours for the whole figure. “Colours by meaning” gives each concept (variables, constraints, objectives, simulation, ML…) the same colour in every figure.
- Left panel: your figures, organised in folders (drag to move, double-click to rename).
- The **?** button explains everything inside the app.

## Files

- `index.html`, `app.css`, `js/` — the app (plain ES modules).
- `server.mjs` — optional local server: file API, live reload, history (Node, no dependencies).
- `PROMPT.md` — instructions for any AI (JSON schema, variants, design rules).
- `AGENTS.md`, `CLAUDE.md`, `.github/` — instructions for coding agents.
- `examples/` — a generic example figure.
- `vendor/pptxgen.bundle.js` — PptxGenJS, for PowerPoint export.

## Acknowledgements

Diagram Studio was built from scratch, but it learned a lot from these open-source projects — thank you to their authors:

- **[PptxGenJS](https://github.com/gitbrent/PptxGenJS)** by **Brent Ely** (MIT) — bundled for the PowerPoint export.
- **[eraser-diagrams](https://github.com/eraserlabs/eraser-diagrams)** by **Eraser** (MIT) — the idea of a diagram defined as data, with the visual system kept separate and groups and connections as first-class elements.
- **[diagram-design](https://github.com/cathrynlavery/diagram-design)** by **Cathryn Lavery** (MIT) — design guidance: one or two focal accents, no shadows, explicit orthogonal elbows.
- **[drawio-design](https://github.com/MitchStares/drawio-design)** by **Mitch Stares** (MIT) — design rules for clean diagrams generated by AI.
- **[next-ai-draw-io](https://github.com/DayuanJiang/next-ai-draw-io)** by **Dayuan Jiang** (Apache-2.0) — selecting shapes and asking the AI to change only those, plus version history.

No code from these projects is copied except PptxGenJS, which is included under its MIT license (`vendor/pptxgenjs-LICENSE`).

## License

MIT — see [LICENSE](LICENSE).
