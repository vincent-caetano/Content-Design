# Content Design

A free Figma plugin that fills layers with realistic content: built-in names, emails, dates and prices, or your own data from CSV, JSON, TXT and image files. No account, no server, no build step.

## Install (2 minutes, Figma desktop app)

1. Download this repo (Code → Download ZIP) and unzip it.
2. In the Figma desktop app, open any design file.
3. Menu → Plugins → Development → Import plugin from manifest… and pick `manifest.json` from the folder.
4. Run it from Plugins → Development → Content Design.

Development plugins only run in the desktop app. To let people use it in the browser too, publish it to the Figma Community (free): Plugins → Development → Manage plugins in development → Publish.

## Use it

- **Fill text:** select text layers (or a frame with text in it) and click any row.
- **In order / Random:** in order goes down your list; random shuffles without repeats until the list runs out.
- **Your own data:** click Upload or drop a file on the plugin.
  - CSV or TSV with a header row: each column becomes a list.
  - JSON: a list of values, a list of objects, or an object of lists.
  - TXT: one value per line.
  - Images: select several at once. They fill the selected shapes, or the shapes inside a selected group.
  - Or click Paste list and paste values, one per line.
- **Fill rows:** for a CSV with several columns, name your text layers after the columns (`Name`, `Plan`, or `#Name`), select the cards (or the one frame that holds them), and click Fill rows. Each card gets one row.

## Where data is kept

- **For you only (default):** stored by Figma on your computer, available in every file. About 5 MB in total, so large photos are shrunk to 800 px.
- **Share with everyone in this file:** tick the box when saving. The list is stored inside the Figma file, so teammates who run the plugin in that file see it. Text only.
