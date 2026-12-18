# Code: catalog of shoddy code by LLM agents

**Receiver:** the next maintainer, who reads the code without the conversation that produced it.

This file is for finished code about to be committed or reviewed. It does not apply to code still in progress.

Each entry names one defect, shows an example, says under **Breaks** what fails, when and how it shows up, and gives the rewrite. The heading
id is the rule id that `scripts/check-code` prints. **FAIL** means the checker blocks the code; **WARN** means the
checker asks for a second look; **manual** means no pattern finds it reliably, so the writer checks it by reading.
Examples marked *(transcript)* are code Claude wrote in this operator's sessions, with names removed; *(public)* marks a published incident and *(this repository)* code in this repository. A line
carrying `unschmuck-ok: <rule-id>` is exempt from that rule. Sources are listed at the end.

Run it: `scripts/check-code FILE|DIR ...` (add `--strict` to fail on warnings, `--all` to show every warning,
`--list` for the rules). `UNSCHMUCKIFY=off` skips it.

## Errors

### swallowed-error: the error disappears *(FAIL)*
- Bad: `except Exception: pass` inside a publish loop that retries forever *(transcript)*
- Bad: `await page.goto(u, { timeout: 30000 }).catch(() => {});` *(transcript)*
- Bad: `try { const m = await (await fetch('/api/me.json')).json(); res.inbox = m.data.inbox_count; } catch (e) {}` *(transcript)*
- Bad: `_ = err` in Go; `psql -f migrations/0042.sql || true` in a shell script
- Breaks: the failing call returns nothing and the program carries on with no data. In the publish loop above, if `publish_once()` fails on every call (an expired token, a renamed endpoint), nothing is published and nothing is logged; the failure shows up days later as missing posts, with no error line to search for.
- Why: Google's Python guide: "Never use catch-all except: statements, or catch Exception or StandardError, unless
  you are re-raising the exception, or creating an isolation point in the program where exceptions are not
  propagated but are recorded and suppressed instead" [Google Py]. Google's Go decisions: "It is not usually
  appropriate to discard errors using _ variables" [Google Go decisions]. Google's Java guide: "It is very rarely
  correct to do nothing in response to a caught exception" [Google Java]. PEP 20: "Errors should never pass
  silently" [PEP 20]. The Go proverbs: "Don't just check errors, handle them gracefully" [Go proverbs].
- Fix: Catch the one exception you expect and handle it: `except FileNotFoundError: return {}`. Otherwise let it
  propagate, or return it: `return nil, fmt.Errorf("load %s: %w", path, err)`.
- Checker: FAIL for a bare `except:` without `raise`, a broad `except` whose body is only `pass`, `...` or
  `continue`, an empty `catch {}`, `.catch(() => {})`, `_ = err` and an empty `if err != nil {}`. WARN for a broad
  `except` that only logs or returns None, `if err != nil { return nil }`, and `|| true` or `2>/dev/null` on a
  command that matters.
- Fine: an isolation point that records the failure and keeps a worker alive (`log.exception(...)` then mark the job
  failed); a write to stderr while exiting; `rm -f x 2>/dev/null || true`. A catch that is empty on purpose carries
  a comment saying why, as the Java guide asks [Google Java].

### log-and-rethrow: logging an error and raising it again *(WARN)*
- Bad:
```python
except OSError as e:
    log.error("failed to load %s: %s", path, e)
    raise
```
- Breaks: one failure prints once per layer it passes through, so an incident log shows five errors for one cause and the on-call engineer chases the wrong one.
- Why: Google's Go best practices: "If you return an error, it's usually better not to log it yourself but rather
  let the caller handle it. ... giving the caller control helps avoid logspam" [Google Go best]. Each layer that
  logs and rethrows prints the same failure again.
- Fix: Raise it with context and let the handler log it once: `raise ConfigError(f"{path}: {e}") from e`.

### vague-error: error messages without the fix *(WARN)*
- Bad: `return "", errors.New("something went wrong")`
- Bad: `Error: something went wrong`
- Breaks: the person who sees "something went wrong" cannot tell a bad input from a dead dependency, so a five-minute fix becomes a support ticket and a log search.
- Why: Google's Go guide lists "useful errors and useful test failures" as a mark of simple code [Google Go guide].
  The reader of the message has the input and the log line, and nothing else.
- Fix: `config.yaml: missing key "region"; add region: <name>`

## Comments

