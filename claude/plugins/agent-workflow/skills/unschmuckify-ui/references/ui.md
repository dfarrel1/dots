# User interfaces: pages, dashboards, copy

**Receiver:** the person using the page, mid-task, who looks for one number or one action and reads only the
words next to it.

Each entry names one kind of shoddy work AI agents leave in HTML pages, dashboards and app screens. The heading id is the
rule id that `scripts/check-page` prints. **FAIL** means the checker blocks the page; **WARN** means the checker
asks for a second look; **manual** means no static pattern finds it, so the writer checks it by looking at the
page. Examples marked *(transcript)* come from pages Claude wrote in this operator's sessions, with names removed.
Run `scripts/check-page --list` for the exact thresholds. Figures and diagrams are in `illustrations.md`.

The page checker and the visualization skill's `figlint.mjs` split the work. `figlint` renders the page in Chrome
and measures what a reader sees: contrast, clipped and overlapping text, printed size. `check-page` reads the
source and needs no browser; it looks for decoration such as gradients, emoji, nested cards and invented
numbers. Run `check-page` on every page; run `figlint` as well when the page holds a figure.

## Decoration and layout (checked by check-page)

### gradient-soup: gradients on cards, buttons and text *(WARN above 3; FAIL for gradient text)*
- Bad: `.hero{background:linear-gradient(135deg,#667eea 0%,#764ba2 100%)}` on the hero, every card and the button
- Bad: `h1{background:linear-gradient(90deg,#8b5cf6,#ec4899);-webkit-background-clip:text;color:transparent}`
- Why: A gradient adds ink that carries no data. Tufte: "Above all else, show the data" and "Erase non-data-ink"
  [Tufte]. Nielsen heuristic 8: "Every extra unit of information in an interface competes with the relevant units
  of information" [Nielsen]. Gradient text also defeats a contrast check, since the color changes across each word.
- Fix: Flat background colors. Text in one solid color that meets 4.5:1 [WCAG].
- Fine when the gradient encodes a value, such as a heat scale with a labeled key.

### emoji-icons: emoji as headings, buttons and icons *(FAIL in headings and buttons; WARN as list icons)*
- Bad: `<h2>🚀 Deployment</h2>`, `<button>✨ Generate</button>`
- Bad: `<span aria-hidden="true">✅</span>` beside each status line *(transcript)*
- Bad: "Saved! 🎉" and "Oops! Something went sideways 🙈"
- Why: Emoji render differently on each platform and carry no fixed meaning. Apple asks for interface icons with
  "a consistent size, level of detail, stroke thickness (or weight), and perspective" [Apple icons]; emoji from the
  system font match none of the page's other icons. Nielsen Norman Group: "There are a few icons that enjoy mostly universal
  recognition from users", and an icon needs a visible text label [Harley icons].
- Fix: Words. "Deployment", "Generate", "Saved." For status, a text word ("passed", "failed") with a color.
- Fine when the page is about emoji, or in a chat message where the reader expects them.

### card-soup: everything in a bordered rounded card *(WARN above 12 cards; FAIL for a card inside a card)*
- Bad: nine `class="card"` boxes in a grid, one number each, with a `class="inner card"` inside one of them
- Bad: a status page built from `<div class="tile"><div class="k">Release</div><div class="v"><span class="pill run">Deploying</span></div>` tiles, one per fact *(transcript)*
- Why: Nielsen Norman Group: "Card layouts are less scannable than lists" and "Cards are also a poor choice when users need to
  compare between multiple options" [Laubheimer cards]. A card is "a container for a few short, related pieces of
  information"; a card per number turns a table into a grid the eye has to zigzag across.
- Fix: Facts the reader compares go in a table, one row per item. Sections of a document are headings with text
  under them. Use cards only for a set of separate items the reader picks one of, and never nest them.

### inconsistent-spacing: many margin, padding and gap values *(WARN above 8 values; FAIL above 14)*
- Bad: `margin: 12px auto 28px; gap: 22px; padding: 26px; padding: 30px; margin: 18px; gap: 28px`
- Why: Apple: "Use consistent spacing. When content isn't consistently spaced, it no longer looks like a grid and
  it's harder for people to scan" [Apple layout]. Material Design 3: "Consistent spacing between related elements or
  groups makes them easier to navigate with the eye" [Material spacing].
