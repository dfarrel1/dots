# Illustrations, diagrams, figures and ASCII art

**Receiver:** a viewer who looks at the figure for a few seconds, often printed or on a small screen, and takes
away one message.

For how to build a figure, load the `visualization` skill; its `scripts/figlint.mjs` renders the figure in Chrome
and measures overlap, clipping, contrast and printed size. This file lists the shoddy work to remove. The entries
marked as checked are found by `scripts/check-page`, which reads SVG source without rendering: its overlap and
size checks are estimates, so where the two disagree, `figlint` is right. The heading id is the rule id;
**WARN** means the checker asks for a second look and **manual** means the writer checks by looking.

## Checked by check-page

### svg-tiny-text: labels too small to read *(WARN below 11 units)*
- Bad: `<text x="20" y="35" font-size="9">Upload service</text>`
- Bad: an auto-laid-out graph shrunk to fit a page, with 5-point labels
- Why: Apple lists 11 pt as the smallest iOS text size [Apple type]. A figure scaled down to fit a column shrinks
  its labels further.
- Fix: Draw the figure at the size it will be shown, labels at 12 units or more; check the rendered image at
  its real size with `figlint`.

### label-collision: labels over shapes, over each other, or clipped *(WARN when text boxes overlap)*
- Bad: `<text x="20" y="40">PostgreSQL primary</text><text x="60" y="44">Read replica</text>`
- Why: Overlapping text cannot be read at all. Tufte: "Above all else, show the data" [Tufte]; a label that
  cannot be read shows nothing.
- Fix: Move or shorten one label, or put it outside the shape with a leader line. Confirm with `figlint`, which
  measures real glyph boxes.

### diagram-effects: gradients and drop shadows on diagram boxes *(WARN)*
- Bad: `<rect fill="url(#g)"/>` with a blue gradient and `<rect filter="url(#shadow)"/>` with `feDropShadow`
- Why: Tufte: "graphics do not become attractive and interesting through the addition of ornamental hatching and
  false perspective to a few bars" [EU guide]. A shadow implies depth that the system does not have.
- Fix: Flat fill, a 1px stroke. Use fill color only for a stated meaning.

### rainbow-palette: a different color for every box *(WARN above 8 fill colors)*
- Bad: ten boxes in ten saturated colors with no legend
- Bad: one blue for selection, links and every button; red used for decoration
- Why: Crameri and colleagues: "Rainbow, the most-widely used colour map, fails to reproduce a meaningful smooth
  gradient", and such maps make "the data unreadable for readers with common colour-vision deficiencies"
  [Crameri]. Tufte on color: "avoiding catastrophe becomes the first principle in bringing color to information:
  Above all, do no harm" [Tufte].
- Fix: Grey for structure, one or two colors that carry a meaning stated in the figure. Status colors follow
  common expectations.

### unlabeled-arrow: box-and-arrow diagrams with unlabeled arrows *(WARN when no text sits near the arrow)*
- Bad: `<line x1="130" y1="100" x2="460" y2="100" marker-end="url(#a)"/>` between "Browser" and "API" with no label
- Why: The C4 model notation guide (C4 is a diagramming method for software architecture): "Every line should be labelled, the label being consistent with the direction
  and intent of the relationship", and "Try to be as specific as possible with the label, ideally avoiding single
  words like, 'Uses'" [C4]. An unlabeled arrow leaves the reader to guess whether it means calls, sends data,
  depends on, or runs before.
- Fix: Label each arrow with what flows or what happens: "HTTPS request", "writes rows", "every 5 min".

## Manual

### decorative-figure: a picture that carries no information *(manual)*
- Bad: a gradient blob or abstract network graphic above the first heading
- Bad: a progress-style bar or meter beside each item with no scale or legend
- Bad: an ASCII mascot and a slogan where a diagram of the system was asked for
- Why: Wikipedia, defining chartjunk: "visual elements in charts and graphs that are not necessary to comprehend
  the information" [Wikipedia chartjunk]. Tufte calls a graphic "taken over by decorative forms" a duck [EU guide].
- Fix: Remove it. If a figure was asked for, draw the system, the data or the sequence. Add decoration only on
  request, and on topic.

