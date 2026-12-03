`session-top` showed sessions idle for hours as working, because a hook that appends to a transcript counted as activity. A session now counts as working only if it replied in the last five minutes; nothing to do after merging.

The check is in `bin/session-top`, `is_working()`: it reads the time of the last assistant message instead of the file's modification time.

Test: `python3 bin/tests/test_session_top.py`, 14 passed, including the new case of a transcript touched by a hook with no reply.