### narrating-comment: comments that restate the code *(WARN)*
- Bad:
```python
# Read packets from file
packets = rdpcap(str(pcap_file))
# Loop through packets and send to socket
for packet in packets:
```
- Bad: `i += 1  # increment i`
- Breaks: the comment drifts from the code at the next edit; a reader who trusts the comment over the line below it gets the behavior wrong.
- Why: Google's Python guide: "never describe the code. Assume the person reading the code knows Python (though
  not what you're trying to do) better than you do" [Google Py]. Google's Go guide asks for "comments that explain
  why, not what, the code is doing" [Google Go guide]. Ousterhout and Martin disagree about how many comments to
  write, and Martin states the common ground: "I _am_ very hostile to gratuitous comments" [Ousterhout-Martin]. The
  example is *(transcript)*.
- Fix: Delete it. Keep a comment that says what the code cannot: why, a unit, a constraint, a source.
- Checker: a short comment whose words mostly repeat the names on the next line, or that starts with a verb such
  as "increment", "loop over", "create" or "read" followed by those names.

### session-comment: comments that narrate the session *(WARN)*
- Bad: `// Fixed per the review above; this is the approach we settled on`
- Breaks: the next maintainer cannot check the reason, so a deliberate choice gets reverted as an accident.
- Why: The review and the conversation are not in the repository. Google's Go guide asks for "documentation that
  stands on its own" [Google Go guide].
- Fix: `// Retries twice: the upstream API returns 503 during its nightly restart.` A comment says why the code is
  the way it is, in terms the code's reader can check.

### apology-comment: comments that apologize or doubt *(FAIL)*
- Bad: `# hacky, not sure if this works for every endpoint`
- Bad: `// Sorry, this is a temporary fix until the cache is rewritten.`
- Bad: `# I think this handles the empty case`, `// this should work`
- Breaks: a known defect ships with no trigger stated, so the bug report arrives with no hint that the writer already knew.
- Why: The comment tells the reader the writer did not finish the job and does not say what is wrong. Google's
  Python guide: "Use TODO comments for code that is temporary, a short-term solution, or good-enough but not
  perfect", with "a parenthesized link to a resource that contains the context, ideally a bug reference"
  [Google Py].
- Fix: Find out and fix it, or state the known limit and what triggers it: `# TODO(#412): fails on endpoints that
  page with cursors; those return the first page only.`

### vcs-comment: version-control commentary in the code *(WARN)*
- Bad: `POOL_SIZE = 10  # changed from 5 to 10 on review`
- Bad: `// new`, `// updated`
- Breaks: the comment is wrong after the next change, and a reader acts on the stale history instead of the current value.
- Why: The history belongs in git, where it has a date and an author. The comment goes stale at the next change.
- Fix: Say why the value is 10, or say nothing: `POOL_SIZE = 10  # one per worker; the host runs 10 workers`.

### filler-docstring: docstrings full of filler *(WARN)*
- Bad: `"""This robust function seamlessly handles the processing of data."""`
- Breaks: a caller who reads only the docstring does not learn what raises or what is returned, and handles the wrong case.
- Why: Google's Python guide: a docstring "should give enough information to write a call to the function without
  reading the function's code" [Google Py]. Words like robust and seamless give none.
- Fix: `"""Parse one CSV line into a Record. Raises ValueError on a missing field."""`

## Dead and unfinished code

### dead-flag: dead branches, unread flags and commented-out code *(FAIL)*
- Bad: `if False:` around a debug branch; `ENABLE_CACHE = False` that nothing reads
- Bad:
```js
// const tax = computeTax(items);
// const discount = applyDiscount(items, tax);
// return sum(items) + tax - discount;
```
- Breaks: someone flips the dead flag months later and runs code that was never tested against the current schema.
- Why: The reader has to work out that the code never runs. The Go guide's least mechanism: "It is easy to add
  complexity to code as needed, whereas it is much harder to remove existing complexity after it has been found to <!-- unschmuck-ok: passive-evasion -->
  be unnecessary" [Google Go guide].
- Fix: Delete it; git keeps the history.
- Checker: FAIL for `if False:`, `if 0:`, `if (false) {`; WARN for a module constant set to False or None that no
  scanned file reads, and for three or more consecutive commented-out code lines.

### placeholder: placeholder and truncation markers *(FAIL)*
- Bad: `pass  # placeholder`, `raise NotImplementedError` in a plain function, `throw new Error("Not implemented")`
- Bad: `// ... rest of the implementation`, `// TODO: implement`, `pass  # existing code`
- Breaks: the stub passes review and fails at run time on the first real call, often in production, where `NotImplementedError` or an empty result is the first sign. *(transcript)*: `p = su.run(["wg", "pubkey"], timeout=10) if False else None  # placeholder never used`.
- Why: The code looks finished and fails at run time. When an agent edits a file, a marker such as `# existing
  code` replaces the code it stands for.
