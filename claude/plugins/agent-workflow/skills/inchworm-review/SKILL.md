---
name: inchworm-review
description: "The daily inchworm doctrine review now ships in foremAIn: run `foremain review inchworm` (or let the foremAIn keeper start it daily). Use when asked for the inchworm review or 'what did we waste yesterday'."
---

# Inchworm review: moved to foremAIn

The daily review is a foremAIn command. Its instructions are foremAIn's
`inchworm-review` skill, and its collector and model run are built in.

```bash
foremain review inchworm --dry-run       # collect the day's records and print the prompt
foremain review inchworm                 # run the review: page, bus post to the coordinator
```

Configuration: `review.inchworm` in `${XDG_CONFIG_HOME:-~/.config}/foremain/config.yaml`,
or a file given with `--config`. With `review.inchworm.at` set, the foremAIn keeper
starts it once a day.
