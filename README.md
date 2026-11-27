# Go.mod & Dependency Inspector for VS Code

Inspect `go.mod`, `go.work` and `*.go.mod` files in VS Code without running the `go` CLI or calling any cloud service. Large Go module files often hide local filesystem `replace` directives left over from development, unpinned pseudo-version commit hashes, an older Go version below 1.21, retracted module versions, or unused `exclude` blocks. This extension parses Go module and workspace files locally in plain JavaScript with zero Go execution or network calls.

![Go.mod & Dependency Inspector showing direct and indirect requires, replace, exclude and retract directives, and static findings](images/screenshot.png)

## What it opens

- `go.mod` and `*.go.mod` files (`module`, `go`, `toolchain`, `require`, `replace`, `exclude` and `retract` directives).
- `go.work` workspace files (`go`, `toolchain`, `use` and `replace` directives).
- Any matching file via the Command Palette or Explorer context menu (Open in Go.mod & Dependency Inspector).
- Nothing to install, no `go` process started, no cloud or network calls.

## The free part

- Module header summary: displays the module path, `go` version, `toolchain` directive and total line count at a glance.
- Direct and indirect require table: separates direct dependencies from `// indirect` dependencies with line numbers and version tags.
- Directive viewer: lists `replace`, `exclude`, `retract` and `go.work` `use` blocks in one searchable table.
- Static findings: flags local path `replace` directives left in production, pseudo-version or unpinned commit dependencies, Go versions below 1.21, retracted module versions, and unused `exclude` entries.

## The Pro tools, with 1 free try

Pro adds the audit, diff and export steps: generate a Markdown Go dependency hygiene and replace-directive audit for one file or a folder, compare two `go.mod` or `go.work` files in Markdown, or export Markdown and CSV direct and indirect module inventories locally. Your first try of each Pro tool is free. Zovo Pro is USD 19 once, and the team licence is USD 59.

## Why not plain text

Reading a 500-line `go.mod` file in plain text makes it easy to miss a local `replace => ../foo` directive, a pseudo-version hash mixed into direct requires, an outdated Go version, or stale `exclude` entries. A local inspector puts direct dependencies, indirect modules, directives and findings on one screen.

## More tools by Zovo

See full docs and install options at [vscode.zovo.one/extensions/zovo-go-mod-viewer/](https://vscode.zovo.one/extensions/zovo-go-mod-viewer/), browse all Zovo VS Code extensions at [vscode.zovo.one](https://vscode.zovo.one/), or explore [Zovo Pro](https://vscode.zovo.one/pro/).