- Fix: The complete code, or no change to that region.
- Checker: WARN for `raise NotImplementedError` in a method of a class that nothing in the scanned files subclasses.
- Fine: `raise NotImplementedError` in an abstract method or a base class that has subclasses.

### print-debug: debug output left in *(WARN)*
- Bad: `print(f"{fields=}")` in a parser module; `console.log(x)`; `debugger;`
- Breaks: debug output goes into the stdout of every program that imports the module, corrupting JSON or CSV that a pipeline reads.
- Why: It writes to the output of every program that imports the module, and it is noise in the diff.
- Fix: Delete it, or `log.debug("fields: %s", fields)`.
- Checker: any `print(` in a Python module that is not a script (no shebang, no `__main__` block, not in `bin/` or
  `scripts/`), and debug-looking prints in any language.

### decorated-log: logging that shouts or decorates *(WARN)*
- Bad: `print("🚀 Starting the AMAZING process!!!")`
- Breaks: `grep 'import started'` misses the line, and log parsers choke on the emoji bytes.
- Why: Emoji and exclamation marks carry no information and break `grep` on the log.
- Fix: `log.info("import started: %d files", n)`

## Structure

### needless-abstraction: speculative abstraction *(WARN)*
- Bad: an ABC `Notifier` with one subclass `EmailNotifier`; `def load_settings(text): return parse_config(text)`
- Bad: an interface, a factory and a config option for a function with one caller
- Breaks: the next change has to touch the interface, the factory and the one implementation, so a one-line fix becomes three files and a review of code nobody needed.
- Why: Ousterhout: "I call these interfaces "shallow": they don't help much in terms of reducing what the
  programmer needs to know" [Ousterhout-Martin]. Google's Go best practices: "The most common mistake is creating an
  interface before a real need exists" [Google Go best]. The Go proverbs: "The bigger the interface, the weaker the
  abstraction" and "A little copying is better than a little dependency" [Go proverbs]. qntm on Clean Code's
  example code: "all of these incredibly tiny methods do almost nothing and work exclusively through side effects"
  [qntm]. Muratori measured the cost of one such rule, polymorphism over a switch, at "three or four years of
  hardware evolution erased" [Muratori].
- Fix: The concrete class or the direct function. Abstract when a second use exists.
- Checker: an abstract base class (ABC) or Protocol with exactly one subclass in the scanned files; a function whose body only forwards
  its parameters to another function; a `make_x`/`create_x` factory that only calls one constructor.
- Fine: an interface with two real implementations, or one that a test needs because the real one calls the
  network.

### over-configuration: options nobody sets *(WARN)*
- Bad: `def vec(pack, num, name, frm, to, inp, expect=None, error=None, model=None, context=None, reference=None):` *(transcript)*
- Bad: a config key with a default that no deployment overrides
- Breaks: each option doubles the cases nobody tests; the combination a deploy finally sets is the one that was never run.
- Why: Every option is a branch to read and test. Google's Go best practices on option structs and variadic
  options: "These techniques may be unnecessary for your use case. Use your judgment, and balance the principles of
  clarity and least mechanism" [Google Go best]. PEP 20: "Simple is better than complex" [PEP 20].
- Fix: Keep the parameters a caller sets today. Add one when a caller needs it.
- Checker: a Python function with five or more parameters that default to None.

### defensive-impossible: defensive code for cases that cannot happen *(WARN)*
- Bad:
```python
report = Report()
if report is None:
    raise RuntimeError("could not create report")
```
- Bad: `isinstance(rows, list)` on a parameter annotated `rows: list`; a `try`/`except` around pure arithmetic
- Breaks: the check hides a broken invariant. When the impossible case does happen, the code returns a default or raises a vague error far from the real cause, instead of failing at the line that broke the invariant.
- Why: Google's Python guide: "Minimize the amount of code in a try/except block. The larger the body of the try,
  the more likely that an exception will be raised by a line of code that you didn't expect to raise an
  exception" [Google Py]. A check for a case that cannot occur tells the reader it can.
- Fix: Handle errors where they can occur. Let the impossible case fail loudly.
- Checker: a None comparison on a name assigned a literal or a constructor call on the line before; `isinstance` on
  a parameter against its own annotation.

### ignored-convention: code that ignores how the project does it *(manual)*

The project is Rust and Go with POSIX shell for glue, and its rules say a tool that ships is a subcommand of the
project's CLI. The agent adds an operator report as a shell script with the logic in an inline Python block:

