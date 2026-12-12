# Engineering and systems design

The reader is an engineer or a reviewer who has to approve, build or run the design. They want the requirement,
the chosen design, why it beats the alternatives, what breaks, and what it costs to operate. Each entry says under
**Breaks** what fails, when, and how it shows up.

Each entry uses the format of `catalog.md`. The heading id is the rule id that `scripts/check-design` prints.
FAIL means the checker blocks the document; WARN asks for a second look; manual means a reviewer checks it by
reading. Shoddy formatting (bold everywhere, a heading per sentence, emoji headings) are in `documents.md`;
run `check-doc` and `check-design` on a design document. Shoddy sentences, including the decision menu and
the vague safety concern in a message, are in `catalog.md`. Examples marked *(transcript)* are from design
documents agents wrote in this operator's sessions, with names removed.

Three sources carry most of this file. Ousterhout's A Philosophy of Software Design: good design is "separating
what's important from what's not important and focusing on what's important" [APOSD]. Gall's law: "A complex
system that works is invariably found to have evolved from a simple system that works" [Gall]. YAGNI: "You
Aren't Gonna Need It" [YAGNI].

## Over-building

### speculative-generality: extension points with no second user *(manual)*
- Bad: "The exporter is a plugin system with a registry, so new formats can be added later." (one format exists)
- Breaks: the registry and plugin interface have to change for every real feature, and the one format nobody asked for has bugs nobody hits until the day someone does. The next change takes three files instead of one.
- Why: Fowler's smell, as Refactoring Guru states it: "Sometimes code is created "just in case" to support
  anticipated future features that never get implemented. As a result, code becomes hard to understand and
  support" [Smell]. Fowler on YAGNI: "The code for the presumptive feature adds some complexity to the software"
  [YAGNI].
- Fix: "The exporter writes CSV. A second format gets its own function when someone asks for it."
- Fine when the second user exists today and is named in the document.

### future-proof-goal: "flexible" or "scalable" as a goal *(WARN)*
- Bad: "Goals: the platform must be scalable, extensible and future-proof."
- Breaks: no reviewer can reject the design against the goal, so the design that ships is the one with the most machinery, and its load limit is found in production.
- Why: The goal names no load and no user, so no design can fail it and no reviewer can check it. Google's design
  doc guide asks for goals and non-goals that are "things that could reasonably be goals, but are explicitly
  chosen not to be goals" [Google design]: a goal is a choice with a cost.
- Fix: "Goal: 500 requests a second at a p99 of 200 ms on one server. Non-goal: multi-region."

### microservice-per-noun: one service per entity *(WARN when services outnumber requirements)*
- Bad: "UserService, OrderService, CartService, NotificationService and InventoryService, each with its own database." (for 200 users)
- Breaks: one user action now crosses five network calls, any of which can time out, and a change to the order model needs five coordinated deploys. Outages come from the seams, not the features.
- Why: Fowler: "don't even consider microservices unless you have a system that's too complex to manage as a
  monolith" [Premium]. "Almost all the successful microservice stories have started with a monolith that got too
  big and was broken up" [MonolithFirst].
- Fix: "One web service and one Postgres database. Notifications run in a background worker in the same deploy."

### buzzword-architecture: named technology with no requirement that needs it *(FAIL above 3 mentions with no numbers)*
- Bad: "We use event sourcing with CQRS on Kafka, deployed to Kubernetes behind a service mesh."
- Breaks: the team runs a Kafka cluster and a mesh for 30 writes a second; the on-call engineer meets each system for the first time at 3 a.m., during its first failure.
- Why: Each named system costs operation for years. McKinley: "the long-term costs of keeping a system working
  reliably vastly exceed any inconveniences you encounter while building it" [Boring]. Without load numbers the
  reader cannot tell whether any of it is needed.
- Fix: "Peak load is 30 writes a second. One Postgres server holds it with 20x headroom; we use its `LISTEN`
  for the two consumers."

