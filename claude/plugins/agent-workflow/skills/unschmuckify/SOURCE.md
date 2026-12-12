# Source

- **Source:** `skills/unschmuckify/` in https://github.com/dfarrel1/foremain
- **Version:** foremain commit `766b59b8063e419f6b43c57568a71b59b8dafbfe`
- **Difference:** only the "Scan" section of `SKILL.md`. Here the scan is `scripts/scan` (Python, standard library);
  in foremain it is the `foremain prose scan` command. Both read the same `references/words.tsv` and
  `references/known-terms.tsv`.
- **Drift check:** `scripts/drift-check <foremain checkout> [ref]` exits 1 when any other file differs.

Change the skill in foremain first, then copy it here and update the version line.