```sh
raw=$(ssh "$host" psql -At -c "$QUERY")
python3 - "$MODE" <<PYEOF
raw = """$raw"""
for line in raw.splitlines():
    ...
PYEOF
```

**What breaks:** three things at once. The report needs a Python interpreter the project never declared. Nobody
reviewed the choice, because the pull request was "a small script". And the data is expanded into the program's
source, so a value in `$raw` that closes the string runs as code on the operator's machine: the departure from
the project's pattern is the vulnerability.

**The fix:** write it the project's way: a subcommand in the project's CLI, or shell with `jq` or `awk` reading
the rows as data. If another language really is the right tool, it is a file of its own, the reply and the pull
request say so in their first lines with the reason, and the project's rules gain the exception.

**How to find it:** the comparison in the `unschmuckify` router ("Conventions"): the directory's languages, its
siblings' layout, the ADR index and the agent instructions, against the diff. Signs: a new file extension in a
directory, `python3 -c`, `python3 - <<`, `node -e` or `npx` inside a shell script or a CI step, a new
`requirements.txt`, `package.json` or lock file, a second script that does what an existing command does.

### scope-creep: changes outside the task *(manual)*
- Bad: reformatting a file, renaming variables, or reordering imports alongside a one-line fix
- Breaks: a reviewer misses the one risky line among two hundred reformatted ones, and a revert of the fix also reverts the unrelated changes.
- Why: The reviewer has to read every changed line to find the one that matters, and `git blame` loses the history
  of the rest.
- Fix: The one-line fix. Other changes in their own commit, if at all.

### reinvented-stdlib: hand-written versions of the standard library *(manual)*
- Bad: a loop that builds a dict of counts where `collections.Counter` does it; a hand-rolled path join with `"/"`;
  a retry loop copied into every module of a project that already has one
- Breaks: the hand-written version misses the edge cases the library handles (Windows paths, empty input, Unicode), and each copy gets fixed separately.
- Why: The Go guide's least mechanism: "Where there are several ways to express the same idea, prefer the one that
  uses the most standard tools" [Google Go guide]. PEP 20: "There should be one-- and preferably only one --obvious
  way to do it" [PEP 20].
- Fix: `Counter(words)`, `os.path.join(a, b)`, the project's existing helper.

## Names

### session-vocabulary: names from the session vocabulary *(manual)*
- Bad: `fn run_lane_b_seam_check()`
- Breaks: a reader cannot find the function by searching for what it does, so it gets written a second time.
- Why: Words coined during the work mean nothing to a reader who did not watch it. Google's Go guide: "Clarity is to
  be viewed through the lens of the reader, not the author of the code" [Google Go guide].
- Fix: `fn check_migration_reversible()`

### clever-name: clever names and jokes *(manual)*
- Bad: `fn yeet_cache()`, `let the_hammer = ...`
- Breaks: the name says nothing about the behavior, so callers guess and use it wrong.
- Why: The Go proverbs: "Clear is better than clever" [Go proverbs]. Google's Go guide says simple code "Does not
  have names that call attention to something mundane" [Google Go guide].
- Fix: `fn clear_cache()`, `let retry_policy = ...`

## Tests

### hollow-test: tests that assert nothing or test the mock *(WARN)*
- Bad: `def test_render(): widget.Widget(mock.Mock()).render()` with no assertion
- Bad: a test that asserts a mocked function returned the value the mock was told to return
- Breaks: the test stays green when the behavior breaks, so the regression ships with a passing suite. Fowler's example: a client was shown "all the tests and the green bar. However there weren't any assertions" [Assert].
- Why: The test passes whatever the code does. Google's Go best practices: "Do not wrap a generated RPC code in a new,
  manual interface just for the sake of abstraction or testing. Use real transports instead" [Google Go best].
- Fix: A test that fails when the behavior breaks: `assert parse('"a,b",c') == ["a,b", "c"]`.
- Checker: a test function with no assertion, or with three or more `patch` decorators. Testing the mock is found by
  reading.

### silenced-test: tests focused or marked to fail quietly *(WARN)*
- Bad: `it.only('parses quoted fields', ...)` left in a test file
- Bad: `@pytest.mark.xfail(reason="flaky")` with no `strict=True`
- Breaks: an `it.only` left in runs one test and reports the suite green while every other test is skipped; a non-strict xfail keeps passing after the bug is fixed, and nobody removes it.
- Why: pytest: "Both XFAIL and XPASS don't fail the test suite by default" [pytest]. PEP 20: "Errors should never pass silently. Unless explicitly silenced" [PEP 20].
- Fix: Delete the `.only`. Mark an expected failure `xfail(strict=True, reason="#212: ...")` so it fails the suite once it starts passing.
- Checker: `.only(`, `fit(` and `fdescribe(` in JavaScript and TypeScript; `@pytest.mark.xfail` without `strict=True`. Skips are `test-weakening`.

