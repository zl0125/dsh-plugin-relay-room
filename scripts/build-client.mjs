import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const clientDir = path.join(root, 'client')
const outFile = path.join(root, 'client.js')

const css = fs.readFileSync(path.join(clientDir, 'styles.css'), 'utf8').replace(/\r\n/g, '\n').trimEnd()
if (css.includes('`')) throw new Error('client/styles.css must not contain backtick characters')
const shared = fs.readFileSync(path.join(clientDir, 'shared.js'), 'utf8').replace(/\r\n/g, '\n').trimEnd()
const sections = ['runtime.js', 'changes.js', 'interactions.js', 'manager.js', 'views-setup.js', 'views-chat.js', 'views-side.js']
  .map(name => `        // --- client/${name} ---\n` + fs.readFileSync(path.join(clientDir, name), 'utf8').replace(/\r\n/g, '\n').trimEnd())
  .join('\n')

const escapedCss = css.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')

const output = `// Generated from client/* by scripts/build-client.mjs — edit files under client/ and run npm run build:client.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-relay-room',
  factory(require) {
    'use strict';
    const React = require('react');
    const { MarkdownText,FileTypeIcon,StateDot,Menu,IconAgentPresetOutlineRegular,IconChevronDownOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives/client');
    const { createElement: h, useState: state, useRef: ref, useEffect: effect, Fragment } = React;
    const memo = React.memo || (fn => fn), useMemo = React.useMemo || (fn => fn()), useCallback = React.useCallback || (fn => fn);
    const panel = 'dsh-plugin-relay-room';
    const css = \`
${escapedCss}
\`;
${shared}
    return {
      inject:['slots','locale','sidebarRightTabs','sidebarRight','contextMenus','uiWorkspace','sessions','workspaces'],
      apply(ctx) {
${sections}
      }
    };
  }
});
`

if (process.argv.includes('--check')) {
  const existing = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8').replace(/\r\n/g, '\n') : ''
  if (existing !== output) {
    console.error('client.js is out of sync with client/* — run: node scripts/build-client.mjs')
    process.exit(1)
  }
  process.exit(0)
}

fs.writeFileSync(outFile, output, 'utf8')
console.log(`Built client.js (${output.split('\n').length} lines, ${Buffer.byteLength(output)} bytes)`)
