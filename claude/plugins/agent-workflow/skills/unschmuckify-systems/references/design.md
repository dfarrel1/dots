# Engineering and systems design

The reader is an engineer or a reviewer who has to approve, build or run the design. They want the requirement,
the chosen design, why it beats the alternatives, and what it costs to operate.

Each entry uses the format of `catalog.md`. The heading id is the rule id that `scripts/check-design` prints.
FAIL means the checker blocks the document; WARN asks for a second look; manual means a reviewer checks it by
reading. Formatting habits (bold everywhere, a heading per sentence, emoji headings) are in `documents.md`;
run `check-doc` and `check-design` on a design document. Sentence-level habits, including the decision menu and
the vague safety concern in a message, are in `catalog.md`. Examples marked *(transcript)* are from design
documents agents wrote in this operator's sessions, with names removed.

Three sources carry most of this file. Ousterhout's A Philosophy of Software Design: good design is "separating
what's important from what's not important and focusing on what's important" [APOSD]. Gall's law: "A complex
system that works is invariably found to have evolved from a simple system that works" [Gall]. YAGNI: "You
Aren't Gonna Need It" [YAGNI].

## Over-building

### speculative-generality: extension points with no second user *(manual)*
- Bad: "The exporter is a plugin system with a registry, so new formats can be added later." (one format exists)
- Why: Fowler's smell, as Refactoring Guru states it: "Sometimes code is created "just in case" to support
  anticipated future features that never get implemented. As a result, code becomes hard to understand and
  support" [Smell]. Fowler on YAGNI: "The code for the presumptive feature adds some complexity to the software"
  [YAGNI].
- Fix: "The exporter writes CSV. A second format gets its own function when someone asks for it."
- Fine when the second user exists today and is named in the document.

### future-proof-goal: "flexible" or "scalable" as a goal *(WARN)*
- Bad: "Goals: the platform must be scalable, extensible and future-proof."
- Why: The goal names no load and no user, so no design can fail it and no reviewer can check it. Google's design
  doc guide asks for goals and non-goals that are "things that could reasonably be goals, but are explicitly
  chosen not to be goals" [Google design]: a goal is a choice with a cost.
- Fix: "Goal: 500 requests a second at a p99 of 200 ms on one server. Non-goal: multi-region."

### microservice-per-noun: one service per entity *(WARN when services outnumber requirements)*
- Bad: "UserService, OrderService, CartService, NotificationService and InventoryService, each with its own database." (for 200 users)
- Why: Fowler: "don't even consider microservices unless you have a system that's too complex to manage as a
  monolith" [Premium]. "Almost all the successful microservice stories have started with a monolith that got too
  big and was broken up" [MonolithFirst].
- Fix: "One web service and one Postgres database. Notifications run in a background worker in the same deploy."

### buzzword-architecture: named technology with no requirement that needs it *(FAIL above 3 mentions with no numbers)*
- Bad: "We use event sourcing with CQRS on Kafka, deployed to Kubernetes behind a service mesh."
- Why: Each named system costs operation for years. McKinley: "the long-term costs of keeping a system working
  reliably vastly exceed any inconveniences you encounter while building it" [Boring]. Without load numbers the
  reader cannot tell whether any of it is needed.
- Fix: "Peak load is 30 writes a second. One Postgres server holds it with 20x headroom; we use its `LISTEN`
  for the two consumers."

### resume-driven-choice: technology picked to learn it *(manual)*
- Bad: "We will write the new service in Rust with a GraphQL gateway, since the team wants experience with both."
- Why: McKinley: "Let's say every company gets about three innovation tokens. You can spend these however you
  want, but the supply is fixed for a long while" [Boring]. A token spent on curiosity is gone when the hard
  problem arrives.
- Fix: Use what the team already runs, and spend the new technology on the one part where it removes a measured cost.

