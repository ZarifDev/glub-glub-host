// Compiles the agent the app loads into the game. Needs a JDK 17 or newer: JAVA_HOME, the one Prism
// downloaded, or javac on the PATH. The release build also needs its jmods, in JAVA_HOME.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { testChunkRecording } from './test-chunk-recording.mjs'

const OUTPUT = 'build-agent'
const CLASSES = join(OUTPUT, 'classes')
const TEST_CLASSES = join(OUTPUT, 'tests')
const prismJdk = join(process.env.APPDATA ?? '', 'PrismLauncher', 'java', 'java-runtime-gamma')
const javaHome = process.env.JAVA_HOME || (existsSync(join(prismJdk, 'bin', 'javac.exe')) ? prismJdk : '')
const tool = (name) => (javaHome ? join(javaHome, 'bin', name) : name)
const run = (name, args) => execFileSync(tool(name), args, { stdio: 'inherit' })

rmSync(OUTPUT, { recursive: true, force: true })
mkdirSync(CLASSES, { recursive: true })
// The agent runs inside whatever Java the game has; the attacher inside one with jdk.attach.
const LIBRARY = join('agent', 'lib', 'asm.jar')
const RUN_APART = /^(Attach|Chunk\w*|StallTimeline)\.java$/
const sources = readdirSync('agent').filter((name) => name.endsWith('.java') && !RUN_APART.test(name))
const agentSources = sources.filter((name) => !name.endsWith('Test.java'))
run('javac', ['--release', '8', '-encoding', 'UTF-8', '-Xlint:-options', '-cp', LIBRARY, '-d', CLASSES, ...agentSources.map((name) => join('agent', name))])
const tests = sources.filter((name) => name.endsWith('Test.java')).map((name) => name.slice(0, -'.java'.length))
run('javac', ['--release', '17', '-encoding', 'UTF-8', '-cp', [CLASSES, LIBRARY].join(delimiter), '-sourcepath', 'agent/fakes', '-d', TEST_CLASSES, ...tests.map((test) => `agent/${test}.java`)])
for (const test of tests) run('java', ['-ea', '-cp', [CLASSES, TEST_CLASSES, LIBRARY].join(delimiter), test])
run('javac', ['--release', '17', '-encoding', 'UTF-8', '--add-modules', 'jdk.attach', '-d', CLASSES, 'agent/Attach.java'])
const manifest = join(OUTPUT, 'manifest.txt')
writeFileSync(manifest, 'Agent-Class: glub.LanAgentLoader\nCan-Retransform-Classes: true\n')
// The agent changes a few methods of the running game with it.
execFileSync(tool('jar'), ['xf', resolve(LIBRARY), 'org'], { cwd: CLASSES, stdio: 'inherit' })
run('jar', ['cfm', join(OUTPUT, 'glub-lan-agent.jar'), manifest, '-C', CLASSES, '.'])

// The attacher for games whose Java lacks jdk.attach, as CurseForge's does. jlink needs a JDK with jmods, which the
// release build has; a local build without one leaves it out and only the game's own Java attaches.
if (existsSync(join(javaHome, 'jmods'))) {
  run('jlink', ['--add-modules', 'java.base,jdk.attach,jdk.jcmd,jdk.jfr', '--strip-debug', '--no-header-files', '--no-man-pages', '--compress=2', '--output', join(OUTPUT, 'lan-attacher')])
  const report = join(OUTPUT, 'lan-attacher', 'report')
  run('javac', ['--release', '17', '-encoding', 'UTF-8', '-d', report, 'agent/ChunkReport.java', 'agent/ChunkThroughput.java', 'agent/StallTimeline.java'])
  copyFileSync('agent/chunks.jfc', join(report, 'chunks.jfc'))
  run('javac', ['--release', '17', '-encoding', 'UTF-8', '-cp', report, '-d', TEST_CLASSES, 'agent/ChunkReportTest.java', 'agent/ChunkThroughputTest.java'])
  run('java', ['-ea', '-cp', [report, TEST_CLASSES].join(delimiter), 'ChunkThroughputTest'])
  await testChunkRecording(OUTPUT, TEST_CLASSES)
} else if (process.env.CI) {
  throw new Error('O build precisa de um JDK com jmods para a LAN')
} else {
  console.warn('Sem jmods no JDK: o Java próprio da LAN fica de fora deste build')
}
