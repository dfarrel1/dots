# Login errors fell from 2% to 0.3% this week

The session fix shipped on Tuesday cut login errors from 2% to 0.3% of attempts. The remaining errors are wrong
passwords, which we do not count as faults.

## What changed

Sessions that expired during a form submit used to send the user back to the login page, which then failed to
read the expired cookie and looped. The fix clears the cookie before the redirect. It touched two files in the web
app and one test.

## What it means for support

Tickets about login loops should stop. Support can close the open ones after asking the user to sign in again;
there were 41 open on Friday.

## What is left

Mobile clients still show the old behavior because they cache the session differently. The mobile team has the
ticket and owns the fix.
