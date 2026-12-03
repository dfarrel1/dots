# Changelog

## [1.4.0] - 2026-12-03

### Changed

- Uploads retry up to three times on HTTP 503, so a brief server error no longer loses a file.
- `work bus tail` shows the last 20 lines by default; pass `-n` for more.

### Fixed

- `session-top` no longer marks a session as working when only a hook touched its transcript.
