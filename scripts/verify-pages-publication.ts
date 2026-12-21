/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Protects the live GitHub Pages publish path from being simplified or switched off.
 *   It also checks that the dev publish is exactly one path: the Merge Train dispatching the Pages
 *   workflow after a landing, never a push trigger and never a second publish job. It also holds the
 *   dev-repo guard: the first step refuses `AskKim/Pedigree` and any repo whose `DEV_PAGES_REPO`
 *   variable does not name it, before anything is built.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pages publication guardrail.
 *
 * The dev repo publishes itself: `merge-train.ts` dispatches `deploy-pages.yml` once per drain, on
 * the `main` tip the drain ended at, and that dispatch acts because `deploy-pages.yml` carries
 * `workflow_call`. That is one caller with one condition. A `push` trigger, a called copy of the
 * deploy steps, a second caller, or an npm toolchain in the Pages file fails here.
 *
 * In the home repository (`AskKim/Pedigree`) this code is what serves the live site: a push to
 * `release` publishes GitHub Pages from that branch, and `deploy-pages.yml` builds the artifact it
 * serves. That workflow is Bun-only on purpose - switching it to npm/Node broke Pages builds before -
 * so the pipeline is production plumbing, not dev scaffolding that a cleanup pass may simplify.
 *
 * Nothing enforced that, so "do not remove Bun" lived only in prose and a future tidy-up could
 * delete the step or swap the toolchain with every other gate still green. This gate fails when the
 * workflow loses Bun, one of its Pages actions, its `release` trigger or the `pages: write`
 * permission, when an npm/yarn/pnpm/npx toolchain appears in its place, or when it calls a package
 * script that `package.json` no longer defines.
 */
import fs from 'node:fs';
import path from 'node:path';

const WORKFLOW_PATH = '.github/workflows/deploy-pages.yml';

/** [needle, what it is] - each one is load-bearing for the live site. */
const REQUIRED_WORKFLOW_TEXT: ReadonlyArray<readonly [string, string]> = [
  ['bun scripts/assert-dev-pages-repo.ts', 'the dev-repo guard step'],
  ['DEV_PAGES_REPO: ${{ vars.DEV_PAGES_REPO }}', 'the dev marker variable the guard reads'],
  ['GITHUB_EVENT_NAME: ${{ github.event_name }}', 'the event name the guard reads'],
  ['oven-sh/setup-bun@v2', 'the Bun runtime step'],
  ['bun install', 'dependency install through Bun'],
  ['bun run build', 'the production build through Bun'],
  ['bun scripts/verify-site-identity.ts', 'the site-identity gate through Bun'],
  ['actions/configure-pages@v5', 'the Pages configure action'],
  ['actions/upload-pages-artifact@v3', 'the Pages artifact upload'],
  ['actions/deploy-pages@v4', 'the Pages deploy action'],
  ['pages: write', 'the pages: write permission'],
];

/**
 * The guard has to run before anything is built, so its step is checked by position, not by presence:
 * a guard placed after `configure-pages` would refuse only after the bundle exists.
 */
const GUARD_STEP = 'Refuse to run outside the dev repo';
const FIRST_BUILD_ACTION = 'actions/configure-pages@v5';
const GUARD_SCRIPT = 'scripts/assert-dev-pages-repo.ts';

/**
 * Trigger keys are checked as YAML keys, not as words: `workflow_dispatch` also appears in the
 * workflow's own comment explaining why publishing is manual, and a comment cannot dispatch a run.
 */
const REQUIRED_WORKFLOW_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^ {2}workflow_dispatch:/m, 'the manual dispatch trigger (publishing is a deliberate press)'],
  [/^ {2}workflow_call:/m, 'the workflow_call trigger the dev publish dispatches'],
];

/** The files that make up the only allowed automatic publish: the train, and the one dispatch. */
const TRAIN_PATH = '.github/workflows/land-queue.yml';
const TRAIN_SCRIPT_PATH = 'scripts/merge-train.ts';
const DEV_PUBLISH_DISPATCH = 'deploy-pages.yml';
/** A called copy of the deploy steps is the second publish path this repo dropped on 2026-12-11. */
const DROPPED_DEV_COPY_PATH = '.github/workflows/reusable-pages-deploy.yml';

/** Replacing Bun with another toolchain is the documented way this breaks Pages. */
const FORBIDDEN_WORKFLOW_TEXT: ReadonlyArray<readonly [RegExp, string]> = [
  [/actions\/setup-node/, 'an actions/setup-node step (the Pages path must stay Bun-only)'],
  [/\bnpm (?:ci|install|run)\b/, 'an npm command (the Pages path must stay Bun-only)'],
  [/\bnpx\b/, 'an npx command'],
  [/\b(?:yarn|pnpm) (?:install|run)\b/, 'a yarn/pnpm command'],
  [/node scripts\/verify-site-identity\.ts/, 'the site-identity gate through bare Node'],
  [/^ {2}push:/m, 'an automatic push trigger (publishing is a manual press: not main, not release)'],
];

/** Comments explain a trigger; they cannot run one. Only real lines are read for forbidden text. */
const codeLines = (text: string): string =>
  text
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');

const problems: string[] = [];

