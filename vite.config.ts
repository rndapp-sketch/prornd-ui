import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react'
import proxyOptions, { previewProxyOptions } from './proxyOptions';
import { decodeCredit } from './src/lib/credit';
import { getLeaderboard } from './scripts/git-leaderboard';

// Computed once per `vite`/`vite build`/`vite preview` invocation (this file
// is re-evaluated fresh each time), so the leaderboard is current on every
// run without needing a separate build step. See scripts/git-leaderboard.cjs
// for the "keep the previous record on error" fallback behavior.
const GIT_LEADERBOARD = getLeaderboard();

// rollupOptions.output.banner is silently dropped by Vite's build pipeline
// (confirmed: a bare Rollup build honors it, but going through `vite build`
// does not), so inject the credit banner directly into the final bundle
// instead, via generateBundle — the last hook before files are written.
function creditBannerPlugin(): Plugin {
    return {
        name: 'credit-banner',
        generateBundle(_options, bundle) {
            const banner = `/*! Developed by ${decodeCredit()} */\n`;
            for (const file of Object.values(bundle)) {
                if (file.type === 'chunk') {
                    file.code = banner + file.code;
                }
            }
        },
    };
}

// Vite puts the app's stylesheet in <head>, where it would hold back the first paint. Moved to the end
// of <body>, the loading screen draws immediately; the module script still waits for the stylesheet,
// so the app itself never renders unstyled.
function loaderFirstPlugin(): Plugin {
    let loaderStyle = '';
    return {
        name: 'pragati-loader-first',
        enforce: 'post',
        configResolved(config) {
            loaderStyle = String(config.env.VITE_LOADER_STYLE ?? '');
        },
        transformIndexHtml: {
            order: 'post',
            handler(html) {
                const links: string[] = [];
                const rest = html.replace('__PRAGATI_LOADER_STYLE__', loaderStyle).replace(/[ \t]*<link rel="stylesheet" crossorigin[^>]*>\n?/g, (link) => {
                    links.push(link.trim());
                    return '';
                });
                return rest.replace('</body>', `${links.map((l) => `  ${l}\n`).join('')}  </body>`);
            },
        },
        // `vite preview` (production, see deploy-prod.sh) answers every file with "no-cache". The bundle
        // has a hash in its name and the loader scenes rarely change, so let browsers keep them.
        // If you edit a scene, rename the pragati-loader-2 folder.
        configurePreviewServer(server) {
            server.middlewares.use((req, res, next) => {
                if (/^\/(assets|pragati-loader-2)\//.test(req.url ?? '')) {
                    const writeHead = res.writeHead;
                    res.writeHead = function (this: typeof res, ...args: unknown[]) {
                        const headers = args[args.length - 1];
                        const type = String((headers as Record<string, string>)?.['Content-Type'] ?? res.getHeader('Content-Type') ?? '');
                        // a missing file falls back to index.html: never let that be cached
                        if ((args[0] === 200 || args[0] === 304) && !type.includes('text/html')) {
                            const value = 'public, max-age=31536000, immutable';
                            if (headers && typeof headers === 'object') (headers as Record<string, string>)['Cache-Control'] = value;
                            else res.setHeader('Cache-Control', value);
                        }
                        return (writeHead as (...a: unknown[]) => typeof res).apply(this, args);
                    } as typeof res.writeHead;
                }
                next();
            });
        },
    };
}

// https://vitejs.dev/config/
export default defineConfig(() => ({
    // Root base for both dev and prod — no /dev/ nginx-prefix special-casing.
    base: '/',
    define: {
        // `define` substitutes this identifier with raw source code, not an
        // auto-quoted value — so the object must be JSON.stringify'd twice:
        // once to serialize it, once more to produce a valid quoted JS string
        // literal (what src/lib/leaderboard.ts's JSON.parse expects).
        __GIT_LEADERBOARD__: JSON.stringify(JSON.stringify(GIT_LEADERBOARD)),
    },
    plugins: [react(), creditBannerPlugin(), loaderFirstPlugin()],
    server: {
        port: 8081,
        host: '0.0.0.0',
        // Nginx fronts this dev server as http://pragati.iitg.ac.in ->
        // http://172.16.135.118:8081. Vite rejects requests whose Host header
        // isn't recognized, so the proxied domain must be explicitly allowed.
        allowedHosts: ['pragati.iitg.ac.in'],
        hmr: {
            // No clientPort override: let the HMR client infer the port from
            // window.location, so it connects back through Nginx on whatever
            // port the page was loaded on (80 for http://pragati.iitg.ac.in)
            // instead of trying to dial 8081 directly. Nginx must forward the
            // Upgrade/Connection headers for this /?token= websocket to reach
            // the dev server, e.g.:
            //   location / {
            //       proxy_pass http://172.16.135.118:8081;
            //       proxy_http_version 1.1;
            //       proxy_set_header Upgrade $http_upgrade;
            //       proxy_set_header Connection "upgrade";
            //       proxy_set_header Host $host;
            //   }
        },
        proxy: proxyOptions
    },
    preview: {
        // vite preview (used by deploy-prod.sh under PM2) listens on the same
        // port 8081 and enforces the same Host allow-list.
        allowedHosts: ['pragati.iitg.ac.in'],
        proxy: previewProxyOptions
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, 'src')
        }
    },
    build: {
        target: 'es2015',
    },
}));

