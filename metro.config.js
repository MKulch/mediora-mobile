// MM-1 (Л3): Metro в режимі розробки проксіює /__mediora/api/* на дев Медіори
// (MEDIORA_DEV_URL, типово http://127.0.0.1:3000) — tools/dev/medioraProxy.js.
const { getDefaultConfig } = require('expo/metro-config');
const { createMedioraProxy, PREFIX } = require('./tools/dev/medioraProxy');

const config = getDefaultConfig(__dirname);

const previous = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const inner = previous ? previous(middleware, server) : middleware;
  const proxy = createMedioraProxy();
  return (req, res, next) => {
    if ((req.url || '').startsWith(PREFIX)) return proxy(req, res, next);
    return inner(req, res, next);
  };
};

module.exports = config;
