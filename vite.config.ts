/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Builds and serves the web app, including the offline install and the site's address tokens.
 * PART 2 — FOR AI / DEVELOPERS: Vite + PWA + Tailwind build config; injects the SITE tokens from scripts/siteIdentity.ts and emits the prompts catalog manifest.
 */

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { buildIdentityLabel, readBuildIdentity, type BuildIdentity } from './scripts/buildIdentity.ts';
import { BUILD_CSS_TARGETS, BUILD_SYNTAX_TARGETS } from './scripts/buildTargets.ts';
import { emitPrerenderedPages } from './scripts/prerender.ts';
import {
  isDevPreviewRepo,
  resolveSiteIdentity,
  siteIdentityPlugin,
} from './scripts/siteIdentity.ts';
import { cspMetaPlugin } from './scripts/vite-plugin-csp.ts';
import { llmsAlternateLinkPlugin } from './scripts/vite-plugin-llms-alternate.ts';
import { omitHiddenScreensPlugin } from './scripts/vite-plugin-omit-hidden-screens.ts';
import { omitHiddenPayloadsPlugin } from './scripts/vite-plugin-omit-hidden-payloads.ts';
import { minifyBootAssetsPlugin } from './scripts/vite-plugin-minify-boot-assets.ts';
import { bootMapPlugin } from './scripts/vite-plugin-boot-map.ts';
import { promptsProsePlugin } from './scripts/vite-plugin-prompts-prose.ts';
import { teamworkDocsPlugin } from './scripts/vite-plugin-teamwork-docs.ts';
import { VITE_HMR_CLIENT_STUB_SOURCE } from './src/app/devHmrClientStub.ts';
import { buildPromptsCatalogManifest } from './src/domain/promptsCatalog.ts';
import { DEEP_LINKABLE_ROUTE_NAMES } from './src/domain/deepLinkRoutes.ts';
import { routeSlugFor } from './src/domain/routePaths.ts';

/**
 * The hosts the built-app preview server (`npm run preview`) may answer for.
 *
 * Preview hostnames change per sandbox, so none is hardcoded: `PREVIEW_ALLOWED_HOSTS` (comma or
 * space separated) wins, then the gitignored `.preview-hosts` file. Only named hosts are admitted —
 * never a blanket allowlist. Without either source the server stays reachable from localhost only,
 * which is what Vite already does.
 */
function previewAllowedHosts(): string[] {
  const fromEnv = process.env.PREVIEW_ALLOWED_HOSTS?.trim();
  const text =
    fromEnv ?? (existsSync('.preview-hosts') ? readFileSync('.preview-hosts', 'utf8') : '');
  const hosts = text
    .split(/[\s,]+/)
    .map((host) => host.trim())
    .filter(Boolean);
  // Lean AI Studio dev repos carry `.ai-studio-slim-meta.json`; admitting `.run.app` here lets
  // first boot serve the preview iframe without a manual `.preview-hosts` file, while keeping the
  // home repo unchanged and preserving the array shape for `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS`.
  if (existsSync('.ai-studio-slim-meta.json') && !hosts.includes('.run.app')) {
    hosts.push('.run.app');
  }
  return hosts;
}

async function collectPromptFiles(
  dir: string,
  relativePrefix: string,
  filesByPath: Record<string, string>
): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  await Promise.all(
    entries.map(async (entry) => {
      if (entry.name.startsWith('.')) return;
      const fullPath = path.join(dir, entry.name);
      const relativePath = `${relativePrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        // The preflight step library (and its gitignored sweep reports) is tooling for a sweep,
        // not published keeper prompts: it stays out of the Prompts Directory manifest.
        if (relativePath === 'prompts/preflight/uni') return;
        await collectPromptFiles(fullPath, relativePath, filesByPath);
        return;
      }
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) return;
      filesByPath[relativePath] = await fs.readFile(fullPath, 'utf8');
    })
  );
}

async function scanPromptsFolderOnDisk(rootDir: string) {
  const promptsDir = path.resolve(rootDir, 'prompts');
  const filesByPath: Record<string, string> = {};
  try {
    // The catalog itself drops the readme/template companions; the scan only
    // decides what to read, and markdown is the only prompt format.
    await collectPromptFiles(promptsDir, 'prompts', filesByPath);
  } catch {
    // Return empty manifest if /prompts/ directory is temporarily missing
  }
  return buildPromptsCatalogManifest(filesByPath, new Date().toISOString(), true);
}

function promptsDirectoryPlugin(): Plugin {
  const rootDir = import.meta.dirname;
  return {
    name: 'prompts-directory-manifest',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] || '';
        if (!url.endsWith('/prompts-manifest.json')) {
          next();
          return;
        }
        void scanPromptsFolderOnDisk(rootDir)
          .then((manifest) => {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store, max-age=0');
            res.end(JSON.stringify(manifest));
          })
          .catch((err) => {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Failed to scan /prompts/ directory.',
              })
            );
          });
      });
    },
    async generateBundle() {
      const manifest = await scanPromptsFolderOnDisk(rootDir);
      this.emitFile({
        type: 'asset',
        // Out of the crawlable static root: the corpus is fetched on demand by the Prompts
        // directory, not linked from any page. `assets/` plus the `robots.txt` block keeps it out
        // of a crawler's page budget, and the fetch carries a `?ts=` cache-buster.
        fileName: 'assets/prompts-manifest.json',
        source: JSON.stringify(manifest, null, 2),
      });
    },
  };
}

/**
 * Minifies the built index.html before the CSP hashes are added: comments and layout whitespace
 * cost about 4 KiB of the precached install bundle. Script, style, pre and textarea blocks stay
 * byte-for-byte, so the inline boot guard and its CSP hash do not change.
 */
function minifyBuiltHtmlPlugin(): Plugin {
  return {
    name: 'pedigree:minify-built-html',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html
          .split(/(<(?:script|style|pre|textarea)\b[^>]*>[\s\S]*?<\/(?:script|style|pre|textarea)>)/i)
          .map((part, index) =>
            index % 2 === 1
              ? part
              : part
                  // Keep the prerender markers: `prerenderPlugin` reads them from the emitted shell.
                  .replace(/<!--(?!\s*PRERENDER_)[\s\S]*?-->/g, '')
                  .replace(/\s+/g, ' ')
          )
          .join('')
          .trim();
      },
    },
  };
}

function stripDevSourceMapTrailer(text: string): string {
  let out = text;
  const inlineJsIdx = out.lastIndexOf('//# sourceMappingURL=data:');
  if (inlineJsIdx !== -1) {
    const nextNl = out.indexOf('\n', inlineJsIdx);
    if (nextNl === -1 || !/\S/.test(out.slice(nextNl))) {
      out = out.slice(0, inlineJsIdx).trimEnd();
    }
  }
  const inlineCssIdx = out.lastIndexOf('/*# sourceMappingURL=data:');
  if (inlineCssIdx !== -1) {
    const closeIdx = out.indexOf('*/', inlineCssIdx + 2);
    const tail = closeIdx === -1 ? '' : out.slice(closeIdx + 2);
    if (!/\S/.test(tail)) {
      out = out.slice(0, inlineCssIdx).trimEnd();
    }
  }
  const extMapIdx = out.lastIndexOf('//# sourceMappingURL=');
  if (
    extMapIdx !== -1 &&
    (out.indexOf('\n', extMapIdx) === -1 || !/\S/.test(out.slice(out.indexOf('\n', extMapIdx))))
  ) {
    out = out.slice(0, extMapIdx).trimEnd();
  }
  return out;
}

/**
 * Dev-only: remove Vite's HMR client from the served page.
 *
 * This config sets `server.hmr: false` and `server.ws: false` on purpose (no flicker loops in the
 * preview iframes), but Vite still injects `/@vite/client`, and that client opens
 * `new WebSocket(…?token=…, 'vite-hmr')` twice: once against the page host and once against the
 * *configured* `server.port`. When the server had to pick another port because 3000 was taken, that
 * second socket can never connect, so every load logs two errors for a feature that is switched off.
 *
 * Dropping the tag is the only place that decision can actually be enforced. Nothing in `src/` uses
 * `import.meta.hot`, and file watching is disabled too, so the client has no job here.
 */
function stripViteHmrClientPlugin(): Plugin {
  return {
    name: 'strip-vite-hmr-client',
    apply: 'serve',
    enforce: 'post',
    transformIndexHtml(html) {
      return html.replace(/\s*<script\b[^>]*src="[^"]*\/@vite\/client"[^>]*>\s*<\/script>/g, '');
    },
  };
}

/**
 * Dev-only: answer `/@vite/client` with a stub that cannot open a socket.
 *
 * Dropping the tag is not enough. `@vitejs/plugin-react` has every JSX module import
 * `/@react-refresh`, and the refresh runtime imports `injectQuery` from `/@vite/client`, so the
 * HMR client was still being loaded — and it dials `wss://<host>/?token=…` and
 * `wss://<configured host>:<port>/` on start-up. That is where the two per-load console errors came
 * from: the tag was gone, the client was not, and `server.hmr`/`server.ws` are off because this
 * preview must not flicker.
 *
 * The middleware runs before Vite's transform middleware, so nothing else can serve the real
 * module. The exports mirror the five the real client offers. `updateStyle`/`removeStyle` must keep
 * their real behaviour even though HMR is off: every CSS import in dev is transformed into
 * `import { updateStyle } from '/@vite/client'` and injects its sheet through that call, so stubbing
 * them to no-ops served the whole dev preview unstyled while production was fine. `ErrorOverlay`
 * logs instead of rendering a dialog the app's own CrashErrorBoundary would already have caught.
 */
function stubViteHmrClientPlugin(): Plugin {
  const stub = VITE_HMR_CLIENT_STUB_SOURCE;
  return {
    name: 'stub-vite-hmr-client',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if ((req.url || '').split('?')[0] !== '/@vite/client') return next();
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(stub);
      });
    },
  };
}

