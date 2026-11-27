'use strict';
// Offline parser, static findings analyzer, audit/diff Markdown builders and CSV exporter for go.mod and go.work files.
// Zero Go CLI execution, zero network calls.

const PSEUDO_RE = /^v\d+\.\d+\.\d+-(?:0\.)?\d{14}-[0-9a-f]{12}(?:\+incompatible)?$/i;
const LOCAL_PATH_RE = /^(\.\.?\/|\/|[A-Za-z]:\\)/;

function unquote(s) {
  const t = String(s || '').trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith('`') && t.endsWith('`'))) {
    return t.slice(1, -1);
  }
  return t;
}

function splitComment(rawLine) {
  let inDouble = false;
  let inBacktick = false;
  for (let i = 0; i < rawLine.length; i += 1) {
    const ch = rawLine[i];
    if (ch === '"' && !inBacktick && rawLine[i - 1] !== '\\') inDouble = !inDouble;
    else if (ch === '`' && !inDouble) inBacktick = !inBacktick;
    else if (!inDouble && !inBacktick && ch === '/' && rawLine[i + 1] === '/') {
      return { code: rawLine.slice(0, i).trim(), comment: rawLine.slice(i + 2).trim() };
    }
  }
  return { code: rawLine.trim(), comment: '' };
}

function tokenize(str) {
  const tokens = [];
  let cur = '';
  let quote = '';
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (quote) {
      cur += ch;
      if (ch === quote && (quote === '`' || str[i - 1] !== '\\')) quote = '';
    } else if (ch === '"' || ch === '`') {
      quote = ch;
      cur += ch;
    } else if (/\s/.test(ch)) {
      if (cur) { tokens.push(cur); cur = ''; }
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function parseGoVersionNum(ver) {
  const m = String(ver || '').trim().match(/^(\d+)\.(\d+)/);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]) };
}

