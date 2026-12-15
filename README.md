# Public Copy

Many writers' journals in one place, each as its own source, rendered in the reader's tab by jekyll-enough. Nothing
here scales with writers or pieces: no account, no repository per writer, no submodule per piece, no build.

A writer keeps their journal on their own device (the journal engine's maker) and sends a git bundle; an area journal
that cooks `_intermediates/` sends those. Whoever carries it here takes it in:

```sh
bin/take.mjs NAME SOURCE     # SOURCE: a bundle or a checkout; one commit per take
bin/serve.mjs                # read it locally
npm test                     # the smoke test, and take's own test
```

| path | what |
| --- | --- |
| `NAME/` | a journal, byte for byte the tree it was sent as (ejected pieces stay elsewhere, and are listed) |
| `NAME.jsonl` | that journal's log: one line per take, with its source commit, tree, when it was made and when taken |
| `copy.jsonl` | every take, one line each |
| `index.html`, `404.html`, `_redirects` | the shell, at every address |
| `lib/client/` | the tab: route, read the logs, render |
| `lib/jekyll-enough/`, `_includes/` | copied in by `bin/vendor` from `.jekyll-enough` and `.journal-engine`; change them upstream |
| `.github/actions/advance-target` | for a workspace that pins this repository: move the pin only to a commit that passes `bin/check.mjs` |

The front page lists what was written by the week it was written, whenever it arrived. A journal with its own
`index.md` is shown through it; one without is listed by its pages. A writer's own `_includes/` come before the
engine's. Every layout is this site's.

`bin/check.mjs` holds each journal to the tree its log names, and renders every page.

A sender's files are served from this origin, so nothing of theirs runs here: the body is set with `innerHTML`, the
shell frames nothing, and `_headers` sandboxes any `.html` or `.svg` opened directly.