const workflowFile = path.join(process.cwd(), WORKFLOW_PATH);
if (!fs.existsSync(workflowFile)) {
  problems.push(`missing ${WORKFLOW_PATH} - it is what publishes the live GitHub Pages site`);
} else {
  const workflow = fs.readFileSync(workflowFile, 'utf8');

  for (const [needle, description] of REQUIRED_WORKFLOW_TEXT) {
    if (!workflow.includes(needle)) problems.push(`${WORKFLOW_PATH} lost ${description} (\`${needle}\`)`);
  }

  for (const [pattern, description] of REQUIRED_WORKFLOW_PATTERNS) {
    if (!pattern.test(workflow)) problems.push(`${WORKFLOW_PATH} lost ${description}`);
  }

  for (const [pattern, description] of FORBIDDEN_WORKFLOW_TEXT) {
    if (pattern.test(codeLines(workflow))) problems.push(`${WORKFLOW_PATH} gained ${description}`);
  }

  // The dev-repo guard: present, before the first build action, and backed by the marker check.
  const guardAt = workflow.indexOf(`- name: ${GUARD_STEP}`);
  const buildAt = workflow.indexOf(FIRST_BUILD_ACTION);
  if (guardAt === -1) {
    problems.push(
      `${WORKFLOW_PATH} has no "${GUARD_STEP}" step: a copy of this workflow in the live repo could publish there`
    );
  }
  if (guardAt !== -1) {
    // The guard runs on a bare runner: it needs the script from the checkout and Bun to run it. A
    // guard that fails for a missing tool refuses every run, including the dev repo's own.
    for (const [needle, description] of [
      ['actions/checkout@v4', 'the checkout the guard script needs'],
      ['oven-sh/setup-bun@v2', 'the Bun runtime the guard script needs'],
    ] as const) {
      const at = workflow.indexOf(needle);
      if (at === -1 || at > guardAt) {
        problems.push(`${WORKFLOW_PATH} must run ${description} before "${GUARD_STEP}"`);
      }
    }
  }
  if (guardAt !== -1 && buildAt !== -1 && guardAt > buildAt) {
    problems.push(
      `${WORKFLOW_PATH} runs "${GUARD_STEP}" after ${FIRST_BUILD_ACTION}; the guard must refuse before anything is built`
    );
  }
  if (!workflow.includes(GUARD_SCRIPT)) {
    problems.push(`${WORKFLOW_PATH} lost the guard script path (\`${GUARD_SCRIPT}\`)`);
  }

  const guardScript = path.join(process.cwd(), GUARD_SCRIPT);
  if (!fs.existsSync(guardScript)) {
    problems.push(`${GUARD_SCRIPT} is missing - it is what refuses the live repo`);
  } else {
    const script = fs.readFileSync(guardScript, 'utf8');
    for (const [needle, description] of [
      ['AskKim/Pedigree', 'the live repo it refuses'],
      ["DEV_MARKER_VARIABLE = 'DEV_PAGES_REPO'", 'the marker variable it reads'],
      ['process.exit(1)', 'the hard failure (a skip would read like a published site)'],
    ] as const) {
      if (!script.includes(needle)) {
        problems.push(`${GUARD_SCRIPT} lost ${description} (\`${needle}\`)`);
      }
    }
  }

  const scripts = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')
  ) as { scripts?: Record<string, string> };
  const defined = new Set(Object.keys(scripts.scripts ?? {}));
  const invoked = new Set(
    Array.from(workflow.matchAll(/\bbun run ([\w:.-]+)/g), (match) => match[1]).filter(
      (name) => !name.startsWith('-')
    )
  );
  for (const name of [...invoked].sort()) {
    if (!defined.has(name)) {
      problems.push(`${WORKFLOW_PATH} runs \`bun run ${name}\`, but package.json has no such script`);
    }
  }
  if (invoked.size === 0) problems.push(`${WORKFLOW_PATH} runs no package script through Bun`);
}

if (fs.existsSync(path.join(process.cwd(), DROPPED_DEV_COPY_PATH))) {
  problems.push(
    `${DROPPED_DEV_COPY_PATH} is back: it is a second dev publish path, and one dispatch from ${TRAIN_SCRIPT_PATH} is the only one`
  );
}

const trainFile = path.join(process.cwd(), TRAIN_PATH);
if (!fs.existsSync(trainFile)) {
  problems.push(`missing ${TRAIN_PATH} - it runs the Merge Train that publishes the dev site`);
} else {
  const train = codeLines(fs.readFileSync(trainFile, 'utf8'));
  // A `publish` job that calls the deploy steps is the second path: the dispatch would run too.
  if (/(?:deploy-pages|pages-deploy)/.test(train)) {
    problems.push(
      `${TRAIN_PATH} calls a Pages workflow itself; the dev publish is the one dispatch from ${TRAIN_SCRIPT_PATH}`
    );
  }
}

const trainScriptFile = path.join(process.cwd(), TRAIN_SCRIPT_PATH);
if (!fs.existsSync(trainScriptFile)) {
  problems.push(`missing ${TRAIN_SCRIPT_PATH} - it holds the one place a landing publishes Pages`);
} else {
  const script = codeLines(fs.readFileSync(trainScriptFile, 'utf8'));
  const dispatches = script.split(/\r?\n/).filter((line) => line.includes(`workflows/${DEV_PUBLISH_DISPATCH}/dispatches`)).length;
  if (dispatches !== 1) {
    problems.push(
      `${TRAIN_SCRIPT_PATH} has ${dispatches} dispatch(es) of ${DEV_PUBLISH_DISPATCH}; the dev publish is exactly one path`
    );
  }
  // Without this call the dispatch would be dead code: the landing would never publish.
  if (!/await publishPages\(/.test(script)) {
    problems.push(`${TRAIN_SCRIPT_PATH} no longer calls publishPages after a drain, so nothing publishes the dev site`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`[verify:pages-publication] ${problem}`);
  console.error(
    '[verify:pages-publication] The Pages build is production: keep Bun, its Pages actions and the manual publish press.'
  );
  process.exit(1);
}

console.log(
  '[verify:pages-publication] Pages workflow keeps Bun, its Pages actions and the manual publish press; the only automatic publish is the one dispatch from the Merge Train after a drain.'
);
