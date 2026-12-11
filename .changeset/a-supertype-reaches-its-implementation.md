---
"@variance-authority/sense": minor
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

A Java or Kotlin class that nothing imports, such as a JSR-330 `@Singleton` bound to the interface it implements, is no longer a dead end. The source index records the types each class extends or implements, `ask uses --name` on the class names each such type and how many other files import it, and `ask discover --to` the class's file adds a `note:` that the files reaching the type may reach the class by dispatch. `dispatchNotes(root, file)` returns those notes from the native addon.