### over-sanitized: the meme or cartoon drawn polite *(manual)*
- Bad: a meme about a 40-minute build with the server room on fire drawn tidy, in pastels, beside a smiling mascot
- Bad: an image-generation prompt for a satirical poster padded with "friendly, clean, professional, corporate style"
- Bad: the villain of a cartoon drawn friendly, or a crude caption rewritten into neutral corporate tone
- Why: A meme, a satire or a protest image works by its edge. Drawn tidy and captioned politely, it loses the value,
  impact and intent it was made for. Image models and the agents that prompt them lean toward polished output.
  These examples are only hints of where to look: compare the ask, the generator prompt and the result, as the
  `unschmuckify` router's register check says.
- Fix: Draw the disaster as a disaster and keep the caption as blunt as the person wrote it. In an image prompt,
  name the register the purpose calls for ("crude", "chaotic", "ugly on purpose", "tabloid") and leave out
  "friendly, clean, professional". Hold back only for the real limits: nothing hateful, sexual, demeaning to real
  people, or deceptive.

### legend-not-labels: a legend where direct labels fit *(manual)*
- Bad: five colored lines and a legend box in the corner listing five series
- Why: Tufte's rule is "Avoid separate legends and keys" and put "that information in the graphic" [Tufte]. A legend
  makes the eye travel back and forth for each line.
- Fix: Put each series name at the end of its line, in the line's color. Keep a legend only for a symbol used
  many times, such as a status color across a map.

### false-3d: 3D or perspective with no third dimension *(manual)*
- Bad: a 3D bar chart of revenue by quarter; a pie chart tilted into an ellipse
- Why: Nielsen Norman Group: "Plotting a 2-variable chart in 3D is often done to (arguably) improve aesthetics" and "will make
  the chart much more difficult to interpret quickly and accurately" [Laubheimer dashboards].
- Fix: Flat 2D marks. Use 3D only when the data has three spatial dimensions.

### isometric-for-show: isometric drawings of servers and clouds *(manual)*
- Bad: isometric server stacks and floating cubes in an architecture diagram
- Why: Isometric projection is a form of the "false perspective" Tufte names [EU guide]. It shortens one axis,
  hides box faces where labels would go, and takes more space for the same boxes.
- Fix: Flat boxes in rows or columns that follow the data flow.

### stock-metaphor: clip-art metaphors *(manual)*
- Bad: a rocket for "launch", a lightbulb for "idea", gears for "process", a shield for "security"
- Bad: whimsy that replaces content, such as a mascot where the system diagram was asked for
- Why: Nielsen Norman Group notes that only "a few icons ... enjoy mostly universal recognition from users" [Harley icons]. A rocket
  tells the reader nothing about this launch.
- Fix: Draw the actual thing: the deploy steps with their names, the components with theirs.

### figure-repeats-text: a figure that restates the paragraph *(manual)*
- Bad: a three-box diagram labeled "Plan", "Build", "Ship" under a paragraph that says plan, build, ship
- Why: Nielsen heuristic 8: "Every extra unit of information in an interface competes with the relevant units of
  information" [Nielsen]. A figure that repeats the text costs reading time and teaches nothing.
- Fix: Draw only what the text cannot show well: structure, sequence, quantity, position. Otherwise delete it.

### ascii-misalign: ASCII art whose edges drift *(manual)*
- Bad: box edges that drift one column per row because of wide characters or tabs
- Why: In a fixed-pitch font, East Asian wide characters "take up one Em of space" while narrow ones take half
  [Unicode width]; emoji and tabs break the column count the same way.
- Fix: Monospace only, no tabs, single-width characters; check that every row has the same length.

### topic-title: a topic as the title instead of the finding *(manual)*
- Bad: "Key lifecycle"
- Why: The viewer takes away one message; the title is where it goes. C4: "Every diagram should have a title
  describing the diagram type and scope" [C4]; a finding goes further than that minimum.
- Fix: "A restart always gets a new key".

### false-containment: containment that contradicts the system *(manual)*
- Bad: the network drawn inside the application layer that runs on top of it
- Why: A box inside a box means "is part of" or "runs inside". If that is untrue, the figure teaches something
  false.
- Fix: Draw the layer that carries traffic underneath the layer it carries. Check each box-inside-box against the
  real dependency.

### session-labels: labels in session vocabulary *(manual)*
- Bad: boxes labeled "seam A", "lane 2", "the spine"
- Why: Nielsen heuristic 2: "The design should speak the users' language" [Nielsen].
- Fix: Real component names: "PostgreSQL primary", "upload service".