### test-weakening: a test skipped, loosened or made unable to fail *(FAIL)*
- Bad: `continue-on-error: true` on a CI step that runs a repro script, so a failing row turns the job green *(transcript)*
- Bad: `assert 'ides ' not in t.replace('provides ', '') or True` in a patch script *(transcript)*
- Bad: `@pytest.mark.skip(reason="flaky on CI")`, `it.skip(...)`, `xit(...)`, `t.Skip()`, `#[ignore]`; `python -m pytest || true` in a workflow
- Bad: `pytest.approx(30.0, rel=0.5)` where the old test said `== 30.0`; `expect(html.includes('Total: 10'));` with no matcher; a deleted `assert` line
- Breaks: CI goes green and the defect ships. The skipped test was the one that caught it; the `|| true` step reports success for a suite that failed; the loosened tolerance accepts a 50% pricing error. It shows up as a production bug in code that "had a test".
- Why: The Google Testing Blog: "developers dismiss a failing result as flaky only to later realize that it was a legitimate failure caused by the code" [Flaky Google]. Fowler on quarantine: "tests keep getting thrown into quarantine and forgotten, which means your bug detection system is eroding" [Fowler NonDet]. pytest: a skip means "you expect your test to pass only if some conditions are met" [pytest], which an unconditional skip states none of. The Rust book reserves `#[ignore]` for tests that are "very time-consuming to execute" and run on request [Rust test].
- Fix: Fix the code or the test. A test that cannot run everywhere takes a condition: `@pytest.mark.skipif(sys.platform != "win32", reason=...)`, `if testing.Short() { t.Skip(...) }`. Keep the exact assertion. Remove `|| true` and `continue-on-error`; if a step must not block, say so in the job name and track it.
- Checker: FAIL for skip markers (`@pytest.mark.skip`, `@unittest.skip`, `pytest.skip()` at the top of a test, `it.skip`, `test.skip`, `describe.skip`, `xit`, `xdescribe`, `t.Skip` outside an `if`, `#[ignore]`, `@Disabled`, `@Ignore`) and for `|| true` or `continue-on-error: true` on a test, lint or check step in CI YAML. WARN for `assert True`, `assert x or True`, `expect(...)` with no matcher, `approx`/`rtol` of 0.1 or more, `assertAlmostEqual(places=0|1)` and `pytest -k "not ..."` or `--deselect` in CI.
- Fine: `skipif` and `t.Skip` behind a condition; deleted assertions are found by reading the diff.

### sleep-in-test: a fixed sleep in place of waiting for the condition *(WARN)*
- Bad: `time.sleep(2)` after starting a subprocess, before reading its socket *(transcript)*
- Bad: `await page.waitForTimeout(3000);` before checking for the receipt
- Breaks: on a loaded CI runner the subprocess takes 2.1 s to start, the read times out, and the test fails one run in twenty. On a fast laptop it wastes 2 s on every run. The team learns to rerun red builds, and the real failures hide among the flaky ones.
- Why: Fowler: "Never use bare sleeps to wait for asynchonous responses: use a callback or polling" [Fowler NonDet]. The Google Testing Blog defines a flaky result as one that "exhibits both a passing and a failing result with the same code" [Flaky Google].
- Fix: Wait for the event or poll the condition with a deadline: `assert done.wait(timeout=5)`, `await expect(page.locator('.receipt')).toBeVisible()`.
- Checker: `sleep`, `time.sleep`, `asyncio.sleep`, `setTimeout`, `waitForTimeout`, `time.Sleep`, `thread::sleep` and `Thread.sleep` in a test file; `sleep N` in a test shell script or a CI test step.