- Fix: A spacing scale of five or six steps (4, 8, 16, 24, 32, 48 px) as CSS variables, and only those.

### too-many-type-sizes: a different font size for every element *(WARN above 6)*
- Bad: `font-size` of 11, 13, 15, 17, 20, 22, 40 and 56 px on one page
- Why: Material Design 3 defines "A type scale is a selection of type styles used across a product to ensure
  consistency", and "No single product will use all the styles" [Material type]. Apple's system text styles "give you a
  convenient and consistent way to convey your information hierarchy" [Apple type].
- Fix: Body, small, and two or three heading sizes. Show emphasis with weight before adding a size.

### too-many-colors: many colors, and an accent on everything *(WARN above 12 distinct colors)*
- Bad: 17 hex values on a one-screen page; the brand purple on the numbers, the headings, the borders and the links
- Why: Apple: "Avoid using the same color to mean different things" and "Use color consistently throughout your
  interface, especially when you use it to help communicate information like status or interactivity" [Apple color].
  An accent on everything marks nothing as important.
- Fix: Name the color roles first (text, muted text, surface, border, one accent, status good and bad) and use
  only those. The accent marks the one thing the reader acts on.

### tiny-text: text below 12px, or low contrast *(FAIL below 12px; contrast checked by figlint)*
- Bad: `.footer{font-size:11px;color:#64748b}` on a dark background
- Why: WCAG 1.4.3 requires "a contrast ratio of at least 4.5:1" for text [WCAG]. Apple lists 11 pt as the iOS
  minimum and 17 pt as the default, and asks writers to "Follow the recommended default and minimum text sizes for
  each platform" [Apple type].
- Fix: Body text 16px, small text 12px or larger, both at 4.5:1 or better. Run `figlint` to measure contrast.

### heavy-shadow: large blurred drop shadows *(WARN at a blur of 20px or more, or more than 4 distinct shadows)*
- Bad: `box-shadow: 0 25px 50px -12px rgba(0,0,0,.5)` on every card
- Why: A shadow is ink that carries no data [Tufte]. Large shadows also make the page edge blur into the background
  in dark mode and print as grey smudges.
- Fix: A 1px border, or one small shadow (blur under 8px) reserved for things that float, such as a menu.

### placeholder-copy: Lorem ipsum, John Doe, Acme *(FAIL)*
- Bad: "John Doe, CTO at Acme Corp", "Lorem ipsum dolor sit amet", `placeholder="example@company.com"`
- Why: Nielsen Norman Group: "Allowing placeholders to linger within designs can hurt the UX designer in the long run" and "In
  UX, remember that the content inspires feedback, not the container" [Sunwall placeholder]. A page with invented
  names reads as a template, and the real content will not fit the boxes drawn for the fake one.
- Fix: The real content. If it does not exist yet, a label that says what goes there: "Customer quote (pending)".
- Fine in a page that teaches about placeholder text; mark it with `unschmuck-ok: placeholder-copy`.

### fake-dashboard: key performance indicator (KPI) tiles with invented numbers *(WARN)*
- Bad: `<div class="delta">↑ 23%</div>` under "Active users", with no period and no source
- Bad: a sparkline `<div class="spark">` drawn as a gradient bar with no data behind it; "Health Score: A+"
- Why: A change with no baseline answers no question: 23% more than what, over which period? Tufte calls such
  ornament chartjunk: "Credibility vanishes in clouds of chartjunk" [Spectrum]. Nielsen heuristic 1: "The
  design should always keep users informed about what is going on" [Nielsen]; an invented number informs nobody.
- Fix: Every number says what it counts, the period and the comparison: "412 builds, 2026-11-23 to 11-29; 389
  passed (94.4%), up from 91.6% the week before". Name the source under the table. Remove numbers you cannot
  source.

## Shoddy layout and visuals (manual)

