# Dependencies that ArchUnit cannot see in Java bytecode

ArchUnit tests the architecture of a Java project: you write a rule such as "the
domain does not depend on the web layer", and it runs as a unit test. This page
explains why a forbidden import can pass such a rule, how to find one, and when
that matters.

Written in December 2026 from public sources. ArchUnit and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The compiler removes some dependencies

ArchUnit [analyses compiled classes](https://www.archunit.org/userguide/html/000_Index.html).
It sees the fields, methods and types that the bytecode refers to. That is
normally everything your source uses, with one common exception:

```java
package com.shop.web;
public class Limits {
  public static final int MAX_ITEMS = 50;
}
```

```java
package com.shop.domain;
import com.shop.web.Limits;
public class Cart {
  boolean full(int items) { return items >= Limits.MAX_ITEMS; }
}
```

`MAX_ITEMS` is a constant variable. The [Java Language
Specification](https://docs.oracle.com/javase/specs/jls/se21/html/jls-13.html)
requires the compiler to replace a reference to one with its value. The compiled
`Cart` contains the number 50 and no reference to `Limits`. This rule has nothing
to report:

```java
noClasses().that().resideInAPackage("..domain..")
    .should().dependOnClassesThat().resideInAPackage("..web..");
```

The same is true for constant strings, and for annotations that are kept only in
the source.

## Does it matter?

At run time, no: `Cart` works without `Limits`. For people and builds, yes:

- `Cart.java` does not compile when you move the packages into separate modules.
- When you change 50 to 60, `Cart` keeps the old value until it is compiled
  again.

## Read the import instead

To find these, a tool must read the source. Variance Authority
indexes Java source, with [the other languages it
reads](../polyglot.md), and checks imports against a `.relations.json` file. Put
this one in the root of the repository:

```json
[{
  "from": "src/main/java/com/shop/domain",
  "to": "src/main/java/com/shop/web",
  "type": "restricted",
  "message": "domain does not use web"
}]
```

```bash
npm exec -- variance index
npm exec -- variance restrictions
```

On the two classes above it printed this and exited 1:

```text
src/main/java/com/shop/domain/Cart.java → src/main/java/com/shop/web/Limits.java: domain does not use web (.relations.json)
```

The index also has an edge for a class that is named in full without an import,
and for one in the same package.

This check knows files and imports, and nothing smaller. It cannot select
classes by annotation, by name or by the interface they implement, and it has
no equivalent for a rule about who may call a method.
[The rule format](../boundaries.md#restrictions-say-what-is-not-allowed) is
small on purpose.

## Keep ArchUnit for the architecture

ArchUnit rules can speak about methods, annotations, layers and cycles, and they
run with your other unit tests. They can also start on an old codebase:
`FreezingArchRule.freeze(rule)` stores the violations you have, reports only new
ones, and removes those you fix. `variance restrictions` has no such store.

Add a source check when you plan to split a codebase into modules, or when
constants are what connects two packages. For a single constant, moving it to
the package that owns the idea is quicker than adding a second tool.