function devInlineSourcemapStripPlugin(): Plugin {
  return {
    name: 'dev-inline-sourcemap-strip',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((_req, res, next) => {
        const origEnd = res.end.bind(res);
        // Strip 9+ MB of base64 inline sourcemaps in dev preview so mobile Chrome iframes stay well under renderer RAM limits.
        res.end = function patchedEnd(
          this: typeof res,
          chunk?: unknown,
          encoding?: unknown,
          cb?: unknown
        ) {
          const contentType = String(res.getHeader('content-type') || '');
          const hasEncoding = Boolean(
            res.getHeader('content-encoding') || res.getHeader('transfer-encoding')
          );
          const isJsOrCss =
            contentType.includes('javascript') || contentType.includes('text/css');
          if (!hasEncoding && isJsOrCss && (typeof chunk === 'string' || Buffer.isBuffer(chunk))) {
            const rawText = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
            if (rawText.includes('sourceMappingURL=')) {
              const stripped = stripDevSourceMapTrailer(rawText);
              if (stripped !== rawText) {
                const byteLen = Buffer.byteLength(stripped, 'utf8');
                if (!res.headersSent) {
                  res.setHeader('Content-Length', String(byteLen));
                }
                if (typeof encoding === 'function') {
                  return origEnd(stripped, encoding as () => void);
                }
                if (typeof cb === 'function') {
                  return origEnd(stripped, (encoding as BufferEncoding) || 'utf8', cb as () => void);
                }
                return origEnd(stripped, 'utf8');
              }
            }
          }
          if (typeof encoding === 'function') {
            return origEnd(chunk as string | Buffer, encoding as () => void);
          }
          if (typeof cb === 'function') {
            return origEnd(
              chunk as string | Buffer,
              encoding as BufferEncoding,
              cb as () => void
            );
          }
          if (encoding !== undefined) {
            return origEnd(chunk as string | Buffer, encoding as BufferEncoding);
          }
          return origEnd(chunk as string | Buffer);
        } as typeof res.end;
        next();
      });
    },
  };
}

function devLucideDirectImportPlugin(): Plugin {
  const rootDir = import.meta.dirname;
  let iconMapPromise: Promise<Map<string, string>> | null = null;

  async function loadLucideIconMap(): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    try {
      const candidatePaths = [
        path.resolve(rootDir, 'node_modules/lucide-react/dist/esm/lucide-react.mjs'),
        path.resolve(rootDir, 'node_modules/lucide-react/dist/esm/lucide-react.js'),
      ];
      let barrel = '';
      for (const barrelPath of candidatePaths) {
        try {
          barrel = await fs.readFile(barrelPath, 'utf8');
          if (barrel) break;
        } catch {
          // Try next lucide-react ESM entry extension
        }
      }
      if (!barrel) return map;
      const lineRe = /export\s*\{([^}]+)\}\s*from\s*['"]\.\/icons\/([^'"]+)['"]/g;
      let match: RegExpExecArray | null;
      while ((match = lineRe.exec(barrel)) !== null) {
        const specBlock = match[1];
        const iconFile = match[2];
        const parts = specBlock.split(',');
        for (const part of parts) {
          const aliasMatch = part.trim().match(/^default\s+as\s+([A-Za-z0-9_$]+)$/);
          if (aliasMatch) {
            map.set(aliasMatch[1], `lucide-react/dist/esm/icons/${iconFile}`);
          }
        }
      }
    } catch {
      // Fallback gracefully to barrel import if lucide-react ESM layout changes
    }
    return map;
  }

  return {
    name: 'dev-lucide-direct-import',
    apply: 'serve',
    enforce: 'pre',
    async transform(code, id) {
      if (id.includes('node_modules') || !code.includes('lucide-react')) {
        return null;
      }
      if (!/\.(?:[cm]?tsx?|[cm]?jsx?)(?:\?.*)?$/.test(id)) {
        return null;
      }
      if (!iconMapPromise) {
        iconMapPromise = loadLucideIconMap();
      }
      const iconMap = await iconMapPromise;
      if (iconMap.size === 0) return null;

      let changed = false;
      const rewritten = code.replace(
        /import\s*(type\s+)?\{([^}]+)\}\s*from\s*['"]lucide-react['"]\s*;?/g,
        (fullMatch, isTypeOnly: string | undefined, specifiersBlock: string) => {
          if (isTypeOnly) return fullMatch;
          const directLines: string[] = [];
          const fallbackSpecifiers: string[] = [];

          for (const rawSpec of specifiersBlock.split(',')) {
            const spec = rawSpec.trim();
            if (!spec) continue;
            if (/^type\s+/.test(spec)) {
              fallbackSpecifiers.push(spec);
              continue;
            }
            const asMatch = spec.match(/^([A-Za-z0-9_$]+)(?:\s+as\s+([A-Za-z0-9_$]+))?$/);
            if (!asMatch) {
              fallbackSpecifiers.push(spec);
              continue;
            }
            const importedName = asMatch[1];
            const localName = asMatch[2] || importedName;
            const directPath = iconMap.get(importedName);
            if (directPath) {
              directLines.push(`import ${localName} from '${directPath}';`);
            } else {
              fallbackSpecifiers.push(spec);
            }
          }

          if (directLines.length === 0) return fullMatch;
          changed = true;
          if (fallbackSpecifiers.length > 0) {
            directLines.push(`import { ${fallbackSpecifiers.join(', ')} } from 'lucide-react';`);
          }
          return directLines.join('\n');
        }
      );

      return changed ? { code: rewritten, map: null } : null;
    },
  };
}

