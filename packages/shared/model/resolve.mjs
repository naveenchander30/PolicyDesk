// The shared code leaves out ".ts" in its imports, as bundlers want it. Node needs it.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    const isBare = specifier.startsWith(".") && !/\.\w+$/.test(specifier);
    return next(isBare ? `${specifier}.ts` : specifier, context);
  }
});
