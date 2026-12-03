// Deployment feature switches (plugin edition).
// The plugin serves this file with `window.__FW_CONFIG__ = {...}` prepended,
// generated from the deployment configuration (STILL_IN_BUSINESS_CONFIG or
// STILL_IN_BUSINESS_CONFIG_FILE). Without configuration everything stays on —
// the community default is the complete game.
(function () {
  'use strict';
  const cfg = window.__FW_CONFIG__ || {};
  const features = Array.isArray(cfg.disabledFeatures) ? cfg.disabledFeatures : [];
  const modules = Array.isArray(cfg.disabledModules) ? cfg.disabledModules : [];
  window.FW_FEATURES = {
    off: name => features.indexOf(name) !== -1,
    moduleOff: key => modules.indexOf(key) !== -1
  };
})();