### decoration-over-information: ornament where content should be *(manual)*
- Bad: `--grid-overlay: linear-gradient(rgba(108, 245, 168, 0.04) 1px, transparent 1px)` laid over the whole page *(transcript)*
- Bad: a progress-style bar or meter beside each item with no scale or legend
- Why: Tufte: "The interior decoration of graphics generates a lot of ink that does not tell the viewer anything
  new" [Wikipedia chartjunk]. Nielsen heuristic 8: "Interfaces should not contain information that is irrelevant or
  rarely needed" [Nielsen].
- Fix: Delete each element that would leave no question unanswered if removed. Keep a bar only if it has a scale.

### hero-filler: a big heading and a tagline with nothing under it *(manual)*
- Bad: `<section class="hero"><h1>Pipeline Command Center</h1><p>Real-time insights, all in one place.</p></section>` filling the first screen
- Why: The first screen is where the reader looks for the answer. Apple: "An interface with too much content and
  too many choices makes it harder to find information quickly" [Apple layout]; a tagline is content that answers
  nothing.
- Fix: The title states the finding ("Builds were slower this week: 6 min 42 s, up from 6 min 0 s") and the
  table or chart starts right under it.

### icon-for-everything: an icon beside every label *(manual)*
- Bad: a lightning bolt beside "Fast", a lock beside "Secure", a globe beside "Global" on six feature cards
- Why: Nielsen Norman Group: "a text label must be present alongside an icon to clarify its meaning" [Harley icons]. When the label
  is there, an icon that repeats it adds ink and no meaning. Apple warns that "Too many details can make an
  interface icon confusing or unreadable" [Apple icons].
- Fix: Icons only on controls people use often, from one icon set, each with its label. None on headings.

### color-only-status: status shown by color alone *(manual)*
- Bad: a green or red dot per service, with no word
- Why: WCAG 1.4.1: "Color is not used as the only visual means of conveying information" [WCAG]. Apple: "Avoid
  relying solely on color to differentiate between objects, indicate interactivity, or communicate essential
  information" [Apple color].
- Fix: A word with the color: "running", "stopped". Shape or position as a second cue in charts.

### modal-overuse: modals and toasts for routine events *(manual)*
- Bad: a modal on page load asking for a newsletter sign-up; a toast for every saved field
- Bad: "Are you sure you want to open settings?"
- Why: Nielsen Norman Group: "Modal dialogs interrupt users and demand an action" and "modal dialogs become problematic when used
  for noncritical activities" [Fessenden modal].
- Fix: Show the result in place ("Saved" beside the field). Confirm only actions that lose data or cost money.

### color-roles: one color for several roles *(manual)*
- Bad: the same blue for the selected tab, links and every action button
- Why: Apple: "Avoid using the same color to mean different things" [Apple color].
- Fix: A color-role table: status (good, degraded, bad, unknown, inactive), interaction (primary, secondary,
  selected), emphasis. One role per color.

### opacity-decoration: opacity used as decoration *(manual)*
- Bad: every label dimmed to grey
- Why: Dimmed text reads as disabled. WCAG 1.4.3 still applies to it [WCAG].
- Fix: Reduced opacity only for what does not apply in the current state.

## Interface copy (manual)

### vague-button: button labels that do not say what happens *(manual)*
- Bad: "Proceed", "OK", "Submit", "Let's go!"
- Why: Nielsen heuristic 6: "Minimize the user's memory load by making elements, actions, and options visible"
  [Nielsen]. A label that names the action needs no memory of the screen before.
- Fix: "Delete 3 files", "Send invitation", "Save changes".

### internal-names: internal names in the interface *(manual)*
- Bad: "Run reconcile-v2 on lane B"
- Why: Nielsen heuristic 2: "The design should speak the users' language" [Nielsen].
- Fix: "Update the member list on the second site".

### cute-errors: cute empty states and errors *(manual)*
- Bad: "Oops! Something went sideways 🙈"
- Why: Nielsen heuristic 9: "Error messages should be expressed in plain language (no error codes), precisely
  indicate the problem" and suggest a solution [Nielsen].
- Fix: "Could not load the report: the server did not respond. Try again, or check the status page."

### unmarked-danger: no cue on a dangerous action *(manual)*
- Bad: "Delete account" styled like "Save"
- Why: Nielsen heuristic 5: "the best designs carefully prevent problems from occurring in the first place"
  [Nielsen].
