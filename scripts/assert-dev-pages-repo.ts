/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Stops the dev GitHub Pages workflow from publishing anywhere except the dev
 *   repository, and lets the live repository publish only by a manual press. It refuses the live
 *   repository for any automatic trigger, and it refuses any repository that cannot prove it is the
 *   dev one with the `DEV_PAGES_REPO` repository variable. A refusal is an error, not a skip: the
 *   run goes red before anything is built.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Dev-repo guard for `.github/workflows/deploy-pages.yml` (`bun scripts/assert-dev-pages-repo.ts`).
 *
 * The dev workflow also sits in the live repo so it survives the copy back to dev, so a copy can be
 * started there. This script is the first step of the workflow's `guard` job, so a refusal happens
 * before checkout, build or deploy.
 *
 * Decision takes the repository and the trigger into account:
 *
 *   - dev repo: allowed for a manual press (`workflow_dispatch`) and for `workflow_call`, proved by
 *     `vars.DEV_PAGES_REPO == github.repository`.
 *   - live repo `AskKim/Pedigree`: allowed ONLY for a manual `workflow_dispatch` press. Refused for
 *     `workflow_call`, `push`, or any other event.
 *   - any other repo, or an empty repo: refused.
 *
 * An unset variable fails the run and names what to set, because a repo that cannot prove it is dev
 * must not publish, and a silent skip reads like a published site.
 */
import { pathToFileURL } from 'node:url';

/** The live repository. Its Pages site serves `release` and is published by hand. */
export const LIVE_REPO = 'AskKim/Pedigree';

/** The repository variable the dev repo sets, and the only positive proof this file accepts. */
export const DEV_MARKER_VARIABLE = 'DEV_PAGES_REPO';

export interface RepoGuardInput {
  /** `github.repository`, for example `AskKim/A3-5`. */
  repository: string;
  /** `vars.DEV_PAGES_REPO`; empty or absent outside the dev repo. */
  declaredDevRepo?: string;
  /** `github.event_name`; for example `workflow_dispatch` or `workflow_call`. */
  eventName?: string;
  event?: string;
  githubEventName?: string;
  trigger?: string;
  github_event_name?: string;
  event_name?: string;
}

export type RepoGuardVerdict = { ok: true; reason: string } | { ok: false; message: string };

const normalize = (value: string | undefined): string =>
  (value ?? '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');

const readEvent = (input: RepoGuardInput): string => {
  const candidates = [
    input.eventName,
    input.event,
    input.githubEventName,
    input.trigger,
    input.github_event_name,
    input.event_name,
  ];
  const index = candidates.findIndex((value) => value !== undefined);
  if (index === -1) return '';
  return candidates[index] ?? '';
};

/** The whole decision, pure, so a test can hold both answers without a workflow run. */
export function devPagesRepoVerdict(input: RepoGuardInput): RepoGuardVerdict {
  const repo = normalize(input.repository);
  const declared = normalize(input.declaredDevRepo);
  const event = normalize(readEvent(input));

  if (!repo) {
    return {
      ok: false,
      message:
        'github.repository is empty, so this run cannot prove which repository it is in. The dev Pages site publishes only from the dev repo.',
    };
  }
  if (!event) {
    return {
      ok: false,
      message:
        "This run has no event name, so it cannot prove its trigger. The dev Pages site publishes only from a manual workflow_dispatch press or a workflow_call from the Merge Train, so a run with an unknown trigger is refused. Nothing was built or deployed.",
    };
  }
  if (repo === normalize(LIVE_REPO)) {
    if (event === 'workflow_dispatch') {
      return {
        ok: true,
        reason: `Live repo manual publish allowed: ${input.repository.trim()} via workflow_dispatch.`,
      };
    }
    return {
      ok: false,
      message: `This is the live repository ${LIVE_REPO}. Its GitHub Pages site serves the release branch and is published by hand from there, so the dev workflow must never build or publish in it automatically. It is allowed only for a manual workflow_dispatch press; this run is '${readEvent(input).trim() || '(none)'}', so it is refused. Nothing was built or deployed.`,
    };
  }
  const isDev = declared !== '' && declared === repo;
  if (isDev) {
    if (event === 'workflow_dispatch' || event === 'workflow_call') {
      return { ok: true, reason: `Dev repo confirmed: ${input.repository.trim()} is named by ${DEV_MARKER_VARIABLE}.` };
    }
    return {
      ok: false,
      message: `This dev repository (${input.repository.trim()}) publishes only through a manual workflow_dispatch press or a workflow_call from the Merge Train. This run is '${readEvent(input).trim() || '(none)'}', so it is refused. Nothing was built or deployed.`,
    };
  }
  if (!declared) {
    return {
      ok: false,
      message: `Cannot prove this repository (${input.repository.trim()}) is the dev preview: the repository variable ${DEV_MARKER_VARIABLE} is not set. Set ${DEV_MARKER_VARIABLE} to ${input.repository.trim()} in Settings -> Secrets and variables -> Actions -> Variables in the dev repo. Only the repo named there may publish the dev Pages site, so an unproven repo fails here instead of publishing.`,
    };
  }
  if (declared !== repo) {
    return {
      ok: false,
      message: `Cannot prove this repository (${input.repository.trim()}) is the dev preview: ${DEV_MARKER_VARIABLE} names ${input.declaredDevRepo?.trim()}, which is a different repository. Set ${DEV_MARKER_VARIABLE} to ${input.repository.trim()} in the repo that may publish the dev Pages site, and only there.`,
    };
  }
  return {
    ok: false,
    message: `This repository (${input.repository.trim()}) is not allowed to publish the dev Pages site.`,
  };
}

/** Runs the guard from the environment of the workflow step. */
function main(): void {
  const repository = process.env.GITHUB_REPOSITORY ?? '';
  const declaredDevRepo = process.env.DEV_PAGES_REPO ?? '';
  const verdict = devPagesRepoVerdict({
    repository,
    declaredDevRepo,
    eventName: process.env.GITHUB_EVENT_NAME ?? process.env.EVENT_NAME ?? process.env.GITHUB_EVENT,
  });
  if (!verdict.ok) {
    console.error(`::error::${verdict.message}`);
    process.exit(1);
  }
  console.log(`[assert-dev-pages-repo] ${verdict.reason}`);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}