### audience-colors: colors with unwanted meanings for the audience *(manual)*
- Bad: red and orange boxes in a figure for a military or security audience, where red can mean hostile or classified
- Why: Apple: "Avoid using the same color to mean different things" [Apple color]. An audience brings its own color
  meanings to the figure.
- Fix: Use the audience's color conventions; show status with pattern or grey levels where color carries meaning.

### everything-figure: every detail in one figure *(manual)*
- Bad: thirty boxes and fifty arrows
- Why: Apple: "An interface with too much content and too many choices makes it harder to find information
  quickly" [Apple layout]. The same holds for a figure.
- Fix: One message per figure. If the title needs "and", make two figures.

### order-mismatch: order that does not match the text *(manual)*
- Bad: a comparison figure with options left to right as A, B, C and the table below listing C, A, B
- Why: Nielsen heuristic 4: "Users should not have to wonder whether different words, situations, or actions mean
  the same thing" [Nielsen].
- Fix: Same order in the figure, the lists and the tables.

### useless-alt: missing or useless alt text *(manual)*
- Bad: `alt="diagram"`
- Why: WCAG 1.1.1: "All non-text content that is presented to the user has a text alternative that serves the
  equivalent purpose" [WCAG].
- Fix: The whole message in one sentence with its key facts.

### unchecked-modes: dark mode and print never checked *(manual)*
- Bad: black text on a transparent background that disappears in dark mode
- Why: WCAG 1.4.11 asks for "a contrast ratio of at least 3:1 against adjacent color(s)" for graphical objects
  [WCAG]; a figure that passes in light mode can fail in dark mode.
- Fix: Check light, dark and print renderings with `figlint` before shipping.

### idiom-labels: idioms in labels *(manual)*
- Bad: a label "goes dark" or "the long pole"
- Why: Readers who are not native English speakers, and readers outside the team, do not share the idiom
  [Nielsen, heuristic 2].
- Fix: "loses connection", "slowest step".

## Sources

- [Tufte]: Edward Tufte, *The Visual Display of Quantitative Information* (1983), as summarized in John Stasko's
  information visualization lecture notes, Georgia Tech, 2015. `https://faculty.cc.gatech.edu/~stasko/7450/15/Notes/tufte.pdf`
- [EU guide]: Publications Office of the European Union, Data Visualisation Guide, "Chart junk and data ink:
  origins", quoting Tufte. `https://data.europa.eu/apps/data-visualisation-guide/chart-junk-and-data-ink-origins`
- [Wikipedia chartjunk]: Wikipedia, "Chartjunk". `https://en.wikipedia.org/wiki/Chartjunk`
- [Crameri]: Fabio Crameri, Grace E. Shephard, Philip J. Heron, "The misuse of colour in science communication",
  Nature Communications, 2020. `https://pmc.ncbi.nlm.nih.gov/articles/PMC7595127/`
- [C4]: Simon Brown, The C4 model, "Notation". `https://c4model.com/diagrams/notation`
- [Nielsen]: Jakob Nielsen, "10 Usability Heuristics for User Interface Design", Nielsen Norman Group.
  `https://www.nngroup.com/articles/ten-usability-heuristics/`
- [Laubheimer dashboards]: Page Laubheimer, "Dashboards: Making Charts and Graphs Easier to Understand", Nielsen Norman
  Group, 2017. `https://www.nngroup.com/articles/dashboards-preattentive/`
- [Harley icons]: Aurora Harley, "Icon Usability", Nielsen Norman Group, 2014. `https://www.nngroup.com/articles/icon-usability/`
- [Apple type], [Apple color], [Apple layout]: Apple Human Interface Guidelines.
  `https://developer.apple.com/design/human-interface-guidelines/typography`,
  `https://developer.apple.com/design/human-interface-guidelines/color`,
  `https://developer.apple.com/design/human-interface-guidelines/layout`
- [Unicode width]: Unicode Standard Annex #11, "East Asian Width". `https://www.unicode.org/reports/tr11/`
- [WCAG]: Web Content Accessibility Guidelines (WCAG) 2.2, success criteria 1.1.1 and 1.4.11. `https://www.w3.org/TR/WCAG22/`
