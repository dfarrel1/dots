# Code: catalog of shoddy code by LLM agents

**Receiver:** the next maintainer, who reads the code without the conversation that produced it.

This file is for finished code about to be committed or reviewed. It does not apply to code still in progress.

Each entry names one defect, shows an example, says what breaks or what it costs the maintainer, and gives the rewrite. The heading
id is the rule id that `scripts/check-code` prints. **FAIL** means the checker blocks the code; **WARN** means the
checker asks for a second look; **manual** means no pattern finds it reliably, so the writer checks it by reading.
Examples marked *(transcript)* are code Claude wrote in this operator's sessions, with names removed. A line
carrying `unschmuck-ok: <rule-id>` is exempt from that rule. Sources are listed at the end.

Run it: `scripts/check-code FILE|DIR ...` (add `--strict` to fail on warnings, `--all` to show every warning,
`--list` for the rules). `UNSCHMUCKIFY=off` skips it.

## Errors

### swallowed-error: the error disappears *(FAIL)*
- Bad: `except Exception: pass` inside a publish loop that retries forever *(transcript)*
- Bad: `await page.goto(u, { timeout: 30000 }).catch(() => {});` *(transcript)*
- Bad: `try { const m = await (await fetch('/api/me.json')).json(); res.inbox = m.data.inbox_count; } catch (e) {}` *(transcript)*
- Bad: `_ = err` in Go; `psql -f migrations/0042.sql || true` in a shell script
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
- Why: Google's Go best practices: "If you return an error, it's usually better not to log it yourself but rather
  let the caller handle it. ... giving the caller control helps avoid logspam" [Google Go best]. Each layer that
  logs and rethrows prints the same failure again.
- Fix: Raise it with context and let the handler log it once: `raise ConfigError(f"{path}: {e}") from e`.

### vague-error: error messages without the fix *(WARN)*
- Bad: `return "", errors.New("something went wrong")`
- Bad: `Error: something went wrong`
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
- Why: The review and the conversation are not in the repository. Google's Go guide asks for "documentation that
  stands on its own" [Google Go guide].
- Fix: `// Retries twice: the upstream API returns 503 during its nightly restart.` A comment says why the code is
  the way it is, in terms the code's reader can check.

### apology-comment: comments that apologize or doubt *(FAIL)*
- Bad: `# hacky, not sure if this works for every endpoint`
- Bad: `// Sorry, this is a temporary fix until the cache is rewritten.`
- Bad: `# I think this handles the empty case`, `// this should work`
- Why: The comment tells the reader the writer did not finish the job and does not say what is wrong. Google's
  Python guide: "Use TODO comments for code that is temporary, a short-term solution, or good-enough but not
  perfect", with "a parenthesized link to a resource that contains the context, ideally a bug reference"
  [Google Py].
- Fix: Find out and fix it, or state the known limit and what triggers it: `# TODO(#412): fails on endpoints that
  page with cursors; those return the first page only.`

### vcs-comment: version-control commentary in the code *(WARN)*
- Bad: `POOL_SIZE = 10  # changed from 5 to 10 on review`
- Bad: `// new`, `// updated`
- Why: The history belongs in git, where it has a date and an author. The comment goes stale at the next change.
- Fix: Say why the value is 10, or say nothing: `POOL_SIZE = 10  # one per worker; the host runs 10 workers`.

### filler-docstring: docstrings full of filler *(WARN)*
- Bad: `"""This robust function seamlessly handles the processing of data."""`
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
- Why: The reader has to work out that the code never runs. The Go guide's least mechanism: "It is easy to add
  complexity to code as needed, whereas it is much harder to remove existing complexity after it has been found to <!-- unschmuck-ok: passive-evasion -->
  be unnecessary" [Google Go guide].
- Fix: Delete it; git keeps the history.
- Checker: FAIL for `if False:`, `if 0:`, `if (false) {`; WARN for a module constant set to False or None that no
  scanned file reads, and for three or more consecutive commented-out code lines.

### placeholder: placeholder and truncation markers *(FAIL)*
- Bad: `pass  # placeholder`, `raise NotImplementedError` in a plain function, `throw new Error("Not implemented")`
- Bad: `// ... rest of the implementation`, `// TODO: implement`, `pass  # existing code`
- Why: The code looks finished and fails at run time. When an agent edits a file, a marker such as `# existing
  code` replaces the code it stands for.
- Fix: The complete code, or no change to that region.
- Checker: WARN for `raise NotImplementedError` in a method of a class that nothing in the scanned files subclasses.
- Fine: `raise NotImplementedError` in an abstract method or a base class that has subclasses.

