# Cera

Named after the Roman wax tablet: write, smooth it over, write again.

**Just draw.** A shared whiteboard for rough thinking — with people in a meeting, or with your AI agent.

![A meeting board: hand sketches, a note, a formula and a small diagram drawn by an agent](docs/images/hero.png)

Don't write it all out. Sketch the idea, circle it, draw an arrow, talk it over.
Making it concrete comes later — that's what your agent is for.

## What it's for

- **Meetings.** Open a board, drop the link into Discord, and sketch together while you talk. Everyone draws live; no accounts.
- **Working with an agent.** Ask Claude Code, Codex or Antigravity to put a background on the board (a diagram, axes, a picture) and draw over it by hand. When you're done, the agent reads the board — or you save the drawing and hand it over — and turns the rough idea into something real.
- **Rough → concrete.** Select a scribble — a handwritten formula, a boxes-and-arrows sketch — and press **✦ Ask AI**. Your agent session puts a neat version beside it; anyone presses *Replace* or *Discard*. No API key: the agent you already use does the reading ([how it works](docs/guide.md#rough--concrete)).
- **Text and math too.** Type a note, or write a formula in LaTeX ($p(x\mid y) \propto p(y\mid x)\,p(x)$).

```mermaid
flowchart LR
    P["People in a meeting<br/>(talking on Discord)"] -- "draw by hand" --> B(("Cera"))
    A["Your agent<br/>(Claude Code · Codex · Antigravity)"] -- "puts a background,<br/>adds a diagram" --> B
    B -- "reads the board,<br/>or you save and hand it over" --> A
    A --> C["Something concrete:<br/>code, a doc, a figure"]
```

![Sketching over a background the agent put on the board](docs/images/agent-background.png)

## Get started

Install it into your agent:

```
# Claude Code
/plugin marketplace add Joonoh991119/cera
/plugin install cera@cera

# Codex
codex plugin marketplace add Joonoh991119/cera
codex plugin add cera@cera

# Antigravity
agy plugin install https://github.com/Joonoh991119/cera
```

Then just ask:

> "Open a whiteboard and give me the link."
> "Put a 2×2 grid on the board so we can sort these ideas."
> "Read what we drew and turn it into a plan."

You get an invite link (draw together) and, if you want, a view-only link. The board closes itself after 12 hours; your drawings stay on your computer.

<img src="docs/images/phone.png" alt="The same board on a phone" width="260">

Works on phones and tablets too. Korean and English (switch from the menu).

## What Cera adds

The drawing canvas is the [Excalidraw](https://github.com/excalidraw/excalidraw) editor. Cera is what is built around it:

- **A link, not an account.** One command starts a small Python server (standard library only) and gives you an invite link. Invite keys can be changed at any time, and the board closes itself.
- **Agents that edit with care.** Agents read the board as text in which every element carries a version, and a change to an element's text or colour, or a delete, is refused if a person changed that element after the read. What a person wrote is not overwritten silently.
- **Rough → concrete, on the board.** A person points at a sketch and asks; the agent sees it as a picture (handwriting is drawn with thin strokes so it stays legible) and puts a proposal beside the original. People choose *Replace*, *Keep both* or *Discard*.
- **Made for pens, phones and Korean.** Hold to straighten a stroke, smoothing, pause to snap a shape, pages, follow mode, a phone text bar and 11 Korean fonts.

## Good to know

- Needs Python 3.9+, and [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) for links that work outside your computer (`brew install cloudflared`).
- Anyone with the invite link can draw. Share it with the people you mean to.
- Formerly *tempboard*: your boards move to `~/.cera` on the first run, and the old `tempboard` command still works.
- Want an always-on board on your own domain, agent tokens, importing files, or the full CLI? See the **[guide](docs/guide.md)**.

## License

MIT — see [LICENSE](LICENSE). Built on [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT); third-party notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