### retry-masking: a retry around a failure whose cause nobody found *(WARN)*
- Bad: a test that polls `/healthz` 50 times with `except OSError: time.sleep(0.1)` and carries on when the server never comes up *(transcript)*
- Bad: `for attempt in range(5): try: ... return r.status  except Exception: time.sleep(2)` around an upload, with no log line
- Bad: `jest.retryTimes(3)`, `retries: 2` in a Playwright config, `@pytest.mark.flaky`, `pytest --reruns 3` in CI
- Breaks: the retry turns a race or a dead dependency into a slow pass. The test above goes on to its real request after 5 s against a server that is not there, and fails with a connection error far from the cause. In production, a retry with no backoff multiplies load on a service that is already failing.
- Why: Google SRE: "Retries can amplify the effects seen in Server Overload" and "Always use randomized exponential backoff when scheduling retries" [SRE cascading]. The Google Testing Blog on automatic reruns: they "encourage developers to ignore flakiness in their own tests unless their tests start failing 3 times in a row" [Flaky Google].
- Fix: Find why the call fails and fix that. A retry that stays retries only the error it expects, caps the attempts, backs off with jitter, logs each attempt's cause, and raises after the last one.
- Checker: a loop that retries on an exception in a test file; outside tests, a loop whose `try` exits on success and whose handler neither logs nor uses the exception; `until cmd; do sleep N; done` and retry loops with `break` and `sleep` and no `echo` in shell; test-runner retry settings.

## Defaults and environment

### silent-fallback: a missing setting or a failure replaced by a default *(FAIL)*
- Bad: `HOST = os.environ.get("NK_HOST", "10.0.0.1")` *(transcript)*
- Bad: `try: return json.load(open(NAMES_FILE))  except Exception: return {}` *(transcript)*
- Bad: `DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://app@db.prod.example.com/app")`; `process.env.API_URL || 'https://api.example.com'`; `.catch(() => [])`; `if err != nil { return 0, nil }`
- Breaks: a deploy that forgets `DATABASE_URL` connects to the production default instead of failing at start-up, so a staging run writes to production. A corrupt names file reads as empty, and the next save overwrites it with nothing. A failed API call shows the customer "no orders" instead of an error.
- Why: The Twelve-Factor App "requires strict separation of config from code" [12F config]. Python's `os.getenv` returns "default if it doesn't" exist [Py os], so a non-empty default turns a missing variable into a working-looking value. PEP 20: "Errors should never pass silently" [PEP 20].
- Fix: `DATABASE_URL = os.environ["DATABASE_URL"]`, so a missing value raises `KeyError` at start-up. Catch only the error you expect (`except FileNotFoundError: return {}`) and let the rest propagate.
- Checker: FAIL for a broad `except` (or a JavaScript `catch`, `.catch()`, or Go `if err != nil`) that returns a literal or an empty container. FAIL for an environment lookup whose default can reach a real system: it contains `prod` or `production`, or it is a URL or DSN whose host is not `localhost`, a loopback address, or a reserved placeholder (`.example`, `.test`, `.local`, `.invalid`, `example.com`). WARN for any other non-empty literal default when the name ends in URL, URI, HOST, ENDPOINT, KEY, TOKEN, SECRET, PASSWORD, ENV, REGION, DSN, BUCKET, DATABASE or DB (`os.environ.get`, `os.getenv`, `process.env.X || ...`, `${X:-...}`, `env::var(...).unwrap_or`).
- Fine: a default that cannot reach the wrong system, such as `LOG_LEVEL` defaulting to `info`.

### unpinned-version: a dependency that changes under you *(FAIL)*
- Bad: `curl -fsSL https://get.docker.com | sh` on a build host *(transcript)*
- Bad: `uses: actions/checkout@main`; `FROM python:latest`; `"express": "*"`; `serde = "*"`; `git+https://...@main`; `requests` with no `==` in requirements.txt
- Breaks: the same commit builds differently next week. A new major version lands with no change in the repository, and the build or the runtime fails with an error nobody can reproduce from the history. A moved tag can also run someone else's code: in March 2025 attackers "retroactively modified multiple version tags" of `tj-actions/changed-files` to point at a commit that printed CI secrets to the workflow logs [tj-actions]. *(public)*
- Why: OpenSSF Scorecard: "A "pinned dependency" is a dependency that is explicitly set to a specific hash instead of allowing a mutable version or range of versions" [Scorecard]. GitHub: "Pin references to actions to a commit SHA in your workflow files" [GH secure use]. Docker: "Image tags are mutable" [Docker practices]. pip: "Pinning refers to using the == operator" [pip]. The Twelve-Factor App: "Explicitly declare and isolate dependencies" [12F deps].
- Fix: `uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683  # v4.2.2`, `FROM python:3.12.7-slim@sha256:...`, `requests==2.32.3`, an exact version in package.json, and a downloaded installer checked against its published checksum.
- Checker: FAIL for `:latest` or no tag on `FROM` and `image:`, `uses: ...@main`, `@master` and other branch names, `"*"`, `"latest"` and branch refs in package.json, pyproject.toml, Cargo.toml and requirements files. WARN for requirements lines with no `==`, `^` or `~` in devDependencies with no lockfile beside package.json, `pip install` with no `==` in a Dockerfile, and `curl | sh` of an unversioned URL.

