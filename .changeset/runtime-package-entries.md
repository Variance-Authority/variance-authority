---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

Runtime imports follow files and package manifests

In automatic mode a runtime import keeps its ordinary package or file target. An unresolved package can use custom export conditions from the checkout's root `tsconfig.json`, including inherited conditions. If your harness applies TypeScript path mappings at runtime, name that project in `typescript.tsconfig` in the root `variance.config.json`.

A declaration alone supplies no runtime file edge. With the native addon, a declaration-valued package entry can still lead to an executable alternative. Type imports and requests written inside declarations keep their type relationships.

An inline type import or re-export keeps its declaration target even when the same statement loads a different runtime file. Published API names follow the target of the binding they re-export.
