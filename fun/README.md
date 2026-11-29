# fun

A small card in a dotted frame, for any terminal: a real quote with a tiny visualization of the idea,
a goofy goat trading card, or a flashcard. One file, Python 3 standard library, macOS and Linux.

```
fun                  one card, by odds (mind 4 : goat 1 : card 1)
fun mind|goat|card   one card from that deck
fun --at-most 30m    show one only if none was shown in the last 30 minutes (for shell start-up)
fun off | on         stop or restart the automatic cards here and in lens
fun stats            deck sizes and how many cards are left before a repeat
fun weights mind=4 goat=1 card=1
```

- **Packs** are JSON files `{"kind": "mind" | "goat" | "card", "items": [...]}`, read from `$FUN_PACKS`
  (colon-separated), `~/.config/fun/packs`, and the packs that ship with lens
  (`claude/plugins/lens/packs`). Drop your own pack into `~/.config/fun/packs` to add a deck.
- **No repeats:** each deck is dealt from a shuffled order until it runs out (`~/.local/state/fun`).
- **Off:** `fun off` writes `~/.config/fun/off`. Automatic cards (shell start-up, lens in Claude Code)
  stop; asking with `fun` still shows one. In Claude Code, `/nofun` and `/fun` flip the same switch.
- **Any shell:** `profile/fun.sh` puts `fun/bin` on `PATH` and shows one card at most every
  `$FUN_EVERY` (default `30m`) when an interactive bash starts; `FUN_QUIET=1` skips it. For zsh add
  `fun --at-most 30m` to `~/.zshrc`; for fish, `fun --at-most 30m` in `config.fish`; for tmux,
  `bind F display-popup -E "fun; read"`.
- `NO_COLOR` turns colors off.
