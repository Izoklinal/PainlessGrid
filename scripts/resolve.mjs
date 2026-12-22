// Run TS tests directly from source on Node 24, retaining .js specifiers for bundlers.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
registerHooks({resolve(specifier, context, next) {
    if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL?.startsWith('file:')) {
        const url = new URL(specifier.slice(0, -3) + '.ts', context.parentURL);
        if (existsSync(url)) return next(url.href, context);
    }
    return next(specifier,context);
}});
