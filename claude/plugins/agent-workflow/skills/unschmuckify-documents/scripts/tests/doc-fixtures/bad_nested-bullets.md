# Service layout

The backend has three parts, described below with their owners and the files they hold.

- Backend services that answer requests from the web app
  - Authentication, which checks passwords and issues tokens
    - Token handling, which signs and refreshes the tokens
      - Refresh tokens, which last thirty days and live in Postgres
