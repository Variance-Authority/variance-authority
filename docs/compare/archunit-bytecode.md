# Dependencies that ArchUnit does not see in Java bytecode

ArchUnit tests the architecture of a Java project: you write a rule such as "the
domain does not depend on the web layer", and it runs as a unit test. That rule
can pass while a class in the domain, `Cart`, has `import com.shop.web.Limits;`
near the top of its file. ArchUnit reads Java bytecode, and the compiled `Cart`
has no reference to `Limits`. This page explains why, how to find such an
import, and when it matters.

Written in December 2026 from public sources. ArchUnit and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## `Cart` imports `Limits`, and the rule passes

The web package has a class with one number in it, and the shopping cart in the
domain package uses that number to know when it is full:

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

The rule that forbids this is short, and it has nothing to report:

```java
noClasses().that().resideInAPackage("..domain..")
    .should().dependOnClassesThat().resideInAPackage("..web..");
```

The reason is what the compiler did before the rule ran. ArchUnit [analyses
compiled classes](https://www.archunit.org/userguide/html/000_Index.html), so it
sees the fields, methods and types that the bytecode refers to. That is normally
everything your source uses, but `MAX_ITEMS` is what Java calls a constant
variable, and the [Java Language
Specification](https://docs.oracle.com/javase/specs/jls/se21/html/jls-13.html)
requires the compiler to replace a reference to one with its value. The compiled
`Cart` therefore contains the number 50 and no reference to `Limits`.

The same is true for constant strings, and for annotations that are kept only in
the source.

## Where the missing reference matters

At run time it does not matter, because `Cart` works without `Limits`. It
matters to the people who change the code and to the build, in two cases:

- When you move the two packages into separate modules, `Cart.java` does not
  compile, because the source still has the import.
- When you change 50 to 60, `Cart` keeps the old value until it is compiled
  again, because the number was copied into it.

## Find the import in the source

Since the import exists only in `Cart.java`, a tool must read the source to find
it. Variance Authority indexes Java source, with [the other languages it
reads](../polyglot.md), and checks imports against a `.relations.json` file. The
same rule, written for it, goes in the root of the repository:

```json
[{
  "from": "src/main/java/com/shop/domain",
  "to": "src/main/java/com/shop/web",
  "type": "restricted",
  "message": "domain does not use web"
}]
```

Then build the index and check the rule:

```bash
npm exec -- variance index
npm exec -- variance restrictions
```

On the two classes above it printed this and exited 1:

```text
src/main/java/com/shop/domain/Cart.java → src/main/java/com/shop/web/Limits.java: domain does not use web (.relations.json)
```

The line names the file that has the import and the file it reaches. An import
is not the only way to reach a class, so the index also has an edge for a class
that is named in full without one, and for a class in the same package.

Files and imports are all this check knows, and nothing smaller. It does not
select classes by annotation, by name or by the interface they implement, and it
has no equivalent for a rule about who may call a method. [The rule
format](../boundaries.md#restrictions-say-what-is-not-allowed) is small on
purpose.

## Keep ArchUnit for the architecture

Those smaller things are where ArchUnit is the tool to stay with. Its rules can
speak about methods, annotations, layers and cycles, and they run with your
other unit tests. They can also start on an old codebase, because
`FreezingArchRule.freeze(rule)` stores the violations you have, reports only new
ones, and removes those you fix. `variance restrictions` has no such store.

A source check is worth adding beside it when you plan to split a codebase into
modules, or when constants are what connects two packages. If `MAX_ITEMS` is the
only one, moving it to the package that owns the idea is quicker than adding a
second tool. Until it moves, both answers about `Cart` are right: its bytecode
has no reference to the web package, and its source has one.
