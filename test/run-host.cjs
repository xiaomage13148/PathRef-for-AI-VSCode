const {runTests} = require('@vscode/test-electron');
const {mkdtempSync, mkdirSync, rmSync} = require('node:fs');
const {join, resolve} = require('node:path');
const {tmpdir} = require('node:os');

async function main() {
    const temp = mkdtempSync(join(tmpdir(), 'pathref-vscode-'));
    const fixture = join(temp, 'fixture');
    mkdirSync(fixture);
    try {
        await runTests({
            vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH || undefined,
            extensionDevelopmentPath: resolve(__dirname, '..'), extensionTestsPath: join(__dirname, 'host.cjs'),
            extensionTestsEnv: {PATHREF_TEST_FIXTURE: fixture},
            launchArgs: [fixture, '--user-data-dir', join(temp, 'profile'), '--extensions-dir', join(temp, 'extensions'),
                '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust', '--disable-gpu']
        });
    } finally {
        rmSync(temp, {recursive: true, force: true, maxRetries: 5});
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
