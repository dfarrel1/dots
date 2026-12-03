Moves the token refresh into the session layer and tidies the auth helpers.

- The refresh runs before the cookie expires, so long uploads no longer drop.
- The helper names now match the module they live in.

Breaking change: `auth.refresh()` is removed; call `session.refresh()` instead.
