# Update All Downloads

A [Millennium](https://steambrew.app/) plugin that adds an **Update All** button to Steam's Downloads page, so you can start every pending update with one click instead of one game at a time.

![The Update All button next to the Up Next heading, showing 5 waiting updates](docs/update-all-button.png)

## What it does

- Shows the button next to the **Up Next** heading, with a count of waiting updates.
- Starts everything that is queued, scheduled or paused. Games already in **Up Next** go first, then **Scheduled** (soonest first), then anything else.
- Turns downloads back on if they are paused.
- Follows the PC picked in **Managing downloads for**.

## Install

You need Steam with [Millennium](https://steambrew.app/) installed.

1. On this page, choose **Code > Download ZIP** and extract it.
2. Move the extracted folder, the one that holds `plugin.json`, into Millennium's plugins folder. On Windows that is usually `C:\Program Files (x86)\Steam\millennium\plugins`.
3. Restart Steam, then turn on **Update All Downloads** in Millennium's plugin settings.

## Good to know

- The button finds its place by looking for English headings. In other languages it may float at the top right of the Downloads page, or not appear.
- It relies on Steam's internal download functions, so a Steam update could break it.
- If something goes wrong, look in Steam's developer console for lines starting with `[UpdateAll]`.

## Code

There is no build step. The plugin is `.millennium/Dist/index.js`, which is readable source. `webkit.js` is intentionally empty of features.

Most of this plugin's code was written with generative AI (Claude).

## License

[MIT](LICENSE). Not affiliated with Valve or Steam.
