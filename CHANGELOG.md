# Changelog

## 0.1.0

- First release: `go.mod`, `go.work` and `*.go.mod` files in a read-only offline inspector, parsed locally in plain JavaScript with zero `go` CLI execution and zero cloud calls.
- Module path, `go` version and `toolchain` header, direct vs `// indirect` require table, `replace`, `exclude`, `retract` and `use` directive viewer, plus static findings (local path `replace` directives, pseudo-version dependencies, Go version below 1.21, retracted versions, unused `exclude` blocks).
- Zovo Pro tools with 1 free try each: Markdown Go dependency hygiene and replace-directive audit, two-file `go.mod` diff, and Markdown plus CSV direct and indirect module inventory export. Get Zovo Pro first shows what Pro includes and the tries left, in an editor tab.