### print-debug: debug output left in *(WARN)*
- Bad: `print(f"{fields=}")` in a parser module; `console.log(x)`; `debugger;`
- Why: It writes to the output of every program that imports the module, and it is noise in the diff.
- Fix: Delete it, or `log.debug("fields: %s", fields)`.
- Checker: any `print(` in a Python module that is not a script (no shebang, no `__main__` block, not in `bin/` or
  `scripts/`), and debug-looking prints in any language.

### decorated-log: logging that shouts or decorates *(WARN)*
- Bad: `print("🚀 Starting the AMAZING process!!!")`
- Why: Emoji and exclamation marks carry no information and break `grep` on the log.
- Fix: `log.info("import started: %d files", n)`

## Structure

### needless-abstraction: speculative abstraction *(WARN)*
- Bad: an ABC `Notifier` with one subclass `EmailNotifier`; `def load_settings(text): return parse_config(text)`
- Bad: an interface, a factory and a config option for a function with one caller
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
- Why: Google's Python guide: "Minimize the amount of code in a try/except block. The larger the body of the try,
  the more likely that an exception will be raised by a line of code that you didn't expect to raise an
  exception" [Google Py]. A check for a case that cannot occur tells the reader it can.
- Fix: Handle errors where they can occur. Let the impossible case fail loudly.
- Checker: a None comparison on a name assigned a literal or a constructor call on the line before; `isinstance` on
  a parameter against its own annotation.

### scope-creep: changes outside the task *(manual)*
- Bad: reformatting a file, renaming variables, or reordering imports alongside a one-line fix
- Why: The reviewer has to read every changed line to find the one that matters, and `git blame` loses the history
  of the rest.
- Fix: The one-line fix. Other changes in their own commit, if at all.

### reinvented-stdlib: hand-written versions of the standard library *(manual)*
- Bad: a loop that builds a dict of counts where `collections.Counter` does it; a hand-rolled path join with `"/"`;
  a retry loop copied into every module of a project that already has one
- Why: The Go guide's least mechanism: "Where there are several ways to express the same idea, prefer the one that
  uses the most standard tools" [Google Go guide]. PEP 20: "There should be one-- and preferably only one --obvious
  way to do it" [PEP 20].
- Fix: `Counter(words)`, `os.path.join(a, b)`, the project's existing helper.

## Names

### session-vocabulary: names from the session vocabulary *(manual)*
- Bad: `fn run_lane_b_seam_check()`
- Why: Words coined during the work mean nothing to a reader who did not watch it. Google's Go guide: "Clarity is to
  be viewed through the lens of the reader, not the author of the code" [Google Go guide].
- Fix: `fn check_migration_reversible()`

### clever-name: clever names and jokes *(manual)*
- Bad: `fn yeet_cache()`, `let the_hammer = ...`
- Why: The Go proverbs: "Clear is better than clever" [Go proverbs]. Google's Go guide says simple code "Does not
  have names that call attention to something mundane" [Google Go guide].
- Fix: `fn clear_cache()`, `let retry_policy = ...`

## Tests

### hollow-test: tests that assert nothing or test the mock *(WARN)*
- Bad: `def test_render(): widget.Widget(mock.Mock()).render()` with no assertion
- Bad: a test that asserts a mocked function returned the value the mock was told to return
- Why: The test passes whatever the code does. Google's Go best practices: "Do not wrap a generated RPC code in a new,
  manual interface just for the sake of abstraction or testing. Use real transports instead" [Google Go best].
- Fix: A test that fails when the behavior breaks: `assert parse('"a,b",c') == ["a,b", "c"]`.
- Checker: a test function with no assertion, or with three or more `patch` decorators. Testing the mock is found by
  reading.

### silenced-test: silenced failures to make tests pass *(WARN)*
- Bad: `#[ignore]`, `it.skip(...)`, `@pytest.mark.skip`, a widened assertion, or `|| true` added to make CI green
- Why: CI turns green and the defect ships. PEP 20: "Errors should never pass silently. Unless explicitly
  silenced" [PEP 20]; a skip with no reason and no issue is not explicit.
- Fix: Fix the cause, or report the failure plainly. A skip that must stay names the issue that removes it.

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
- [Ousterhout-Martin]: John Ousterhout and Robert Martin, discussion of A Philosophy of Software Design and Clean Code.
  https://github.com/johnousterhout/aposd-vs-clean-code