function devServiceWorkerCleanupPlugin(): Plugin {
  const selfDestructSw = `
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clientsList = await self.clients.matchAll({ type: 'window' });
    for (const client of clientsList) {
      client.postMessage({ type: 'DEV_SW_UNREGISTERED' });
    }
  })());
});
`;
  return {
    name: 'dev-sw-cleanup',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] || '';
        if (url.endsWith('/dev-sw.js') || url.endsWith('/sw.js')) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(selfDestructSw);
          return;
        }
        if (url.endsWith('/version.json') || url.endsWith('/status.json')) {
          res.setHeader('Cache-Control', 'no-store, max-age=0');
        }
        next();
      });
    },
  };
}

function importFolderGuardPlugin(): Plugin {
  const importRoot = path.resolve(import.meta.dirname, 'import') + path.sep;
  return {
    name: 'import-folder-isolation-guard',
    resolveId(source, importer) {
      if (
        source.startsWith('/import/') ||
        source === '/import' ||
        source.startsWith('@/import/')
      ) {
        throw new Error(
          `Blocked import from protected /import/ folder ("${source}"). Reading is allowed, but executing or bundling /import/ requires explicit confirmation.`
        );
      }
      if (importer && source.startsWith('.')) {
        const resolved = path.resolve(path.dirname(importer), source);
        if (resolved.startsWith(importRoot)) {
          throw new Error(
            `Blocked import from protected /import/ folder ("${source}"). Reading is allowed, but executing or bundling /import/ requires explicit confirmation.`
          );
        }
      }
      return null;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] || '';
        if (url === '/import' || url.startsWith('/import/')) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Forbidden: /import/ is read-only and cannot be served or executed without confirmation.');
          return;
        }
        next();
      });
    },
  };
}

/**
 * Writes `dist/build.json` with the entry chunk this build actually emitted.
 *
 * The Settings page compares its own `import.meta.url` against this file to say whether the copy
 * the browser is running is still the one the server serves (IMP-310). The file is left out of the
 * Workbox precache glob on purpose: a cached answer would let a stale copy claim to be current.
 * Build only (`apply: 'build'`), so `npm run dev` keeps serving a single in-memory graph.
 */
/**
 * Drops the sqlite-wasm OPFS async proxy asset when no emitted chunk references it. Vite emits the
 * proxy as a side effect of transforming the lazy pool driver even when the driver chunk itself is
 * tree-shaken out (S2 wires the driver into the adapter ladder, which is dormant in this build); an
 * unreferenced proxy would add a chunk and miss the unchanged chunk-count ceiling. When a later build
 * keeps the driver chunk, its reference keeps the proxy asset.
 */
function dropUnreferencedSqliteProxyAssetPlugin(): Plugin {
  return {
    name: 'drop-unreferenced-sqlite-proxy-asset',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((item) => item.type === 'chunk');
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type !== 'asset') continue;
        const unreferencedProxy = /^assets\/sqlite3-opfs-async-proxy-.*\.js$/.test(fileName);
        // PREFLIGHT-WARTS R5: the unreferenced hashed @sqlite.org/sqlite-wasm binary is emitted as a
        // side effect too; the same-origin copy under `sqlite-wasm/` is the only one served, so an
        // unreferenced hashed copy is dead weight in the gzip total.
        const unreferencedWasm = /^assets\/sqlite3-.*\.wasm$/.test(fileName);
        if (!unreferencedProxy && !unreferencedWasm) continue;
        if (!chunks.some((chunk) => chunk.code.includes(fileName))) delete bundle[fileName];
      }
    },
  };
}

function buildManifestPlugin(): Plugin {
  return {
    name: 'emit-build-manifest',
    apply: 'build',
    async generateBundle(_options, bundle) {
      const entry = Object.values(bundle).find(
        (output) => output.type === 'chunk' && output.isEntry
      );
      if (!entry || entry.type !== 'chunk') return;

      let appVersion: string | null = null;
      try {
        const raw = await fs.readFile(path.resolve(process.cwd(), 'public/version.json'), 'utf8');
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && 'appVersion' in parsed) {
          const candidate = (parsed as { appVersion?: unknown }).appVersion;
          appVersion = typeof candidate === 'string' ? candidate : null;
        }
      } catch {
        // version.json is optional here; the stamp falls back to the compiled version.
      }

      this.emitFile({
        type: 'asset',
        fileName: 'build.json',
        source: JSON.stringify(
          {
            entry: entry.fileName,
            appVersion,
            builtAt: new Date().toISOString(),
            commit: buildIdentityLabel(readBuildIdentity()),
            dev: false,
          },
          null,
          2
        ),
      });
    },
  };
}

/**
 * Answers `/build.json` on the dev server with the commit that server is actually serving.
 *
 * A dev server emits no build, so without this the stamp can only say "dev" and reads as an
 * unresolved mismatch next to a deployed copy. This names the same identity a deployment does and
 * flags `dev: true`, so the stamp can label the surface instead of guessing.
 */
/** Git's answer, or '' when git is unavailable (a packed bundle, a CI image without git). */
function readGit(...args: string[]): string {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function devBuildManifestPlugin(identity: BuildIdentity): Plugin {
  return {
    name: 'serve-dev-build-manifest',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (!url.endsWith('/build.json')) {
          next();
          return;
        }
        void (async () => {
          let appVersion: string | null = null;
          try {
            const raw = await fs.readFile(
              path.resolve(process.cwd(), 'public/version.json'),
              'utf8'
            );
            const parsed: unknown = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && 'appVersion' in parsed) {
              const candidate = (parsed as { appVersion?: unknown }).appVersion;
              appVersion = typeof candidate === 'string' ? candidate : null;
            }
          } catch {
            // version.json is optional here; the stamp falls back to the compiled version.
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(
            JSON.stringify(
              {
                entry: 'dev',
                dev: true,
                appVersion,
                builtAt: new Date().toISOString(),
                commit: buildIdentityLabel(identity),
                // The repo as it stands right now, asked of git at request time. The banner in the
                // shell compares this with the commit compiled into the page, so a working tree
                // that moved on since the page was built shows "+dirty" instead of looking current.
                repoHead: readGit('rev-parse', '--short', 'HEAD'),
                repoDirty: readGit('status', '--porcelain').trim() !== '',
              },
              null,
              2
            )
          );
        })();
      });
    },
  };
}

