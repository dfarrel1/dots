# Export service

The export runs nightly over 2 million rows and must finish in 30 minutes.

## Open questions

- Which storage bucket holds the files?
- Should the export compress its output?
- What file format do customers want?
- Who owns the alert?
- How long are files kept?
- Should failed runs retry?
- Does the export need its own database user? Recommendation: yes, a read-only user.