### resume-driven-choice: technology picked to learn it *(manual)*
- Bad: "We will write the new service in Rust with a GraphQL gateway, since the team wants experience with both."
- Breaks: the first incident in the new stack takes days instead of hours, because nobody on the team has debugged it before.
- Why: McKinley: "Let's say every company gets about three innovation tokens. You can spend these however you
  want, but the supply is fixed for a long while" [Boring]. A token spent on curiosity is gone when the hard
  problem arrives.
- Fix: Use what the team already runs, and spend the new technology on the one part where it removes a measured cost.

### layer-cake: more layers than behaviors *(manual)*
- Bad: "Controller, Service, Manager, Repository, DAO and DTO classes to read one row."
- Breaks: adding one field touches six classes and their tests, so small changes are slow and a missed layer silently drops the field.
- Why: Ousterhout calls interfaces that add little behavior "shallow": "they don't help much in terms of
  reducing what the programmer needs to know" [APOSD-CC]. With each split, "The amount of functionality hidden
  behind each interface drops, while the interfaces often become more complex" [APOSD-CC].
- Fix: "One handler reads the row with one query and returns it." Add a layer when it hides a real decision.

### premature-scale: sharding and caching before a measured load *(manual)*
- Bad: "To handle growth, the user table is sharded by region and fronted by a Redis cache." (10,000 rows)
- Breaks: the shard key chosen before the access pattern was known forces cross-shard queries for the main report, and the cache serves stale data after every write.
- Why: Knuth: "We should forget about small efficiencies, say about 97% of the time: premature optimization is
  the root of all evil" [Knuth]. The same page: "Use a profiler ... to find the sections of the program that are
  taking the most resources."
- Fix: "The table holds 10,000 rows; reads take 2 ms. Revisit at 10 million rows or a p99 above 50 ms."

### big-bang-rewrite: replacing the whole system at once *(WARN)*
- Bad: "Phase 1: rewrite the platform from scratch in the new stack, then cut over all customers in one release."
- Breaks: the old system's bug fixes, each found in production, are lost; the new system ships late with the old bugs back, and the cut-over has no way back. *(public)* Netscape rewrote its browser from scratch; Spolsky calls it "the single worst strategic mistake that any software company can make" [Spolsky].
- Why: Spolsky: "When you throw away code and start from scratch, you are throwing away all that knowledge"
  [Spolsky]. Gall: "A complex system designed from scratch never works and cannot be patched up to make it work. One
  has to start over, beginning with a working simple system" [Gall].
- Fix: "Move the billing endpoint first, behind the existing router; move the next endpoint when billing has run
  a month with no rollback."

### ignored-decision: a design that ignores what the project already decided *(manual)*

The project has an accepted decision that every tool an operator runs against an environment is a subcommand of
its one CLI, and a design document for how such a command reports errors. The proposal adds "a small standalone
service with its own config file" for the same job, cites neither, and lists the CLI under "alternatives" with
one line.

**What breaks:** the project now has two ways to do one thing, two places for its rules to be enforced, and a
decision record that no longer describes the system. The reviewer has to rediscover the old decision to see the
conflict, and often does not.

**The fix:** start from the decisions. Name the ADRs and design documents the change stands on. Where the design
departs from one, say which, why the decided way cannot do the job, and supersede or amend that decision in the
same change. If the decided way can do the job, use it.

**How to find it:** the comparison in the `unschmuckify` router ("Conventions"): read the ADR index and the
component's design document before the proposal, then list every place the proposal chooses differently.

## Decisions

### options-without-recommendation: a menu with no choice *(FAIL)*
- Bad: "### Option A: Postgres ... ### Option B: DynamoDB ... ### Option C: MongoDB" and the document ends.
- Bad: "### Option B: the larger instance" with a cost table and no line saying which one runs. *(transcript)*
- Breaks: the reader picks by taste, or the meeting ends with no decision and the work stalls; the writer's knowledge of the trade-offs is lost.
- Why: Google's design doc guide: the alternatives section shows "the trade-offs that each respective design makes
  and how those trade-offs led to the decision to select the design that is the primary topic of the document"
  [Google design]. A menu hands the work back to the reader.