function oldFolderGuardPlugin(): Plugin {
  const oldRoot = path.resolve(import.meta.dirname, 'old') + path.sep;
  return {
    name: 'old-folder-isolation-guard',
    resolveId(source, importer) {
      if (
        source.startsWith('/old/') ||
        source === '/old' ||
        source.startsWith('@/old/')
      ) {
        throw new Error(
          `Blocked import from inactive /old/ folder ("${source}"). /old/ contains inactive code and old versions excluded from runtime.`
        );
      }
      if (importer && source.startsWith('.')) {
        const resolved = path.resolve(path.dirname(importer), source);
        if (resolved.startsWith(oldRoot)) {
          throw new Error(
            `Blocked import from inactive /old/ folder ("${source}"). /old/ contains inactive code and old versions excluded from runtime.`
          );
        }
      }
      return null;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] || '';
        if (url === '/old' || url.startsWith('/old/')) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Forbidden: /old/ contains inactive code and old versions excluded from runtime.');
          return;
        }
        next();
      });
    },
  };
}

/**
 * Emits the per-screen pages into `dist/` once the shell is written.
 *
 * `writeBundle` runs before every `closeBundle`, which is where vite-plugin-pwa globs `dist/`
 * for the precache list, so the twelve pages are in the offline cache on the first install
 * instead of being appended after it.
 */
function prerenderPlugin(): Plugin {
  let distDir = path.resolve('dist');
  let identity = resolveSiteIdentity();
  return {
    name: 'prerender-crawl-surface',
    apply: 'build',
    configResolved(config) {
      distDir = path.resolve(config.root, config.build.outDir);
      // Mirror `siteIdentityPlugin` exactly: the identity follows Vite's resolved base, the address
      // the build is served from, so a prerendered page's canonical cannot name another address.
      identity = resolveSiteIdentity({ rootDir: config.root, base: config.base });
    },
    async writeBundle() {
      await emitPrerenderedPages({ distDir, identity });
    },
  };
}