- Fix: A distinct destructive style and a confirmation that names what will be lost.

### marketing-copy: marketing copy inside a tool *(manual)*
- Bad: "Unlock the power of seamless collaboration!"
- Why: Heuristic 8 again: copy that sells competes with the copy that instructs [Nielsen].
- Fix: "Share this board with your team."

### long-instructions: instructions longer than the task *(manual)*
- Bad: a three-paragraph explanation above a single input field
- Why: Nielsen heuristic 10: "It's best if the system doesn't need any additional explanation" [Nielsen].
- Fix: A label, a placeholder example, and an error message if the input is wrong.

### tooltip-only: tooltips as the only place information lives *(manual)*
- Bad: the meaning of a status icon available only on hover
- Why: Nielsen Norman Group: "Icon labels should be visible at all times, without any interaction from the user" [Harley icons].
- Fix: A visible text label; tooltips for extra detail only.

### term-drift: inconsistent terms for one thing *(manual)*
- Bad: "workspace" on one page, "project" on the next, "space" in the menu
- Why: Nielsen heuristic 4: "Users should not have to wonder whether different words, situations, or actions mean
  the same thing" [Nielsen].
- Fix: One term, everywhere.

### feature-list-first: feature lists in place of the feature *(manual)*
- Bad: a landing panel listing ten capabilities before the user can do anything
- Why: Heuristic 8: content that does not serve the task competes with content that does [Nielsen].
- Fix: The first action, available immediately.

## Sources

- [Tufte]: Edward Tufte, *The Visual Display of Quantitative Information* (1983), as summarized in John Stasko's
  information visualization lecture notes, Georgia Tech, 2015: "Above all else, show the data", "Maximize the data-ink ratio",
  "Erase non-data-ink". `https://faculty.cc.gatech.edu/~stasko/7450/15/Notes/tufte.pdf`
- [Spectrum]: "Tufteisms", IEEE Spectrum, quoting "above all else show the data" and "Credibility vanishes in
  clouds of chartjunk". `https://spectrum.ieee.org/tufteisms`
- [Wikipedia chartjunk]: Wikipedia, "Chartjunk", quoting Tufte. `https://en.wikipedia.org/wiki/Chartjunk`
- [Nielsen]: Jakob Nielsen, "10 Usability Heuristics for User Interface Design", Nielsen Norman Group, 1994,
  reviewed 2024. `https://www.nngroup.com/articles/ten-usability-heuristics/`
- [Laubheimer cards]: Page Laubheimer, "Cards: UI-Component Definition", Nielsen Norman Group, 2016.
  `https://www.nngroup.com/articles/cards-component/`
- [Harley icons]: Aurora Harley, "Icon Usability", Nielsen Norman Group, 2014. `https://www.nngroup.com/articles/icon-usability/`
- [Fessenden modal]: Therese Fessenden, "Modal & Nonmodal Dialogs: When (& When Not) to Use Them", Nielsen Norman Group,
  2017. `https://www.nngroup.com/articles/modal-nonmodal-dialog/`
- [Sunwall placeholder]: Evan Sunwall, "Promptframes: Evolving the Wireframe for the Age of AI", Nielsen Norman Group,
  2024. `https://www.nngroup.com/articles/promptframes/`
- [Apple color], [Apple type], [Apple layout], [Apple icons]: Apple Human Interface Guidelines.
  `https://developer.apple.com/design/human-interface-guidelines/color`,
  `https://developer.apple.com/design/human-interface-guidelines/typography`,
  `https://developer.apple.com/design/human-interface-guidelines/layout`,
  `https://developer.apple.com/design/human-interface-guidelines/icons`
- [Material spacing]: Material Design 3, "Grids & spacing: Spacing". `https://m3.material.io/foundations/layout/grids-spacing/spacing`
- [Material type]: Material Design 3, "Typography: Type scale & tokens". `https://m3.material.io/styles/typography/type-scale-tokens`
- [WCAG]: Web Content Accessibility Guidelines (WCAG) 2.2, success criteria 1.4.1 Use of Color and 1.4.3 Contrast
  (Minimum). `https://www.w3.org/TR/WCAG22/`