### hardcoded-path: one machine's home directory in the code *(FAIL)*
- Bad: `V = "/Users/alice/src/github.com/alice/dots/claude/plugins/agent-workflow/skills/visualization"` *(transcript)*
- Bad: `const POST = '/Users/alice/Desktop/02-app/launch-campaign/posts/show-hn.md';` *(transcript)*; `dir = "/home/pi/logs"` in a config file
- Breaks: the code runs only on the writer's laptop. On a colleague's machine, in CI or in a container it fails with `FileNotFoundError` or, worse, writes into a directory that happens to exist. It also publishes a user name.
- Why: The Twelve-Factor App keeps everything that varies between deploys out of the code: it "requires strict separation of config from code" [12F config].
- Fix: Derive it: `Path(__file__).resolve().parent`, `Path.home()`, the repository root from `git rev-parse --show-toplevel`, or an argument or environment variable with no default.
- Checker: `/Users/<name>/`, `/home/<name>/` and `C:\Users\<name>\` in code and config files, outside comments.

### env-assumption: a GNU-only or BSD-only flag with no platform check *(WARN)*
- Bad: `sed -i 's|password: ".*"|password: "removed-after-install"|' www/nocloud/user-data` in a bootstrap script *(transcript)*
- Bad: `readlink -f "$0"`, `date -d @"$ts"`, `grep -P`, `stat -c`, `sed -i ''`, `timeout 30 cmd`
- Breaks: the script works where it was written and fails on the other platform. On macOS, `sed -i 's/...'` treats the expression as a backup suffix and fails with "invalid command code"; `date -d` is not an option; `timeout` does not exist. On Linux, `sed -i ''` treats `''` as the script. With `set -e` the script stops halfway, after it changed some files.
- Why: FreeBSD's `sed` (the family macOS ships) takes `-i extension` [BSD sed], and its `date` lists no `-d` [BSD date]. The Twelve-Factor App: apps "do not rely on the implicit existence of any system tools" [12F deps].
- Fix: Use the portable form (`sed -i.bak ... && rm file.bak`, `cd "$(dirname "$0")" && pwd`), or branch on `uname` and use each platform's flags.
- Checker: GNU- or BSD-only forms of `sed -i`, `readlink -f`, `date -d`, `grep -P`, `stat -c`, `xargs -r`, `base64 -w`, `find -printf` and `timeout` in shell scripts that never mention `uname`, `OSTYPE`, Darwin or a `g`-prefixed GNU tool.
- Fine: a script that only runs in a known Linux container; mark the line.

## Checks

### always-ok-check: a check that cannot fail *(WARN)*
- Bad: `if request.path == "/healthz": return ("ok", 200, {"Content-Type": "text/plain"})`, before the handler loads its config *(transcript)*
- Bad: `app.get('/health', (req, res) => res.sendStatus(200));` in a service that needs its database; `run: ./deploy.sh production || true` in a workflow
- Breaks: the load balancer keeps sending traffic to an instance whose database connection is dead, because its health check says 200. The deploy step reports success when the deploy failed, so the next step promotes a broken release.
- Why: Google SRE: monitoring "should address two questions: what's broken, and why?" [SRE monitoring]. A probe that answers 200 without doing any work answers neither. The SRE chapter on cascading failures shows the reverse cost too: health checks that do real work fail when the server cannot serve [SRE cascading].
- Fix: The check exercises what it reports on: `SELECT 1` against the pool with a 500 ms timeout, a call to the one dependency the service cannot work without. Remove `|| true` from steps whose failure matters.
- Checker: an HTTP handler on `/health`, `/healthz`, `/ready`, `/readyz` or `/livez` whose body only returns a literal 200 or "ok" (Python, Express-style JavaScript, Go `HandleFunc`); `|| true` and `continue-on-error: true` on a CI step that is not a test (a test step is `test-weakening`).
- Fine: a liveness probe that is meant only to show the process is running, with readiness checked elsewhere.

### copied-and-diverged: the same block in two places, edited apart *(WARN)*
- Bad: `export_orders` and `export_refunds`, the same 10 lines with `1.2` changed to `1.25`
- Bad: the `main()` of `skills/unschmuckify-generated/scripts/check-generated` and of `check-code` in this repository, found by this rule *(this repository)*
- Breaks: a bug fixed in one copy stays in the other. The next person changes the tax rate in `export_orders`, refunds keep the old rate, and the books stop balancing; nothing fails until someone reconciles them.
- Why: Refactoring Guru's duplicate-code smell: "Two code fragments look almost identical" [Duplicate]. The Go proverbs keep the other side in view: "A little copying is better than a little dependency" [Go proverbs], so the rule warns and does not fail.
- Fix: One function that takes the difference as a parameter: `export(rows, path, rate)`. If the copies must stay separate (two programs that ship alone), say so in a comment at both.
- Checker: 8 or more consecutive lines that match after string and number literals are replaced and comments and blank lines dropped, within a file or across the scanned files. Byte-for-byte copies of a whole file (vendored or synced) are skipped.

## Sources

- [Google Py]: Google Python Style Guide, sections 2.4 Exceptions, 3.8 Comments and Docstrings, 3.12 TODO Comments.
  https://google.github.io/styleguide/pyguide.html
- [Google Go guide]: Google Go Style Guide, Clarity, Simplicity, Least mechanism. https://google.github.io/styleguide/go/guide
- [Google Go decisions]: Google Go Style Decisions, Handle errors. https://google.github.io/styleguide/go/decisions
- [Google Go best]: Google Go Style Best Practices, Error handling, Option structure, Avoid unnecessary interfaces.
  https://google.github.io/styleguide/go/best-practices
- [Google Java]: Google Java Style Guide, 6.2 Caught exceptions: not ignored. https://google.github.io/styleguide/javaguide.html
- [Go proverbs]: Rob Pike, Go Proverbs. https://go-proverbs.github.io/
- [PEP 20]: Tim Peters, The Zen of Python. https://peps.python.org/pep-0020/
- [qntm]: qntm, "It's probably time to stop recommending Clean Code". https://qntm.org/clean
- [Muratori]: Casey Muratori, "Clean Code, Horrible Performance", 28 Feb 2023.
  https://www.computerenhance.com/p/clean-code-horrible-performance
- [Assert]: Martin Fowler, "Assertion Free Testing". https://martinfowler.com/bliki/AssertionFreeTesting.html
- [Flaky Google]: John Micco, "Flaky Tests at Google and How We Mitigate Them", Google Testing Blog, May 2016.
  https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html
- [Fowler NonDet]: Martin Fowler, "Eradicating Non-Determinism in Tests". https://martinfowler.com/articles/nonDeterminism.html
- [pytest]: pytest, "How to use skip and xfail". https://docs.pytest.org/en/stable/how-to/skipping.html
- [Rust test]: The Rust Programming Language, 11.2 Controlling How Tests Are Run.
  https://doc.rust-lang.org/book/ch11-02-running-tests.html
- [SRE monitoring]: Google, Site Reliability Engineering, "Monitoring Distributed Systems".
  https://sre.google/sre-book/monitoring-distributed-systems/
- [SRE cascading]: Google, Site Reliability Engineering, "Addressing Cascading Failures".
  https://sre.google/sre-book/addressing-cascading-failures/
- [12F config]: The Twelve-Factor App, III. Config. https://12factor.net/config
- [12F deps]: The Twelve-Factor App, II. Dependencies. https://12factor.net/dependencies
- [Py os]: Python documentation, os.getenv. https://docs.python.org/3/library/os.html#os.getenv
- [Scorecard]: OpenSSF Scorecard, Pinned-Dependencies check. https://github.com/ossf/scorecard/blob/main/docs/checks.md#pinned-dependencies
- [GH secure use]: GitHub Docs, "Secure use reference". https://docs.github.com/en/actions/reference/security/secure-use
- [tj-actions]: GitHub Advisory Database, CVE-2025-30066, tj-actions/changed-files. https://github.com/advisories/GHSA-mrrh-fwg8-r2c3
- [Docker practices]: Docker Docs, "Building best practices". https://docs.docker.com/build/building/best-practices/
- [pip]: pip documentation, "Repeatable Installs". https://pip.pypa.io/en/stable/topics/repeatable-installs/
- [BSD sed]: FreeBSD manual page sed(1). https://man.freebsd.org/cgi/man.cgi?query=sed
- [BSD date]: FreeBSD manual page date(1). https://man.freebsd.org/cgi/man.cgi?query=date
- [Duplicate]: Refactoring Guru, "Duplicate Code". https://refactoring.guru/smells/duplicate-code
- [Ousterhout-Martin]: John Ousterhout and Robert Martin, discussion of A Philosophy of Software Design and Clean Code.
  https://github.com/johnousterhout/aposd-vs-clean-code
