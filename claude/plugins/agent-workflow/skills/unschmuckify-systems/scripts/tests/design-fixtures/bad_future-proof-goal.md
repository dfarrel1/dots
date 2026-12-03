# Notification sender

The sender emails 300 users a day about overdue invoices.

## Goals

- The sender must be extensible to new channels.
- The design should be future-proof.
- Send each email within 5 minutes of the invoice falling due.
