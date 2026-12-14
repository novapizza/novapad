/**
 * Plugin menu items in the renderer (menu bar and command palette). They arrive two ways: the
 * `plugin:menu-items` list fetched once the window is ready, which holds the items plugins added
 * during start-up loading (sent before the renderer listened), and the `plugin:add-menu-item`
 * push for plugins activated later. Kept free of React and window.api so it runs under vitest.
 */
export interface PluginMenuItem {
  pluginName: string
  label: string
}

const sameItem = (a: PluginMenuItem, b: PluginMenuItem): boolean =>
  a.pluginName === b.pluginName && a.label === b.label

/** `existing` followed by the items of `incoming` it does not hold yet, each listed once. */
export function mergeMenuItems(existing: PluginMenuItem[], incoming: PluginMenuItem[]): PluginMenuItem[] {
  const merged = [...existing]
  for (const item of incoming) {
    if (!merged.some((known) => sameItem(known, item))) merged.push(item)
  }
  return merged
}
