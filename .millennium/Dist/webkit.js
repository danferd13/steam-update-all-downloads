// Update All Downloads has nothing to do inside store/community web pages.
// This file is intentionally a no-op so the plugin adds no work to those pages.
const MILLENNIUM_IS_CLIENT_MODULE = false, pluginName = "update-all-downloads";
(window.PLUGIN_LIST ||= {})[pluginName] ||= {};
window.PLUGIN_LIST[pluginName].default = async function () {};
