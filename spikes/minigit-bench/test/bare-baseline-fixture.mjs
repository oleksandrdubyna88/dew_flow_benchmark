// The bare arm's launch products, built from fixed inputs (E10 PR 2, T-EP6): the text of `mcp.json` and of the settings, `agentBoxArgv`, `claudeArgv`, `agentEnv` and the file list of the harness folder. The committed fixture
// `fixtures/bare-launch-baseline.json` was written from this builder at origin/main 598fae26, before PR 2 changed anything; the test compares what the builder gives NOW to that file.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { claudeArgv, mcpConfigFor, settingsFor } from '../lib/launch.mjs';
import { launchSession } from '../lib/session-launch.mjs';
import { agentBoxArgv, agentEnv, dummyToken, layoutPaths, sessionLayout } from '../lib/sandbox.mjs';
import { spikeDir, tmpDir } from './helpers.mjs';

const HOME = '/opuser/someone';
const EVERYTHING_EXISTS = Object.freeze({ exists: () => true, listDir: () => [] });
const json = value => `${JSON.stringify(value, null, 2)}\n`;

/** The harness folder of a bare session after `installHarness`, listed by a `startReceiver` that throws right after (so nothing else runs and no session folder survives). */
async function harnessFiles() {
  const made = sessionLayout(tmpDir('baseline'), 's1');
  if (!made.ok) throw new Error(made.reason);
  const layout = made.value;
  let listed = null;
  const startReceiver = async () => { listed = readdirSync(layout.harness).sort(); throw new Error('baseline: stop after the harness files'); };
  const harnessSources = { boxInit: path.join(spikeDir, 'harness', 'box-init.mjs'), audit: path.join(spikeDir, '..', 'policy-ab-quick', 'hooks', 'audit.mjs') };
  await launchSession({ layout, cellId: 'c', arm: 'bare', harnessSources, prompt: '', cliVersion: '0', claudeBinary: process.execPath }, { startReceiver });
  return listed;
}

/** Everything the bare arm hands to the box and the CLI, for a fixed layout. */
export async function bareLaunchProducts() {
  const layout = layoutPaths('/r', 'a');
  const common = { layout, arm: 'bare', toolchains: ['/tc'], claudeBinary: '/cb/claude', nodeDir: '/nd', operatorHome: HOME, dotnetPin: '10.0.403', ...EVERYTHING_EXISTS };
  return {
    mcpJson: json(mcpConfigFor('bare').value),
    settings: json(settingsFor({ arm: 'bare', layout })),
    agentBoxArgv: [...agentBoxArgv({ ...common, command: ['/cb/claude', '-p'] })],
    claudeArgv: [...claudeArgv({ layout, cap: 5 })],
    agentEnv: { ...agentEnv({ layout, dummyToken: dummyToken('fixed'), cellId: 'cell-a', nodeDir: '/nd', tsDir: '/ts' }) },
    harnessFiles: await harnessFiles(),
  };
}
