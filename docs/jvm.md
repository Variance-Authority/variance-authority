# A JVM on the JUnit Platform

On a JVM, [Variance Authority](README.md) gives your JUnit Platform suite a
record of which methods of your code each test class ran, written by a Java
agent and a JUnit listener. Then `variance select` names the test classes a
change did not reach, with no import graph, so a Jest case or a browser spec
that called your service over HTTP gets a row too.

## Try it

Build the jars from a checkout of this repository. Docker is the only thing it
needs, and the jars run on Java 8 and later:

```bash
sh jvm/build.sh
```

It writes `variance-agent.jar`, `variance-agent-rt.jar` and `variance-junit.jar`
to `jvm/dist/bin`; keep them together. Load the agent and the listener in Maven
Surefire, with `va.bin` set to that directory:

```xml
<plugin>
  <artifactId>maven-surefire-plugin</artifactId>
  <configuration>
    <argLine>-javaagent:${va.bin}/variance-agent.jar -javaagent:${va.bin}/variance-junit.jar -Dva.suite=unit</argLine>
  </configuration>
</plugin>
```

Install the CLI, which needs Node 22.15 or newer, at the repository root with
`npm install --save-dev @variance-authority/cli`. Declare `unit` in the root
`variance.config.json`, as
`{ "suites": { "unit": { "kind": "unit" } } }`. Commit this setup, `package.json`
and the lockfile included: a run made before the commit is not used to select.
Then run your tests once to write the record, change a source file, and ask:

```bash
npm exec -- variance select --suite unit --since origin/main
```

```text
src/test/java/org/example/AddTest.java
```

If your pom already sets `argLine`, append these flags to it. Record with
JUnit's parallel execution off: classes running at once inside one JVM share
their flags.

## What you get

### Leave out the test classes a change did not reach

`variance select` prints the test files to skip, one per line, named by their
source file, for the script that starts your build to leave out. A test file
not in the record is never printed, so it runs. Each top-level test class is
one row, and a rerun of some classes keeps the other rows. [Run only the tests
a change reached](jvm-reference.md#run-only-the-tests-a-change-reached) shows
`--execution` and the script API.

### Record a service your other tests call

A service wraps each request in `Journey.enter` and starts with the agent and a
parts directory. Each Jest case's or browser spec's row then holds the methods
the service ran for it. [Record a service a Jest case
calls](jvm-reference.md#record-a-service-a-jest-case-calls) and [record a
service browser specs drive](jvm-reference.md#record-a-service-browser-specs-drive)
set both up.

## Not yet

- The runner leaving files out itself: `variance select` prints the test
  classes to skip, for the script that starts your build to leave out.
- Skipping cases inside a kept test class.
- Shard placement by recorded time.
- [Test stories](test-stories.md) and visual review.

## Go further

- [The JVM reference](jvm-reference.md): the Gradle setup, every agent option and system property.
- [What a row holds](jvm-reference.md#what-a-row-holds): methods, lambdas, constructors and `unknown` classes.
- [When a left-out JVM test could still have failed](jvm-reference.md#when-a-left-out-test-could-still-have-failed), and how to keep each class's work in its row.
- [Testing across dimensions](across-dimensions.md) scores the service record on a Java shop.
- [Supported frameworks](supported-frameworks.md) puts a JVM beside every other runner.
