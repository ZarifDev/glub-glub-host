// Compiles the agent the app loads into the game. Needs a JDK 17 or newer: JAVA_HOME, the one Prism
// downloaded, or javac on the PATH.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const OUTPUT = 'build-agent'
const CLASSES = join(OUTPUT, 'classes')
const prismJdk = join(process.env.APPDATA ?? '', 'PrismLauncher', 'java', 'java-runtime-gamma')
const javaHome = process.env.JAVA_HOME || (existsSync(join(prismJdk, 'bin', 'javac.exe')) ? prismJdk : '')
const tool = (name) => (javaHome ? join(javaHome, 'bin', name) : name)
const run = (name, args) => execFileSync(tool(name), args, { stdio: 'inherit' })

rmSync(OUTPUT, { recursive: true, force: true })
mkdirSync(CLASSES, { recursive: true })
// The agent runs inside whatever Java the game has; the attacher inside one with jdk.attach.
run('javac', ['--release', '8', '-encoding', 'UTF-8', '-Xlint:-options', '-d', CLASSES, 'agent/GlubLanAgent.java'])
run('javac', ['--release', '17', '-encoding', 'UTF-8', '--add-modules', 'jdk.attach', '-d', CLASSES, 'agent/Attach.java'])
const manifest = join(OUTPUT, 'manifest.txt')
writeFileSync(manifest, 'Agent-Class: GlubLanAgent\n')
run('jar', ['cfm', join(OUTPUT, 'glub-lan-agent.jar'), manifest, '-C', CLASSES, '.'])
