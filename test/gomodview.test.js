'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  parseGoMod,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryMarkdown,
  buildInventoryCsv,
} = require('../src/gomodview');
const { GoModViewModel } = require('../src/view');
const { editorHtml, csp } = require('../src/html');

const goModPath = path.join(__dirname, '..', 'samples', 'go.mod');
const goWorkPath = path.join(__dirname, '..', 'samples', 'go.work');
const goModText = fs.readFileSync(goModPath, 'utf8');
const goWorkText = fs.readFileSync(goWorkPath, 'utf8');

test('parseGoMod parses module, go version, toolchain, direct and indirect requires, replace, exclude and retract', () => {
  const p = parseGoMod(goModText, 'go.mod');
  assert.equal(p.fileKind, 'go.mod');
  assert.equal(p.modulePath, 'github.com/acme/payments-gateway');
  assert.equal(p.goVersion, '1.20');
  assert.equal(p.toolchain, 'go1.20.14');
  assert.equal(p.stats.directCount, 4);
  assert.equal(p.stats.indirectCount, 4);
  assert.equal(p.replaces.length, 1);
  assert.equal(p.excludes.length, 1);
  assert.equal(p.retracts.length, 2);
});

test('static findings catch local replace, pseudo-version, old go version, retracted versions and unused exclude', () => {
  const p = parseGoMod(goModText, 'go.mod');
  const rules = new Set(p.findings.map((f) => f.rule));
  assert.ok(rules.has('local-replace-directive'));
  assert.ok(rules.has('pseudo-version-dep'));
  assert.ok(rules.has('old-go-version'));
  assert.ok(rules.has('retracted-version'));
  assert.ok(rules.has('unused-exclude-block'));
});

test('clean go.work produces zero static findings and lists workspace uses', () => {
  const p = parseGoMod(goWorkText, 'go.work');
  assert.equal(p.fileKind, 'go.work');
  assert.equal(p.goVersion, '1.23.2');
  assert.equal(p.uses.length, 3);
  assert.equal(p.findings.length, 0);
});

test('clean go.mod with go 1.23 and semver deps produces zero findings', () => {
  const clean = `
module github.com/acme/clean-service

go 1.23.1

require (
\tgithub.com/gin-gonic/gin v1.10.0
\tgolang.org/x/sys v0.25.0 // indirect
)
`;
  const p = parseGoMod(clean, 'go.mod');
  assert.equal(p.findings.length, 0);
  assert.equal(p.stats.directCount, 1);
  assert.equal(p.stats.indirectCount, 1);
});

test('GoModViewModel filters by direct, indirect, directives, findings and text', () => {
  const p = parseGoMod(goModText, 'go.mod');
  const vm = new GoModViewModel(p, 'go.mod', goModText.length);
  assert.equal(vm.totalCount(), p.rows.length);
  assert.equal(vm.setFilter({ kind: 'direct' }), 4);
  assert.equal(vm.setFilter({ kind: 'indirect' }), 4);
  assert.ok(vm.setFilter({ kind: 'directives' }) >= 4);
  assert.ok(vm.setFilter({ kind: 'findings' }) >= 5);
  assert.ok(vm.setFilter({ text: 'gin-gonic' }) >= 1);
  const d = vm.detail(1);
  assert.ok(d && d.name && Array.isArray(d.attrs));
});

test('buildAuditMarkdown, buildDiffMarkdown, buildInventoryMarkdown and buildInventoryCsv produce valid output', () => {
  const left = parseGoMod(goModText, 'go.mod');
  const right = parseGoMod(goWorkText, 'go.work');
  const audit = buildAuditMarkdown([{ fileName: 'go.mod', parsed: left }]);
  assert.ok(audit.includes('# Go.mod Dependency Hygiene & Replace-Directive Audit'));
  assert.ok(audit.includes('local-replace-directive'));

  const diff = buildDiffMarkdown('go.mod', left, 'go.work', right);
  assert.ok(diff.includes('Dependency Changes'));
  assert.ok(diff.includes('Replace Directive Changes'));

  const md = buildInventoryMarkdown(left, 'go.mod');
  assert.ok(md.includes('## Required Modules'));
  assert.ok(md.includes('github.com/gin-gonic/gin'));

  const csv = buildInventoryCsv(left);
  assert.ok(csv.startsWith('Category,Section,Name,Value,Status,Line\n'));
  assert.ok(csv.includes('github.com/gin-gonic/gin'));
});

test('editorHtml enforces strict CSP with nonce', () => {
  const c = csp('vscode-webview:', 'abc123');
  assert.ok(c.includes("default-src 'none'"));
  assert.ok(c.includes("script-src 'nonce-abc123'"));
  const html = editorHtml({ cspSource: 'vscode-webview:', script: 'v.js', styleUri: 'v.css', title: 'go.mod', nonce: 'abc123' });
  assert.ok(html.includes('nonce="abc123"'));
  assert.ok(html.includes('zovoGomodview.getPro'));
});
