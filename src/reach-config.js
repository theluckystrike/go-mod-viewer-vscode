'use strict';
module.exports = {
  prefix: 'zovoGomodview',
  triesKey: 'zovoGomodview.proTrial',
  slot: '#protools',
  tools: [
    { id: 'auditGoMod', title: 'Audit go.mod and replace directives', command: 'zovoGomodview.auditGoMod' },
    { id: 'diffGoMods', title: 'Compare two go.mod files', command: 'zovoGomodview.diffGoMods' },
    { id: 'exportModuleCsv', title: 'Export Go module inventory', command: 'zovoGomodview.exportModuleCsv' },
  ],
};
