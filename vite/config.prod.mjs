import playgamaBridge from '@playgama/bridge/vite';
import { defineConfig } from 'vite';

const phasermsg = () => {
    return {
        name: 'phasermsg',
        buildStart() {
            process.stdout.write(`Building for production...\n`);
        },
        buildEnd() {
            const line = "---------------------------------------------------------";
            const msg = `❤️❤️❤️ Tell us about your game! - games@phaser.io ❤️❤️❤️`;
            process.stdout.write(`${line}\n${msg}\n${line}\n`);
            process.stdout.write(`✨ Done ✨\n`);
        }
    }
}

/**
 * Keep the inline bridge init, rewrite the Vite module entry into a classic
 * <script src="./assets/..."> (no type=module / crossorigin).
 */
const classicScripts = () => {
    return {
        name: 'classic-scripts',
        enforce: 'post',
        transformIndexHtml: {
            order: 'post',
            handler(html) {
                html = html.replace(/<link\b[^>]*\brel=["']modulepreload["'][^>]*>\s*/gi, '');

                const externalSrcs = [];
                html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs) => {
                    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
                    if (!srcMatch) {
                        // Preserve inline scripts (bridge.initialize / game_ready).
                        return full;
                    }
                    externalSrcs.push(srcMatch[1]);
                    return '';
                });

                const unique = [...new Set(externalSrcs)];
                const bridge = unique.filter((src) => /playgama-bridge\.js/i.test(src));
                const game = unique.filter((src) => !/playgama-bridge\.js/i.test(src));

                const tag = (src) => `<script src="${src}"></script>`;
                const bridgeTags = bridge.map(tag).join('\n    ');
                const gameTags = game.map(tag).join('\n    ');

                if (bridgeTags) {
                    html = html.replace(/<head[^>]*>/i, (open) => `${open}\n    ${bridgeTags}`);
                }
                if (gameTags) {
                    html = html.replace(/<\/body>/i, `    ${gameTags}\n</body>`);
                }

                return html;
            },
        },
    };
};

export default defineConfig({
    base: './',
    logLevel: 'warning',
    build: {
        modulePreload: false,
        cssCodeSplit: false,
        assetsInlineLimit: 0,
        rollupOptions: {
            output: {
                format: 'iife',
                name: 'ArrowEscape',
                inlineDynamicImports: true,
                entryFileNames: 'assets/[name]-[hash].js',
                chunkFileNames: 'assets/[name]-[hash].js',
                assetFileNames: 'assets/[name]-[hash][extname]',
            }
        },
        minify: 'terser',
        terserOptions: {
            compress: {
                passes: 2
            },
            mangle: true,
            format: {
                comments: false
            }
        }
    },
    server: {
        port: 8080
    },
    plugins: [
        playgamaBridge({ mode: 'local' }),
        classicScripts(),
        phasermsg()
    ]
});