export default defineConfig(() => {
  // Hardcoded '/' keeps AI Studio from prompting for VITE_BASE_PATH (IMP-008).
  // GitHub Pages subpath builds run via Bun in .github/workflows/deploy-pages.yml passing `--base=...` on CLI.
  const basePath = '/';
  const identity = readBuildIdentity();
  // The owner's dev preview build, proved by `DEV_PAGES_REPO` naming this repository (the same proof
  // the robots policy and the Pages guard use). One value decides both halves of the module switch,
  // so the bundle and the omission plugin cannot disagree: the compiled `admin` word below, and
  // `devPreview` on the plugin. The keeper build is everything else — the live site, CI, a local
  // build — and it compiles and ships `MODULE_STATUS`' keeper word, `hidden`.
  const devPreview = isDevPreviewRepo();

  return {
    base: basePath,
    // The commit this surface runs, compiled into the bundle so the stamp can name it even when
    // `/build.json` cannot be fetched (offline, or a dev server before this existed).
    define: {
      'import.meta.env.VITE_BUILD_COMMIT': JSON.stringify(buildIdentityLabel(identity)),
      // The `admin` row of `MODULE_STATUS` in `src/app/moduleHiderIds.ts` reads this name; `typeof`
      // keeps a plain Node import safe, where it stays undefined and the build keeps `hidden`.
      __PEDIGREE_ADMIN_STATUS__: JSON.stringify(devPreview ? 'active' : 'hidden'),
    },
    plugins: [
      devBuildManifestPlugin(identity),
      devLucideDirectImportPlugin(),
      devInlineSourcemapStripPlugin(),
      stripViteHmrClientPlugin(),
      stubViteHmrClientPlugin(),
      react(),
      tailwindcss(),
      importFolderGuardPlugin(),
      oldFolderGuardPlugin(),
      omitHiddenScreensPlugin({ devPreview }),
      omitHiddenPayloadsPlugin(),
      buildManifestPlugin(),
      dropUnreferencedSqliteProxyAssetPlugin(),
      // Records which source files each chunk holds, outside `dist/`, for `verify:hidden-boot`.
      bootMapPlugin(),
      devServiceWorkerCleanupPlugin(),
      promptsDirectoryPlugin(),
      siteIdentityPlugin(),
      llmsAlternateLinkPlugin(),
      prerenderPlugin(),
      minifyBuiltHtmlPlugin(),
      cspMetaPlugin(),
      minifyBootAssetsPlugin(),
      // The prompt corpus ships as one gzip payload instead of 712 KiB of inlined markdown: the
      // Prompts Directory inflates it when it opens. Data, not code — see `dataChunks` below.
      promptsProsePlugin(),
      teamworkDocsPlugin({ devPreview }),
      VitePWA({
        registerType: 'prompt',
        // A `share_target` with `method: POST` cannot be answered by a generated Workbox worker, so
        // the offline worker is hand-written in `src/sw.ts` and Workbox only injects the precache
        // manifest into it. `rollupFormat: 'iife'` keeps it a classic script, so registration stays
        // the same call the app already makes.
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        injectManifest: {
          rollupFormat: 'iife',
          globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm,woff,woff2}'],
          // Install-UI screenshots are shipped but never fetched by the app, so they are not precached.
          globIgnores: [
            'screenshots/**',
            'social-card.png',
            // Browser tab icon only; the offline app never reads it, so it stays out of the
            // precache to keep the unchanged precache ceiling while weight input ships.
            'favicon.ico',
            // The static privacy page is opened online from Settings and About; it is not a screen
            // the offline app boots, so keeping it out of the precache leaves the install budget unchanged.
            'privacy.html',
            // The Windows shell's static print page and its script: only the Tauri print window
            // loads them, never the browser app, so they stay out of the precache and install budget.
            'desktop-print.html',
            'desktop-print.js',
            'desktop-sandbox-chooser.html',
            'desktop-sandbox-chooser.js',
            // iOS launch plates: the system fetches one of them while the installed app starts, the
            // app itself never does, so precaching nine plate-sized PNGs would cost the install
            // budget for a picture the service worker can never serve anything from.
            'splash/**',
            // PREFLIGHT-WARTS R5 budget trim: favicons and the Safari mask icon are browser-chrome
            // art fetched when online, never needed for an offline open, so they stay out.
            'mask-icon.svg',
            'favicon-16x16.png',
            'favicon-32x32.png',
            // ADMIN-DEV-BULLETPROOF-1: Kim ruled on 2026-12-17 that Admin and Developer have to be
            // reachable even offline and after an update, because a rescue is impossible without
            // them. Her ruling overrides the earlier online-only rule for the Admin cluster
            // (AdminScreen, AdminWorkflowsScreen, HideModuleHelperPage, SuggestionsBacklogScreen,
            // PromptsDirectoryScreen and the child pages bundled into AdminScreen) and for the
            // Developer screen (DevelopmentRouteView and its tabs). They stay in the precache so a
            // stale or offline installed copy can open them; the unrelated hidden modules below
            // stay excluded.
            // The OCR engine (worker + WASM core + English data, ~6.8 MiB) is fetched on first scan
            // and kept by the `ocr-engine` CacheFirst route in `src/sw.ts`. Audit 17 checked
            // precaching it: the keeper build measures 4644 KiB against the 4655 KiB ceiling, so
            // even the 109 KiB worker alone breaks the budget. It stays out and works offline from
            // the first scan onward through the runtime cache.
            'ocr/**',
            // S1: the OPFS SAH-pool SQLite wasm binary is served same-origin from `public/sqlite-wasm/`
            // for the lazy pool driver. The driver is still unreachable at runtime, and the SQLite
            // binary the app does load (`assets/sql-wasm-*.wasm`, sql.js) is matched by the precache
            // glob already. The ~888 KiB binary stays out of the precache.
            'sqlite-wasm/**',
            // S5: the OPFS SAH-pool driver chunk and its @sqlite.org/sqlite-wasm payload load only
            // through `await import()` after the capability probe succeeds, so they stay out of the
            // service-worker precache (the syntax floor gate excludes this same chunk by name).
            'assets/sqliteOpfsVfsAdapter-*.js',
            // S2: the same lazy driver's sqlite-wasm payload assets are emitted under hashed
            // `assets/sqlite3-*` names, so they stay out of the precache too.
            'assets/sqlite3-*.wasm',
            'assets/sqlite3-opfs-async-proxy-*.js',
            // KEEPER-PRECACHE-TRIM-1 (owner budget call, 2026-12-22): the backup archive chunk is
            // reached only through the archive worker or a dynamic `import()` on the backup and
            // .ZIP export path, so it stays out of the precache and is fetched on first use. The
            // ceiling stays 4,639 KiB; the boot closure is unchanged.
            'assets/backupArchive-*.js',
            // The Admin Simulate errors page is a dev-preview-only test tool, loaded lazily from
            // AdminScreen and never part of a keeper build. It is precached so the screen opens
            // cold offline in the dev preview; a keeper build omits the chunk whole.
            // The sync conflict harness is a dev-only tool behind `?devHarness=1`, not linked
            // from any screen. It is lazy-loaded on demand and never needed for an offline open,
            // so it stays out of the precache.
            'assets/SyncConflictHarnessPanel-*.js',
            // Service-worker registration glue is imported only when the app is online (offline
            // boot defers registration until the network returns), so the worker fetches it on
            // demand instead of every install carrying it in the precache.
            'assets/workbox-window.prod.es5-*.js',
            // The twelve prerendered screen pages (`<screen>/index.html`, written by
            // `scripts/prerender.ts`) exist so a crawler sees a real page at each address, and a
            // crawler is always online. They stay in the build and on the server; an installed copy
            // opens a screen through the precached landing shell instead (`respondToNavigation` in
            // `src/sw.ts` resolves the route from the path). Precaching them cost ~229 KiB of the
            // install budget on every device for text no offline open can read.
            // Both addresses the build writes: the route id (the legacy segment, kept as its own
            // page) and the published slug. Naming only the id let `import-export/index.html`
            // (18,885 B) reach the precache; naming only the slug would have let the legacy page in
            // instead. `importExport` is the one route where the two differ, so this list is exact.
            ...new Set(
              DEEP_LINKABLE_ROUTE_NAMES.flatMap((name) => [
                `${name}/index.html`,
                `${routeSlugFor(name)}/index.html`,
              ])
            ),
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        // No `includeAssets`: every icon it used to list is matched by `globPatterns` already, so
        // listing it again put the same six files in the precache twice — 43 KiB of the install
        // budget for a second copy of `icon.svg`, the two app icons and the maskable pair.
        // `includeManifestIcons` does the same for the manifest's four icons (the plugin's default
        // is `true`), so the glob keeps one copy of each and this keeps the second out.
        includeManifestIcons: false,

        manifest: {
          id: './',
          name: 'Free Pedigree Project',
          short_name: 'Free Pedigree Project',
          lang: 'en-US',
          // One sentence for every description surface (meta, OG, Twitter, JSON-LD, manifest): five
          // different phrasings split the entity across names nothing matches on.
          description:
            'Free, open-source, offline-first livestock registry and pedigree generator with Wright COI genetics. Works 100% offline.',
          theme_color: '#141814',
          background_color: '#141814',
          display: 'standalone',
          // Installed Android/desktop launches reuse the running window instead of stacking duplicates.
          // Long-press targets on an installed app. Each url uses the same `?route=` deep link the
          // QR codes already emit, so a shortcut lands on a workspace instead of the landing screen.
          shortcuts: [
            {
              name: 'Open dashboard',
              short_name: 'Dashboard',
              url: './?route=dashboard',
              icons: [{ src: 'pedigree-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Open herd',
              short_name: 'Herd',
              url: './?route=herd',
              icons: [{ src: 'pedigree-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Import or export',
              short_name: 'Files',
              url: './?route=importExport',
              icons: [{ src: 'pedigree-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
          // "Open with" for a backup file. The action is the same `?route=` deep link the shortcuts
          // use, so a launch lands on the import hub, which subscribes to the incoming-file port.
          file_handlers: [
            {
              action: './?route=importExport',
              accept: {
                'application/json': ['.json'],
                'application/zip': ['.zip'],
                'application/vnd.sqlite3': ['.sqlite', '.sqlite3', '.db'],
              },
            },
          ],
          // The system share sheet can post a backup file straight to the app; the service worker
          // parks it in the shared inbox (`src/domain/shareTargetInbox.ts`) and redirects to the hub.
          share_target: {
            action: './?route=importExport',
            method: 'POST',
            enctype: 'multipart/form-data',
            params: {
              files: [
                {
                  name: 'files',
                  accept: [
                    'application/json',
                    'application/zip',
                    'application/vnd.sqlite3',
                    'application/octet-stream',
                  ],
                },
              ],
            },
          },
          // Captures of the running app (not artwork): the install UI shows what the user is installing.
          screenshots: [
            {
              src: 'screenshots/app-narrow.png',
              sizes: '750x1334',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'Workspace hub with the species switcher',
            },
            {
              src: 'screenshots/app-wide.png',
              sizes: '1280x720',
              type: 'image/png',
              form_factor: 'wide',
              label: 'The same workspace on a desktop window',
            },
          ],
          display_override: ['standalone'],
          launch_handler: { client_mode: 'navigate-existing' },
          // Installed-app links (QR codes, shortcut urls) stay inside the app instead of a browser tab.
          handle_links: 'preferred',
          orientation: 'any',
          scope: './',
          start_url: './',
          icons: [
            {
              src: 'pedigree-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'pedigree-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'pedigree-maskable-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'pedigree-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },

        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: [
        { find: '@', replacement: path.resolve(import.meta.dirname, '.') },
        { find: '@engine/react', replacement: path.resolve(import.meta.dirname, 'node_modules/@askkim/offline-pwa-engine/src/utils') },
        { find: '@engine', replacement: path.resolve(import.meta.dirname, 'node_modules/@askkim/offline-pwa-engine/src/engine') },
        { find: '@features', replacement: path.resolve(import.meta.dirname, 'node_modules/@askkim/offline-pwa-engine/src/features') },
        {
          find: /^@utils\/(canvasUtils|comboboxListPlacement|comboboxNav|perfTiming|useAccessibleDialog|useActionNotice|useAsyncSubmitLock|useKeyboardInset|useVirtualWindow)$/,
          replacement: `${path.resolve(import.meta.dirname, 'node_modules/@askkim/offline-pwa-engine/src/utils')}/$1`,
        },
        { find: '@utils', replacement: path.resolve(import.meta.dirname, 'src/utils') },
        // Explicit file: on Windows `src/app` + `.tsx` resolves to `src/App.tsx` through the
        // case-insensitive filesystem, so the barrel alias must name `index.ts` directly.
        {
          find: /^@app$/,
          replacement: path.resolve(import.meta.dirname, 'src/app/index.ts'),
        },
        {
          find: /^@app\//,
          replacement: `${path.resolve(import.meta.dirname, 'src/app')}/`,
        },
        { find: '@domain', replacement: path.resolve(import.meta.dirname, 'src/domain') },
      ],
    },
    optimizeDeps: {
      entries: ['index.html'],
      exclude: ['lucide-react', '@askkim/offline-pwa-engine'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-dev-runtime',
        'react/jsx-runtime',
        'fflate',
        'sql.js',
      ],
    },
    build: {
      reportCompressedSize: false,
      target: [...BUILD_SYNTAX_TARGETS],
      cssTarget: [...BUILD_CSS_TARGETS],
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                // The `.ics` engine: it reads task, breeding and show rows and emits a whole file,
                // and only the export actions call it. It keeps a chunk of its own in every build,
                // with its two text helpers, because left to the default chunking it landed in the
                // entry chunk whenever the screens that import it were hidden — that pushed `index`
                // over its ceiling in `verify:hidden-builds` (the all-content scenario) while the
                // shipped build stayed under it. A hidden build must not be the one that decides
                // where shared code lives, and textFormats rides along so the split costs no chunk.
                name: 'calendarExport',
                test: /[\\/]src[\\/]domain[\\/]calendarExport\.ts$|[\\/]src[\\/]engine[\\/]codecs[\\/]textFormats\.ts$/,
                includeDependenciesRecursively: false,
                priority: 28,
              },
              {
                // The diagnostics port: a module-level injectable that the error boundaries and the
                // async-error toast host call straight from the entry chunk. Left to the default
                // chunking it stays inside `index` while content screens are live, but the moment
                // every content module is hidden it splits into a chunk of its own — and the entry
                // still imports it, so that chunk joins the boot closure and
                // `verify:hidden-builds` (all-content) fails on a boot chunk nothing allowed. It
                // rides in `offThreadWorkerClient`, which it already imports for the support
                // bundle, so the split costs no chunk and boot gains nothing.
                name: 'offThreadWorkerClient',
                test: /[\\/]src[\\/]storage[\\/](offThreadWorkerClient|crashLogger|crashLogStore|backgroundFreezeCoordinator)\.ts$|[\\/]src[\\/]app[\\/]ports[\\/]diagnostics\.ts$|[\\/]src[\\/]engine[\\/]primitives[\\/]canvasAreaClamp\.ts$/,
                includeDependenciesRecursively: true,
                priority: 26,
              },
              {
                name: 'vendor-icons',
                test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-sql',
                test: /[\\/]node_modules[\\/]sql\.js[\\/]/,
                priority: 20,
              },
              {
                // S5: the OPFS SAH-pool driver and its @sqlite.org/sqlite-wasm payload get a named
                // chunk of their own. It is reached only by `await import()` inside the feature probe
                // and is ignored by the precache glob below, so a browser below the floor never
                // fetches it. `scripts/verify-syntax-floor.ts` excludes this chunk name from es-check.
                name: 'sqliteOpfsVfsAdapter',
                test: /[\\/]src[\\/]engine[\\/]storage[\\/]sqliteOpfsVfsAdapter\.ts$|[\\/]node_modules[\\/]@sqlite\.org[\\/]sqlite-wasm[\\/]/,
                includeDependenciesRecursively: false,
                priority: 22,
              },
              {
                name: 'vendor-zip',
                test: /[\\/]node_modules[\\/]fflate[\\/]/,
                priority: 15,
              },
              {
                // The cold-store migrator runs once at startup, before the adapter reads the cold
                // store, so its door is an `await import()` and boot pays nothing for it. Left to
                // the default chunker it became a chunk of its own: +1 chunk, +1 precache entry and
                // one new static edge (to the chunk that holds the engine OPFS helpers) for ~1.6 KiB
                // of one-time code. It rides with `speciesMigration` instead: the other one-time data
                // migration, already a lazy chunk the entry reaches by dynamic import, and one whose
                // static imports already include both the OPFS helpers and the bundle runtime. Same
                // bytes, no chunk, no edge, no precache entry. The migrator returns without touching
                // a file unless an older build left bundles behind. The half-write notice core rides
                // here too, so the notice adds no chunk, precache entry or edge. The three sentences
                // live in `domain-foundations` because the shell's Dismiss-only guard checks them.
                name: 'speciesMigration',
                test: /[\\/]src[\\/]domain[\\/]speciesMigration\.ts$|[\\/]src[\\/]storage[\\/]coldStoreMigration\.ts$|[\\/]src[\\/]hooks[\\/]workspaceStore[\\/]pendingKeeperAction\.ts$/,
                includeDependenciesRecursively: false,
                priority: 14,
              },
              {
                // The `sqlite*` helper modules live in the chunk of the adapter that calls them.
                // Left on their own they landed in `pedigreeAppWiring`, while `webSqliteAdapter`
                // (grouped here) imported six of them and `opfsStorage` imported
                // `sqliteIdbPersistence` — a `storage-sqlite -> pedigreeAppWiring` edge whose return
                // leg is `pedigreeAppWiring -> webSqliteAdapter`, i.e. a two-chunk cycle nothing in
                // the modules justifies. Same bytes, one chunk, no behaviour change: the IMP-274
                // `htmlDocument` precedent (structural-debt handoff, sqlite grouping row).
                name: 'storage-sqlite',
                // `writeAccounting` joins for the same reason: `webSqliteAdapter` (grouped here) feeds
                // its counter on every persist, and on its own the module landed in
                // `pedigreeAppWiring`, rebuilding the `pedigreeAppWiring <-> storage-sqlite` cycle.
                //
                // `databaseStore` joins for the same reason twice over: the adapter (grouped here)
                // imports it, and it imports `sqliteIdbPersistence` (grouped here), so left alone it
                // built a `databaseStore <-> storage-sqlite` cycle and one more chunk. `databaseChange`
                // is its one-event half; grouping both keeps the event in the chunk the store already
                // lives in and keeps the boot chunk count unchanged.
                // The engine part matches both its physical path and `@engine/*` outside `src/engine/`,
                // so an extracted framework package stays in this chunk (V4 B7).
                test: /[\\/]src[\\/]storage[\\/](databaseStore|databaseChange|writeAccounting|webSqliteAdapter|webSqliteEntityWrites|webSqlitePhotoReads|webSqliteRuntime|webSqliteSchema|opfsStorage|opfsNamespaceAndCanary|opfsTempStream|sqliteIdbPersistence|sqliteMutationHelpers|sqliteRowMappers|sqliteRowWriters|sqliteSchema|sqliteSnapshotReaders)\.ts$|(?:^|[\\/])@?engine[\\/]storage[\\/]storageAdapter\.interface\.ts$/,
                includeDependenciesRecursively: false,
                priority: 14,
              },
              {
                // The engine cross-tab lock belongs with the sync channels: removing the IndexedDB
                // migration hop (IMP-257) left `@engine/storage/crossTabSync` in its own chunk and
                // rebuilt a crossTabSync <-> offThreadWorkerClient <-> storage-sqlite <-> storage-sync
                // cycle that the frozen ratchet refuses as new.
                name: 'storage-sync',
                // The engine cross-tab lock matches its physical path and `@engine/*` outside `src/engine/`
                // (V4 B7), so extraction cannot rebuild the storage chunk cycle.
                test: /[\\/]src[\\/]storage[\\/](?:localSyncChannels|localSyncFolderHandles|cloudAppFolderSync|passphraseCrypto)\.ts$|(?:^|[\\/])@?engine[\\/]storage[\\/]crossTabSync\.ts$/,
                includeDependenciesRecursively: false,
                priority: 13,
              },
              {
                name: 'domain-backups',
                test: /[\\/]src[\\/]domain[\\/](syncAndExports|syncExportBuilders|backupVault|backupVaultMerge)\.ts$/,
                includeDependenciesRecursively: false,
                priority: 12,
              },
              {
                // The shared typeable pickers, their placement helper and the species breed table
                // the Breed picker offers: one module graph shared by the herd animal editor, Bench
                // Quick Add and the parent picker. Left alone rolldown made each new shared module
                // its own chunk (`BreedPicker` and `arbaBreeds`), pushing the audit build two chunks
                // over its ceiling; grouping them with the combobox utility chunk the picker
                // already imports keeps one lazy chunk for the combobox behaviour, with no boot
                // chunk added and no new static edge for BenchScreen.
                // `domain/models/weightInput` rides here too (WEIGHT-UNITS-ENTRY-1): all four
                // screens that import it (AnimalEditor, Bench, Herd, Breeding) already import this
                // chunk, so it adds no chunk and no new importer edge. It stays out of boot-loaded
                // `helpers.ts`, so the boot ceiling is unchanged. Its one new edge to
                // `offThreadWorkerClient` is paid back by `utils/useVirtualWindow.ts` riding here:
                // Herd and Breeding already import this chunk, and Reports swaps its one edge to
                // this chunk, so the dev preview stays under its unchanged static-edge ceiling.
                // `components/WeightUnitSelect.tsx` rides here too: Bench, Quick Add, Care Journal
                // and AnimalEditor already load this chunk through `weightInput`, so the shared
                // unit drop-down adds no chunk, no precache entry and no new static edge.
                name: 'comboboxNav',
                test: /[\\/]src[\\/](?:utils[\\/](?:comboboxNav|comboboxListPlacement|useVirtualWindow)\.ts|components[\\/](?:BreedPicker|SearchableParentPicker|WeightUnitSelect)\.tsx|domain[\\/]arbaBreeds\.ts|domain[\\/]models[\\/]weightInput\.ts)$/,
                includeDependenciesRecursively: false,
                priority: 13,
              },
              {
                // `BackControl` (NAV-UNIFY-1) is one shared control imported by eight keeper screens.
                // Left on its own rolldown made it its own chunk and added ten static edges (eight
                // importers plus the icon and React chunks), pushing the dev preview over its edge
                // ceiling once the tree also carries main's later work. It rides with the two shared
                // notice components instead: `ActionNotice` and `SaveFailureNotice` are both lazy
                // shared notices, their importers overlap almost completely (every `ActionNotice`
                // importer already loads `SaveFailureNotice`), and `SaveFailureNotice` already
                // imports the React vendor chunk. `saveFailureScope` has `SaveFailureNotice` as its
                // only importer and rides along so it does not split into a chunk of its own. The
                // arrow is inlined so no icon edge is added for `BackControl`. Net effect: one fewer
                // chunk and fewer static edges than the tree had before the back control, no boot
                // byte (all four modules are lazy).
                name: 'ActionNotice',
                test: /[\\/]src[\\/]components[\\/](?:ActionNotice|BackControl|SaveFailureNotice)\.tsx$|[\\/]src[\\/]components[\\/]saveFailureScope\.ts$|[\\/]src[\\/]utils[\\/]useActionNotice\.ts$/,                includeDependenciesRecursively: false,
                priority: 13,
              },
              {
                // Admin Quick Add's pack cache and the Storage Stress adapter port are imported by
                // two lazy chunks: AdminScreen (through AdminInstallerBuildsPage and StorageStressPage)
                // and AnimalEditorModal (through the mounted AdminQuickAddPanel). Left alone rolldown
                // makes a standalone `storageStress` chunk (+1 chunk, +1 precache entry and net +3
                // static edges), which pushes the dev preview over its edge ceiling. Both chunks
                // already load `DialogShell`, so grouping these helpers into that existing lazy chunk
                // adds no chunk, no precache entry, no static edge from either importer and no boot
                // byte. A keeper build omits AdminScreen and stubs AdminQuickAddPanel to `() => null`,
                // so none of these modules are in its graph and its DialogShell chunk is unchanged.
                // `SampleParentWarning` rides here too: five lazy creation doors import it, and left
                // alone it is its own chunk and precache entry for under a KiB of warning. Every
                // door already loads this chunk, so grouping adds no chunk, entry or boot byte.
                // `settings-sync/settingsClasses.ts` is imported by `SettingsRouteView`,
                // `HealthReferencePanel` and the entry chunk, so left alone rolldown makes a
                // standalone `settingsClasses` chunk (+1 audit chunk over the 138 ceiling). All
                // three importers already load `DialogShell`, so grouping it here adds no chunk,
                // no precache entry and no static edge.
                name: 'DialogShell',
                test: /[\\/]src[\\/]components[\\/](?:DialogShell|SampleParentWarning)\.tsx$|[\\/]src[\\/]components[\\/]settings-sync[\\/]settingsClasses\.ts$|[\\/]src[\\/]app[\\/]ports[\\/]storageStress\.ts$|[\\/]src[\\/]app[\\/]adminQuickAddPack\.ts$|[\\/]src[\\/]domain[\\/]storageStress\.ts$/,
                includeDependenciesRecursively: false,
                priority: 13,
              },
              {
                // The sample herd, its purge tool and the database health analyzer: lazy-only code.
                // Every door to them is an `await import()` (Getting Started, Reload Sample Data,
                // Diagnostics, the pre-restore inspector), so this chunk loads only when a keeper
                // opens one of those screens. Before this split the three modules rode in the booted
                // `domain-foundations` chunk, which left the boot ceiling with no room for new sample
                // content; after it boot pays nothing for them.
                name: 'sample-tools',
                test: /[\\/]src[\\/]domain[\\/](sampleData|sampleDataPurge|dataHealthCheck)\.ts$/,
                includeDependenciesRecursively: false,
                priority: 12,
              },
              {
                // `engine/render/htmlDocument` is the shared page shell for the 21 export builders.
                // It is grouped here on purpose: two boot-resident exporters import it, so a
                // standalone shared module would become a 32nd boot chunk (+1 KiB) for ~700 bytes
                // of string building. Grouping keeps boot at 31 chunks / 1,190 KiB.
                //
                // `app/ModuleHider` (and the `appConfig.interface` it re-exports) is here for the
                // same reason (IMP-285/IMP-286): the shell reads
                // `isAppRouteEnabled` and the lazy Admin chart reads `APP_MODULES` from it, so two
                // importers in different chunks made rolldown hoist the registry into its own chunk
                // and count it as a 32nd boot chunk for bytes boot already loads. Grouping puts the
                // registry in a chunk boot pays for anyway; hiding a module still costs nothing.
                name: 'domain-foundations',
                //
                // `sampleData`, `sampleDataPurge` and `dataHealthCheck` are deliberately NOT here.
                // They are the sample herd, the purge tool and the health analyzer: none of them is
                // needed to open the app, and every one of them is reached through an
                // `await import()` already. Grouping them into this boot chunk made a keeper who
                // never opens sample data or Developer pay for them, and the boot ceiling has no
                // room for new sample content. They build as their own `sample-tools` chunk below.
                //
                // `domain/animalConflicts` is here too (IMP-307): `dataHealthCheck` (in this group)
                // imports it and it imports `domain/models`, so leaving its placement to the
                // automatic chunker produced a `animalConflicts <-> domain-foundations` cycle the
                // ratchet rejected. Grouping the members is the fix the ratchet asks for.
                // `app/moduleHiderIds` joins the same group: the boot shell imports `ModuleHider`
                // and the lazy Admin chart imports `adminModuleReference`, which reads the leaf, so
                // left alone rolldown gave the leaf its own chunk — a 31st boot chunk (+2 KiB) for
                // ids boot already loads (IMP-320, build-time hidden omission).
                // `domain/taskMaster` is grouped here rather than left where the components use it:
                // `sampleData` (in this group) imports it for the seeded chores, so a standalone
                // chunk made `domain-foundations -> index` — 13 allowlisted cycles on one import,
                // with the return leg 26 imports into `models`. Same bytes, one chunk; the seeding
                // action stays where it is (structural-debt handoff, sampleData row).
                //
                // `journal`, `judgeNotebook` and `mileageTaxLog` join for the repair path: their
                // record normalizers are what `dataHealthCheck` (in this group) calls, so leaving
                // them out built `domain-foundations <-> judgeNotebook` and `<-> mileageTaxLog`.
                // All three are boot chunks already — the same bytes, three fewer chunk requests,
                // and no normalizer definition is split or duplicated.
                //
                // `domain/backupStatus` joins because `storage/opfsStorage` (storage-sqlite) imports
                // `hasNonTestingWorkspaceData`, and the module otherwise landed in
                // `pedigreeAppWiring` — one import that made the two chunks import each other.
                //
                // `domain/cloudAppFolderSync` is the pure half of the cloud-sync transport. It is a
                // domain module, so it belongs here rather than being moved up into `app/`; grouping
                // it stops `storage/cloudAppFolderSync` (storage-sync) reaching into the entry chunk.
                //
                //
                // `domain/geneticsEngine` is NOT in this list any more. It is a re-export facade over
                // `domain/genetics/`, whose only importer in the graph is a dynamic `import()` in
                // `hooks/workspaceStore/useAnimalsCrud.ts`, so grouping it here put a hidden
                // module's 27 KiB engine — the locus and allele tables — into boot. Out of the group
                // it lands in the chunk of the click that asks for it, and `npm run verify:hidden-boot`
                // keeps it there.
                // `domain/grandChampionLabel` joins the same group: leaving it to the automatic
                // chunker made it a standalone 278 B chunk imported by 17 chunks, adding 12 static
                // edges and one boot chunk after SEAM-11-2 routed every GC display through it.
                // The engine modules match both their physical path and `@engine/*` outside `src/engine/`
                // (V4 B7), so extraction cannot hoist extra boot chunks.
                // `domain/routePaths` joins its dependency `domain/deepLinkRoutes` here: adding
                // `staticFileHrefFor` to the footer and `DeveloperRescueLink` made rolldown hoist
                // the 812 B helper into its own boot chunk (`routePaths`), even though boot already
                // loads `deepLinkRoutes` in this chunk. Grouping adds zero bytes and removes 1 chunk.
                // `domain/interruptedActionNotice` joins because the shell's Dismiss-only guard
                // checks the notice sentences; grouping here keeps the exact check chunk-free.
                test: /(?:^|[\\/])src[\\/]domain[\\/](models|pedigreeCalculator|animalConflicts|taskMaster|journal|judgeNotebook|mileageTaxLog|backupStatus|interruptedActionNotice|cloudAppFolderSync|grandChampionLabel|deepLinkRoutes|routePaths)\.ts$|(?:^|[\\/])src[\\/]utils[\\/]loopbackOAuthRedirect\.ts$|(?:^|[\\/])@?engine[\\/]render[\\/]htmlDocument\.ts$|(?:^|[\\/])@?engine[\\/]primitives[\\/](?:appConfig|genericSync)\.ts$|(?:^|[\\/])@?engine[\\/]binaryEncoding\.ts$|(?:^|[\\/])src[\\/]app[\\/](?:ModuleHider|moduleHiderIds|contentPluginManifest|appConfig\.interface)\.ts$/, 
                includeDependenciesRecursively: false,
                priority: 11,
              },
              {
                // The prompt corpus is prose data, not code: `PromptsDirectoryScreen` reads one
                // gzipped payload from `scripts/vite-plugin-prompts-prose.ts` (build-time gzip of
                // every `/prompts/**/*.md`, inflated in the screen). Left in that screen's chunk it
                // counted as code, so each preflight prompt addition pushed the largest-chunk budget
                // up (586 KiB after the 2026-12-02 preflight additions).
                // Named `prompts-prose` so the `dataChunks` prefix match in
                // `scripts/verify-chunk-graph.ts` takes it out of `largestChunkKiB` and `precacheKiB`
                // and caps it by a ceiling derived from the markdown source it renders.
                name: 'prompts-prose',
                test: /(?:^|[\\/])prompts[\\/].*\.md(?:\?|$)|virtual:prompts-prose$/,
                includeDependenciesRecursively: false,
                priority: 14,
              },
            ],
          },
        },
      },
    },
    worker: {
      format: 'es' as const,
      // The archive/import worker is a second build, and rolldown keeps legal and JSDoc comments in
      // its output by default (`comments` is `true`), where the app bundle strips them. That left
      // 47 KiB of `@license` / PART 1 + PART 2 headers inside every emitted worker — comments in a
      // file nobody reads, counted by `verify:audit-budget` and by the precache budget. The shipped
      // bytes are smaller; the readable source keeps every header for the next person to edit.
      rolldownOptions: {
        output: { comments: false },
      },
      // Vite gives a worker build only the plugins declared here, never the app's own list, so the
      // hidden-module redirects need a second instance: without it the archive/import worker keeps
      // a hidden format reader (HerdBoss) that the app bundle has already stubbed away.
      plugins: () => [omitHiddenScreensPlugin({ devPreview })],
    },
    server: {
      host: '0.0.0.0',
      // Configurable so the same checkout can run beside another dev server (or in a sandbox that
      // already holds 3000) without any code change: `PORT=4321 npm run dev`.
      port: Number.parseInt(process.env.PORT ?? '', 10) || 3000,
      // No blanket host allow: localhost is permitted by default and extra preview hosts are
      // admitted per process through `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS`, which Vite only
      // appends to an existing array — so the array must be here even when no host is listed yet.
      allowedHosts: previewAllowedHosts(),
      fs: {
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', 'import', 'import/**', 'old', 'old/**'],
      },
      // `hmr: false` and `ws: false` are what stop preview flickering, mobile iframe reload loops
      // and AI Studio env-var prompts: with no live channel there is nothing to push at the page,
      // so it only changes when it is reloaded (production/Pages builds are unaffected).
      // `watch` MUST stay enabled: watching is how Vite invalidates its in-memory transform cache
      // when a file changes on disk. Do NOT set it to `null` — the dev server then keeps serving
      // the code it transformed first, and edits only appear after a restart.
      hmr: false,
      ws: false as const,
      watch: { ignored: ['**/node_modules/**', '**/.git/**', '**/dist/**'] },
    },
    preview: {
      // The built-app preview serves `dist/` exactly as it ships, and it is reached from another
      // host than localhost in a sandbox or on a phone. It answered 403 for those hosts because it
      // had no allowlist and no wildcard bind, so it gets the same treatment as the dev server.
      host: '0.0.0.0',
      port: Number.parseInt(process.env.PREVIEW_PORT ?? '', 10) || 4173,
      allowedHosts: previewAllowedHosts(),
    },
  };
});
