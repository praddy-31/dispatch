# Dispatch

Dispatch is a Mac menu-bar app for reading new arXiv papers and your own news feeds.

<!-- Hero GIF goes here (docs/media/hero.gif) once it is recorded. -->

## About

Keeping up with research often means opening arXiv's listing pages, reading formulas as raw
LaTeX, and copying citations by hand. News sits somewhere else, and a paper worth a second
look is easy to lose.

Dispatch puts both in one app on your Mac. The day's papers appear with their maths
typeset, and what you have already fetched stays there to read and search, even without a
connection.

## Privacy

There is no account, analytics or tracking. Dispatch keeps its data on your Mac. It connects only to:

- the RSS and Atom feeds you add;
- arXiv (`rss.arxiv.org`, `export.arxiv.org`, `arxiv.org`) for papers, author searches,
  citations and PDFs;
- `doi.org` for citations and papers added by DOI, and the registration agency it forwards to,
  such as Crossref;
- only when you use them, the Zotero app on your Mac (`127.0.0.1:23119`), `api.zotero.org`
  and `api.semanticscholar.org`.

Settings → Data → Network log lists the hosts of the last 7 days. API keys stay in the macOS
Keychain. iCloud sync, off by default, copies your topics, saved papers, notes, tags and read
state to iCloud Drive.

## Reading the day's papers

Click the menu-bar icon, choose **Open Dispatch**, and press ⌘T to pick topics. Move with `j`
and `k`, save with `s`, and copy BibTeX with `b`. Press `?` to see every key.

## Installation

You need an Apple silicon Mac with macOS 13 (Ventura) or later.

```sh
brew trust --cask praddy-31/tap/dispatch     # Homebrew 7 asks this once for other taps
brew install --cask praddy-31/tap/dispatch
```

You can instead download the `.dmg` from the
[latest release](https://github.com/praddy-31/dispatch/releases/latest) and drag Dispatch to
Applications.

Dispatch is not notarised, which means Apple has not checked it, so macOS blocks a downloaded
copy the first time. Allow it in **System Settings → Privacy & Security → Open Anyway**.
[Other ways, and updating](docs/GUIDE.md#installing-and-updating).

## Highlights

- Daily arXiv papers for the subject groups or categories you pick, narrowed by keywords.
- Any RSS or Atom feed, grouped into your topics, with repeated stories shown once.
- BibTeX or RIS for one paper or many, a live `.bib` file, and Send to Zotero.
- Offline search over everything fetched, including your notes and tags.
- Followed authors and watched keywords are marked when new papers arrive.
- Keyboard control throughout, with a command palette on ⌘K.

## Limits

Dispatch runs only on Apple silicon Macs, and its daily paper lists come from arXiv alone. It
ships with a few starter research topics and no news feeds. Fetching needs a connection. Some
LaTeX accents in abstracts still show as source text.

## Documentation

| Document | What it covers |
|---|---|
| [Guide](docs/GUIDE.md) | first run, features, keys, search, integrations, your data, building |
| [Architecture](docs/ARCHITECTURE.md) | modules, data on disk, every host contacted |
| [Contributing](CONTRIBUTING.md) | tests and rules for a pull request |

Bug reports and ideas are welcome as [issues](https://github.com/praddy-31/dispatch/issues).

## Acknowledgements

Thank you to arXiv for use of its open access interoperability. Dispatch is not affiliated
with or endorsed by arXiv. It is built with [Tauri](https://tauri.app),
[KaTeX](https://katex.org), SQLite and other open work, listed in the
[credits](docs/GUIDE.md#credits).

## Licence

[MIT](LICENSE)