- Fix: "We use Postgres: the data is relational, the team runs it, and DynamoDB would need a second backup path.
  DynamoDB and MongoDB were considered; the table below shows why each loses."

### decision-surfacing: open questions the writer could answer *(WARN at more than 5, or one carrying its answer)*
- Bad: "## Open questions\n1. Merge the branch? Recommendation: push it and open the pull request." *(transcript)*
- Bad: "## Open questions\n- Issuer hostname. Resolved: the ops subdomain." (kept as open, struck through) *(transcript)*
- Breaks: decisions the writer could have made wait on the reader, and the ones only the reader can make are buried among them.
- Why: A question with its recommendation attached is a decision the writer made and did not state. Claude's own
  published rules: "address even an ambiguous query before asking" [Claude prompt].
- Fix: State the decisions in the design. Keep as open only what the reader alone can decide (money, people,
  policy), each with what each answer changes.

### requirements-without-numbers: a design with no load, latency or size *(WARN)*
- Bad: "Requirements: fast, reliable, handles high traffic."
- Breaks: nobody can say whether the design is too big or too small until production load says so, usually as an outage or a cloud bill.
- Why: Every design choice is a trade-off against a number. Google's design doc guide: "The design doc is the
  place to write down the trade-offs you made in designing your software" [Google design]. A trade-off with no
  number cannot be checked.
- Fix: "Peak 300 requests a second, p99 under 150 ms, 40 GB of data growing 2 GB a month, $500 a month."

### no-failure-modes: a design that never says what breaks *(FAIL)*
- Bad: a "Completion plan" with sections for what the system is, the remaining work and the schedule, and none on
  what fails or how to undo it *(transcript; 12 plan and design files in these sessions had no such section)*
- Breaks: the first failure is designed during the incident. Nobody decided what users see when the database is
  down, which alert fires, or whether the migration can be reversed, so the rollback is improvised at night and
  often loses data.
- Why: Google SRE: monitoring "should address two questions: what's broken, and why?" [SRE]. A design that lists
  no failure gives monitoring nothing to watch. The cascading-failures chapter: "Retries can amplify the effects
  seen in Server Overload" [SRE cascading]; that is a failure mode a design states and bounds before it ships.
- Fix: A section that lists each part that can fail, what the user sees, how it is detected and what the
  operator does, with the rollback for the change itself: "Postgres down: pages return 503; the error-rate alert
  pages; fail over to the standby. Bad deploy: redeploy the previous image; migrations are additive only."
- Checker: a document with 3 or more sections, or 25 or more lines of text, and no heading about failure, risk,
  rollback, recovery, outages or degradation.

### config-sprawl: settings listed with no reason for their defaults *(WARN above 8 knobs)*
- Bad: a Configuration section with 11 `INGEST_*` variables, each with a value and no word on why
- Breaks: nobody knows which knobs matter, so the one that does (the timeout, the batch size) is changed by
  guesswork during an incident, and two environments drift until a bug appears only in one of them.
- Why: The Twelve-Factor App on grouping config into named environments: "This method does not scale cleanly"
  [12F config]. Each knob is a branch someone has to test; the design states which ones a deployment changes and
  why each default holds.
- Fix: Keep the settings a deployment changes today, and give each default its reason: "`INGEST_WORKERS`
  defaults to 8 because the database allows 20 connections and the web tier uses 12." Constants nobody tunes go in
  the code.
- Checker: a section headed configuration, settings, parameters, flags or environment variables that lists more
  than 8 knobs and has no sentence tying a default to a reason (because, since, measured, so that).

### retry-without-budget: "it retries" as the failure plan *(WARN)*
- Bad: "When the billing service returns an error, the relay retries the request until it succeeds."
- Breaks: when billing slows down, every relay instance retries at once and multiplies its load; billing stays
  down, and the relay's queue fills its memory and loses the webhooks it was holding.
- Why: Google SRE: "Always use randomized exponential backoff when scheduling retries" and "Consider having a
  server-wide retry budget" [SRE cascading].