function parseGoMod(input, fileName = 'go.mod') {
  const text = Buffer.isBuffer(input) ? input.toString('utf8') : String(input || '');
  const lines = text.split(/\r?\n/);
  const baseName = String(fileName || 'go.mod').split(/[\\/]/).pop().toLowerCase();
  const fileKind = baseName === 'go.work' ? 'go.work' : 'go.mod';

  let modulePath = '(unnamed)';
  let goVersion = '(unspecified)';
  let goVersionLine = 0;
  let toolchain = '(default)';
  const requires = [];
  const replaces = [];
  const excludes = [];
  const retracts = [];
  const uses = [];
  const rows = [];
  let rowIndex = 0;

  function addRow(entry) {
    rowIndex += 1;
    const row = {
      index: rowIndex,
      line: entry.line,
      name: entry.name,
      kind: entry.kind,
      section: entry.section,
      signature: entry.signature,
      badge: entry.badge || '',
      risk: 'ok',
      errorCount: 0,
      warningCount: 0,
      findings: [],
      raw: entry.raw || '',
      attrs: entry.attrs || [],
    };
    rows.push(row);
    return row;
  }

  let blockKind = '';

  function handleDirective(kind, body, comment, lineNo, rawLine) {
    const tokens = tokenize(body);
    if (!tokens.length) return;

    if (kind === 'module') {
      modulePath = unquote(tokens[0]);
      addRow({
        line: lineNo,
        name: modulePath,
        kind: 'header',
        section: 'module',
        signature: 'module declaration',
        badge: 'module',
        raw: rawLine,
        attrs: [{ key: 'Directive', value: 'module' }, { key: 'Module Path', value: modulePath }],
      });
      return;
    }

    if (kind === 'go') {
      goVersion = unquote(tokens[0]);
      goVersionLine = lineNo;
      addRow({
        line: lineNo,
        name: `go ${goVersion}`,
        kind: 'header',
        section: 'go',
        signature: goVersion,
        badge: 'go',
        raw: rawLine,
        attrs: [{ key: 'Directive', value: 'go' }, { key: 'Go Version', value: goVersion }],
      });
      return;
    }

    if (kind === 'toolchain') {
      toolchain = unquote(tokens[0]);
      addRow({
        line: lineNo,
        name: toolchain,
        kind: 'header',
        section: 'toolchain',
        signature: toolchain,
        badge: 'toolchain',
        raw: rawLine,
        attrs: [{ key: 'Directive', value: 'toolchain' }, { key: 'Toolchain', value: toolchain }],
      });
      return;
    }

    if (kind === 'require') {
      const mod = unquote(tokens[0]);
      const ver = unquote(tokens[1] || '');
      const indirect = /\bindirect\b/i.test(comment);
      const item = { line: lineNo, module: mod, version: ver, indirect, comment, raw: rawLine };
      requires.push(item);
      item._row = addRow({
        line: lineNo,
        name: mod,
        kind: indirect ? 'indirect' : 'direct',
        section: 'require',
        signature: ver || '(no version)',
        badge: indirect ? 'indirect' : 'direct',
        raw: rawLine,
        attrs: [
          { key: 'Module', value: mod },
          { key: 'Version', value: ver || '(none)' },
          { key: 'Scope', value: indirect ? 'indirect' : 'direct' },
          ...(comment ? [{ key: 'Comment', value: comment }] : []),
        ],
      });
      return;
    }

    if (kind === 'replace') {
      const arrowIdx = tokens.indexOf('=>');
      if (arrowIdx < 1) return;
      const oldMod = unquote(tokens[0]);
      const oldVer = arrowIdx >= 2 ? unquote(tokens[1]) : '';
      const newMod = unquote(tokens[arrowIdx + 1] || '');
      const newVer = unquote(tokens[arrowIdx + 2] || '');
      const isLocal = LOCAL_PATH_RE.test(newMod);
      const item = { line: lineNo, oldMod, oldVer, newMod, newVer, isLocal, comment, raw: rawLine };
      replaces.push(item);
      item._row = addRow({
        line: lineNo,
        name: oldVer ? `${oldMod} ${oldVer}` : oldMod,
        kind: 'replace',
        section: 'replace',
        signature: `=> ${newMod}${newVer ? ` ${newVer}` : ''}`,
        badge: isLocal ? 'local path' : 'replace',
        raw: rawLine,
        attrs: [
          { key: 'Original Module', value: oldMod },
          ...(oldVer ? [{ key: 'Original Version', value: oldVer }] : []),
          { key: 'Replacement Target', value: newMod },
          ...(newVer ? [{ key: 'Replacement Version', value: newVer }] : []),
          { key: 'Local Path', value: isLocal ? 'yes' : 'no' },
        ],
      });
      return;
    }

    if (kind === 'exclude') {
      const mod = unquote(tokens[0]);
      const ver = unquote(tokens[1] || '');
      const item = { line: lineNo, module: mod, version: ver, comment, raw: rawLine };
      excludes.push(item);
      item._row = addRow({
        line: lineNo,
        name: mod,
        kind: 'exclude',
        section: 'exclude',
        signature: ver || '(any)',
        badge: 'exclude',
        raw: rawLine,
        attrs: [
          { key: 'Module', value: mod },
          { key: 'Excluded Version', value: ver || '(none)' },
        ],
      });
      return;
    }

    if (kind === 'retract') {
      const spec = body.trim();
      const item = { line: lineNo, spec, comment, raw: rawLine };
      retracts.push(item);
      item._row = addRow({
        line: lineNo,
        name: spec,
        kind: 'retract',
        section: 'retract',
        signature: comment || 'retracted version',
        badge: 'retract',
        raw: rawLine,
        attrs: [
          { key: 'Retracted Range', value: spec },
          ...(comment ? [{ key: 'Reason', value: comment }] : []),
        ],
      });
      return;
    }

    if (kind === 'use') {
      const dir = unquote(tokens[0]);
      const item = { line: lineNo, dir, comment, raw: rawLine };
      uses.push(item);
      item._row = addRow({
        line: lineNo,
        name: dir,
        kind: 'use',
        section: 'use',
        signature: 'workspace module',
        badge: 'use',
        raw: rawLine,
        attrs: [{ key: 'Workspace Path', value: dir }],
      });
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const lineNo = i + 1;
    const { code, comment } = splitComment(rawLine);
    if (!code) continue;

    if (blockKind) {
      if (code === ')') {
        blockKind = '';
        continue;
      }
      handleDirective(blockKind, code, comment, lineNo, rawLine);
      continue;
    }

    const blockStart = code.match(/^(require|replace|exclude|retract|use)\s*\(\s*$/);
    if (blockStart) {
      blockKind = blockStart[1];
      continue;
    }

    const single = code.match(/^(module|go|toolchain|require|replace|exclude|retract|use)\s+(.+)$/);
    if (single) {
      let body = single[2].trim();
      if (body.startsWith('(') && body.endsWith(')')) {
        body = body.slice(1, -1).trim();
      }
      handleDirective(single[1], body, comment, lineNo, rawLine);
    }
  }

  // Static findings
  const findings = [];
  function addFinding(row, severity, category, rule, line, target, message) {
    const f = { severity, category, rule, line, target, message };
    findings.push(f);
    if (row) {
      row.findings.push(f);
      if (severity === 'error') row.errorCount += 1;
      else row.warningCount += 1;
      row.risk = row.errorCount > 0 ? 'error' : 'warning';
    }
  }

  // 1. Local path replace directives left in prod
  for (const rep of replaces) {
    if (rep.isLocal) {
      addFinding(
        rep._row,
        'error',
        'Replace',
        'local-replace-directive',
        rep.line,
        rep.oldMod,
        `Local filesystem replace target "${rep.newMod}" will break reproducible CI and external builds.`,
      );
    }
  }

  // 2. Pseudo-version / unpinned commit dependencies
  for (const req of requires) {
    if (PSEUDO_RE.test(req.version)) {
      addFinding(
        req._row,
        'warning',
        'Versioning',
        'pseudo-version-dep',
        req.line,
        req.module,
        `Module "${req.module}" uses pseudo-version "${req.version}" instead of a tagged semver release.`,
      );
    }
  }

  // 3. Go version < 1.21
  const gv = parseGoVersionNum(goVersion);
  if (gv && (gv.major < 1 || (gv.major === 1 && gv.minor < 21))) {
    const goRow = rows.find((r) => r.section === 'go') || null;
    addFinding(
      goRow,
      'warning',
      'Toolchain',
      'old-go-version',
      goVersionLine || 1,
      `go ${goVersion}`,
      `Go version ${goVersion} is below 1.21; upgrade to 1.21+ for toolchain management and security fixes.`,
    );
  }

  // 4. Retracted module versions
  for (const ret of retracts) {
    addFinding(
      ret._row,
      'warning',
      'Retract',
      'retracted-version',
      ret.line,
      ret.spec,
      `Retract directive for ${ret.spec} indicates published versions with known issues.`,
    );
  }

  // 5. Unused exclude blocks (module not present in requires)
  const reqModSet = new Set(requires.map((r) => r.module));
  for (const ex of excludes) {
    if (!reqModSet.has(ex.module)) {
      addFinding(
        ex._row,
        'warning',
        'Exclude',
        'unused-exclude-block',
        ex.line,
        ex.module,
        `Exclude entry for "${ex.module} ${ex.version}" does not match any module in require.`,
      );
    }
  }

  const directCount = requires.filter((r) => !r.indirect).length;
  const indirectCount = requires.filter((r) => r.indirect).length;
  const findingErrors = findings.filter((f) => f.severity === 'error').length;
  const findingWarnings = findings.filter((f) => f.severity === 'warning').length;

  return {
    fileName,
    fileKind,
    modulePath,
    goVersion,
    toolchain,
    totalLines: lines.length,
    requires,
    replaces,
    excludes,
    retracts,
    uses,
    rows,
    findings,
    stats: {
      rowCount: rows.length,
      directCount,
      indirectCount,
      replaceCount: replaces.length,
      excludeCount: excludes.length,
      retractCount: retracts.length,
      useCount: uses.length,
      findingErrors,
      findingWarnings,
    },
  };
}

function escMd(s) {
  return String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function csvCell(s) {
  const str = String(s == null ? '' : s);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function buildAuditMarkdown(entries) {
  const list = Array.isArray(entries) ? entries : [];
  let totalErrors = 0;
  let totalWarnings = 0;
  let totalDirect = 0;
  let totalIndirect = 0;
  let totalReplaces = 0;

  for (const e of list) {
    totalErrors += e.parsed.stats.findingErrors;
    totalWarnings += e.parsed.stats.findingWarnings;
    totalDirect += e.parsed.stats.directCount;
    totalIndirect += e.parsed.stats.indirectCount;
    totalReplaces += e.parsed.stats.replaceCount;
  }

  const out = [
    '# Go.mod Dependency Hygiene & Replace-Directive Audit',
    '',
    `- **Files audited:** ${list.length}`,
    `- **Direct requires:** ${totalDirect}`,
    `- **Indirect requires:** ${totalIndirect}`,
    `- **Replace directives:** ${totalReplaces}`,
    `- **Errors:** ${totalErrors}`,
    `- **Warnings:** ${totalWarnings}`,
    '',
  ];

  for (const e of list) {
    const p = e.parsed;
    out.push(`## ${e.fileName}`);
    out.push('');
    out.push(`- **Module:** \`${p.modulePath}\` · **Go:** \`${p.goVersion}\` · **Toolchain:** \`${p.toolchain}\``);
    out.push(`- **Counts:** ${p.stats.directCount} direct, ${p.stats.indirectCount} indirect, ${p.stats.replaceCount} replace, ${p.stats.excludeCount} exclude, ${p.stats.retractCount} retract`);
    out.push('');
    if (!p.findings.length) {
      out.push('No static hygiene or replace-directive findings.');
      out.push('');
    } else {
      out.push('| Severity | Category | Rule | Line | Target | Finding |');
      out.push('| --- | --- | --- | ---: | --- | --- |');
      for (const f of p.findings) {
        out.push(`| ${f.severity.toUpperCase()} | ${escMd(f.category)} | \`${escMd(f.rule)}\` | ${f.line} | \`${escMd(f.target)}\` | ${escMd(f.message)} |`);
      }
      out.push('');
    }
  }
  return out.join('\n');
}

function buildDiffMarkdown(leftName, left, rightName, right) {
  const out = [
    `# Go.mod Diff: ${leftName} vs ${rightName}`,
    '',
    '| Field | Baseline | Target |',
    '| --- | --- | --- |',
    `| Module | \`${escMd(left.modulePath)}\` | \`${escMd(right.modulePath)}\` |`,
    `| Go version | \`${escMd(left.goVersion)}\` | \`${escMd(right.goVersion)}\` |`,
    `| Toolchain | \`${escMd(left.toolchain)}\` | \`${escMd(right.toolchain)}\` |`,
    `| Direct requires | ${left.stats.directCount} | ${right.stats.directCount} |`,
    `| Indirect requires | ${left.stats.indirectCount} | ${right.stats.indirectCount} |`,
    `| Replace directives | ${left.stats.replaceCount} | ${right.stats.replaceCount} |`,
    '',
  ];

  const lMap = new Map(left.requires.map((r) => [r.module, r]));
  const rMap = new Map(right.requires.map((r) => [r.module, r]));
  const allMods = [...new Set([...lMap.keys(), ...rMap.keys()])].sort();

  const depChanges = [];
  for (const m of allMods) {
    const a = lMap.get(m);
    const b = rMap.get(m);
    if (!a && b) depChanges.push(`| Added | \`${escMd(m)}\` | — | \`${escMd(b.version)}\` (${b.indirect ? 'indirect' : 'direct'}) |`);
    else if (a && !b) depChanges.push(`| Removed | \`${escMd(m)}\` | \`${escMd(a.version)}\` (${a.indirect ? 'indirect' : 'direct'}) | — |`);
    else if (a.version !== b.version || a.indirect !== b.indirect) {
      depChanges.push(`| Changed | \`${escMd(m)}\` | \`${escMd(a.version)}\` (${a.indirect ? 'indirect' : 'direct'}) | \`${escMd(b.version)}\` (${b.indirect ? 'indirect' : 'direct'}) |`);
    }
  }

  out.push('## Dependency Changes');
  out.push('');
  if (!depChanges.length) {
    out.push('No dependency changes.');
  } else {
    out.push('| Change | Module | Baseline | Target |');
    out.push('| --- | --- | --- | --- |');
    out.push(...depChanges);
  }
  out.push('');

  const lRep = new Map(left.replaces.map((r) => [r.oldMod, `${r.newMod} ${r.newVer}`.trim()]));
  const rRep = new Map(right.replaces.map((r) => [r.oldMod, `${r.newMod} ${r.newVer}`.trim()]));
  const allRep = [...new Set([...lRep.keys(), ...rRep.keys()])].sort();
  const repChanges = [];
  for (const m of allRep) {
    const a = lRep.get(m);
    const b = rRep.get(m);
    if (a !== b) repChanges.push(`| \`${escMd(m)}\` | \`${escMd(a || '(none)')}\` | \`${escMd(b || '(none)')}\` |`);
  }

  out.push('## Replace Directive Changes');
  out.push('');
  if (!repChanges.length) {
    out.push('No replace directive changes.');
  } else {
    out.push('| Module | Baseline | Target |');
    out.push('| --- | --- | --- |');
    out.push(...repChanges);
  }
  out.push('');
  return out.join('\n');
}

function buildInventoryMarkdown(parsed, fileName) {
  const out = [
    `# Go Module Inventory: ${fileName}`,
    '',
    `- **Module:** \`${parsed.modulePath}\``,
    `- **Go version:** \`${parsed.goVersion}\``,
    `- **Toolchain:** \`${parsed.toolchain}\``,
    `- **Direct requires:** ${parsed.stats.directCount}`,
    `- **Indirect requires:** ${parsed.stats.indirectCount}`,
    `- **Replace directives:** ${parsed.stats.replaceCount}`,
    '',
    '## Required Modules',
    '',
  ];
  if (!parsed.requires.length) {
    out.push('No required modules declared.');
  } else {
    out.push('| Line | Scope | Module | Version |');
    out.push('| ---: | --- | --- | --- |');
    for (const r of parsed.requires) {
      out.push(`| ${r.line} | ${r.indirect ? 'indirect' : 'direct'} | \`${escMd(r.module)}\` | \`${escMd(r.version)}\` |`);
    }
  }
  out.push('');
  if (parsed.replaces.length) {
    out.push('## Replace Directives', '', '| Line | Original | Replacement | Local |', '| ---: | --- | --- | --- |');
    for (const rep of parsed.replaces) {
      out.push(`| ${rep.line} | \`${escMd(rep.oldMod)}\` | \`${escMd(`${rep.newMod} ${rep.newVer}`.trim())}\` | ${rep.isLocal ? 'yes' : 'no'} |`);
    }
    out.push('');
  }
  return out.join('\n');
}

function buildInventoryCsv(parsed) {
  const lines = ['Category,Section,Name,Value,Status,Line'];
  for (const r of parsed.rows) {
    lines.push([
      csvCell(r.kind),
      csvCell(r.section),
      csvCell(r.name),
      csvCell(r.signature),
      csvCell(r.risk),
      csvCell(r.line),
    ].join(','));
  }
  return `${lines.join('\n')}\n`;
}

module.exports = {
  parseGoMod,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryMarkdown,
  buildInventoryCsv,
};
