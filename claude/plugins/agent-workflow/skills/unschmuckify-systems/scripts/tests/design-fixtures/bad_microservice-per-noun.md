# Book club app

The app serves 200 members, with about 50 visits a day.

## Requirements

- Members can list books.
- Members can vote.

## Design

The UserService stores members. The BookService stores books. The VoteService counts votes, and the
NotificationService sends emails. Each runs as its own deployable with its own database.
