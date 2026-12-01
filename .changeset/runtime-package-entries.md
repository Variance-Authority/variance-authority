---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

Runtime imports follow files and package manifests

In automatic mode a runtime import keeps its ordinary package or file target. With the native addon, an unresolved package can use custom export conditions from the checkout's root `tsconfig.json`, then a matching `paths` entry from that project if the package still has no target. The portable resolver stops at the ordinary package miss. Both settings can be inherited. If your harness gives a project's mappings priority, name it in `typescript.tsconfig` in the root `variance.config.json`.

A declaration alone supplies no runtime file edge. With the native addon, a declaration-valued package entry can still lead to an executable alternative. Type imports and requests written inside declarations keep their type relationships.

The next index refresh rebuilds older source records and dependency catalogues so their runtime targets use these rules. A warm scan notices when the source of a missing emitted entry appears. The dependency catalogue refreshes its providers when a project mapping changes, including mappings inherited from another configuration.

An inline type import or re-export keeps its declaration target even when the same statement loads a different runtime file. Published API names follow the target of the binding they re-export.