### layer-cake: more layers than behaviors *(manual)*
- Bad: "Controller, Service, Manager, Repository, DAO and DTO classes to read one row."
- Why: Ousterhout calls interfaces that add little behavior "shallow": "they don't help much in terms of
  reducing what the programmer needs to know" [APOSD-CC]. With each split, "The amount of functionality hidden
  behind each interface drops, while the interfaces often become more complex" [APOSD-CC].
- Fix: "One handler reads the row with one query and returns it." Add a layer when it hides a real decision.

### premature-scale: sharding and caching before a measured load *(manual)*
- Bad: "To handle growth, the user table is sharded by region and fronted by a Redis cache." (10,000 rows)
- Why: Knuth: "We should forget about small efficiencies, say about 97% of the time: premature optimization is
  the root of all evil" [Knuth]. The same page: "Use a profiler ... to find the sections of the program that are
  taking the most resources."
- Fix: "The table holds 10,000 rows; reads take 2 ms. Revisit at 10 million rows or a p99 above 50 ms."

### big-bang-rewrite: replacing the whole system at once *(WARN)*
- Bad: "Phase 1: rewrite the platform from scratch in the new stack, then cut over all customers in one release."
- Why: Gall: "A complex system designed from scratch never works and cannot be patched up to make it work. One
  has to start over, beginning with a working simple system" [Gall].
- Fix: "Move the billing endpoint first, behind the existing router; move the next endpoint when billing has run
  a month with no rollback."

## Decisions

### options-without-recommendation: a menu with no choice *(FAIL)*
- Bad: "### Option A: Postgres ... ### Option B: DynamoDB ... ### Option C: MongoDB" and the document ends.
- Bad: "### Option B: the larger instance" with a cost table and no line saying which one runs. *(transcript)*
- Why: Google's design doc guide: the alternatives section shows "the trade-offs that each respective design makes
  and how those trade-offs led to the decision to select the design that is the primary topic of the document"
  [Google design]. A menu hands the work back to the reader.
- Fix: "We use Postgres: the data is relational, the team runs it, and DynamoDB would need a second backup path.
  DynamoDB and MongoDB were considered; the table below shows why each loses."

### decision-surfacing: open questions the writer could answer *(WARN at more than 5, or one carrying its answer)*
- Bad: "## Open questions\n1. Merge the branch? Recommendation: push it and open the pull request." *(transcript)*
- Bad: "## Open questions\n- Issuer hostname. Resolved: the ops subdomain." (kept as open, struck through) *(transcript)*
- Why: A question with its recommendation attached is a decision the writer made and did not state. Claude's own
  published rules: "address even an ambiguous query before asking" [Claude prompt].
- Fix: State the decisions in the design. Keep as open only what the reader alone can decide (money, people,
  policy), each with what each answer changes.

### requirements-without-numbers: a design with no load, latency or size *(WARN)*
- Bad: "Requirements: fast, reliable, handles high traffic."
- Why: Every design choice is a trade-off against a number. Google's design doc guide: "The design doc is the
  place to write down the trade-offs you made in designing your software" [Google design]. A trade-off with no
  number cannot be checked.
- Fix: "Peak 300 requests a second, p99 under 150 ms, 40 GB of data growing 2 GB a month, $500 a month."

## Showing it works

### check-theater: checks that check nothing *(manual)*
- Bad: "`/health` returns 200 OK", when the handler returns 200 without touching the database.
- Bad: "Invalid records are logged and skipped", with no count and no alert.
- Bad: "Monitoring: a Grafana dashboard", with no alert on any panel.
- Why: Google SRE: "Every page should be actionable" and SRE teams avoid making someone "stare at a screen to
  watch for problems" [SRE]. Fowler on tests with no assertions: "assertion-free testing is mostly a joke"
  [Assert].
- Fix: "`/health` runs `SELECT 1` and fails if it takes over 500 ms. More than 10 skipped records an hour pages
  the on-call engineer."

### missing-diagram: four or more parts and no picture of the data flow *(WARN)*
- Bad: five services described in five paragraphs, and no diagram
- Bad: a diagram of boxes with no arrows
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
- [Claude prompt]: see `catalog.md`.