- Fix: "Retry up to 4 times with exponential backoff and jitter, 1 s to 30 s; then write the webhook to the
  dead-letter table and alert at 10 an hour. Billing calls are idempotent on the webhook id."
- Checker: a sentence that names retries with no count, backoff, jitter, budget, deadline or idempotency in it.

## Showing it works

### check-theater: checks that check nothing *(WARN)*
- Bad: "`/health` returns 200 OK", when the handler returns 200 without touching the database.
- Bad: "Invalid records are logged and skipped", with no count and no alert.
- Bad: "Monitoring: a Grafana dashboard", with no alert on any panel.
- Breaks: the load balancer keeps routing to an instance with a dead database because `/health` said 200; skipped records pile up unseen until a customer reports missing data; the dashboard shows the outage to nobody, at night. *(transcript)*: a `/healthz` handler that returned `"ok", 200` before the function loaded its configuration.
- Why: Google SRE: "Every page should be actionable" and SRE teams avoid making someone "stare at a screen to
  watch for problems" [SRE]. Fowler on tests with no assertions: "assertion-free testing is mostly a joke"
  [Assert].
- Fix: "`/health` runs `SELECT 1` and fails if it takes over 500 ms. More than 10 skipped records an hour pages
  the on-call engineer."
- Checker: a health check that "returns 200" or OK in a line that names nothing it queries or calls; "logged and
  skipped" with no count, alert or dead-letter; a dashboard with no alert, page or threshold.

### missing-diagram: four or more parts and no picture of the data flow *(WARN)*
- Bad: five services described in five paragraphs, and no diagram
- Bad: a diagram of boxes with no arrows
- Breaks: each reviewer builds a different picture of the data flow, and the dependency that causes the first outage is the one nobody drew.
- Why: Google's design doc guide recommends a system context diagram, which "allows readers to contextualize the
  new design given its environment that they are already familiar with" [Google design].
- Fix: One diagram whose arrows show which part sends what to which. Mermaid in the Markdown is enough.

## Sources

- [APOSD]: John Ousterhout, A Philosophy of Software Design, the author's page.
  https://web.stanford.edu/~ouster/cgi-bin/aposd.php
- [APOSD-CC]: John Ousterhout and Robert Martin, "A Philosophy of Software Design vs Clean Code".
  https://github.com/johnousterhout/aposd-vs-clean-code
- [Gall]: John Gall, Systemantics, as quoted on Wikipedia. https://en.wikipedia.org/wiki/Systemantics
- [YAGNI]: Martin Fowler, "Yagni". https://martinfowler.com/bliki/Yagni.html
- [Premium]: Martin Fowler, "Microservice Premium". https://martinfowler.com/bliki/MicroservicePremium.html
- [MonolithFirst]: Martin Fowler, "Monolith First". https://martinfowler.com/bliki/MonolithFirst.html
- [Smell]: Refactoring Guru, "Speculative Generality". https://refactoring.guru/smells/speculative-generality
- [Google design]: Malte Ubl, "Design Docs at Google". https://www.industrialempathy.com/posts/design-docs-at-google/
- [Boring]: Dan McKinley, "Choose Boring Technology". https://mcfunley.com/choose-boring-technology
- [Knuth]: Wikipedia, "Program optimization", quoting Donald Knuth. https://en.wikipedia.org/wiki/Program_optimization
- [SRE]: Google, Site Reliability Engineering, "Monitoring Distributed Systems".
  https://sre.google/sre-book/monitoring-distributed-systems/
- [Assert]: Martin Fowler, "Assertion Free Testing". https://martinfowler.com/bliki/AssertionFreeTesting.html
- [SRE cascading]: Google, Site Reliability Engineering, "Addressing Cascading Failures".
  https://sre.google/sre-book/addressing-cascading-failures/
- [12F config]: The Twelve-Factor App, III. Config. https://12factor.net/config
- [Spolsky]: Joel Spolsky, "Things You Should Never Do, Part I", 6 April 2000.
  https://www.joelonsoftware.com/2000/04/06/things-you-should-never-do-part-i/
- [Claude prompt]: see `catalog.md`.
