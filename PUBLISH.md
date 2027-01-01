# Putting A5 online with GitHub Pages (free)

This works the same way as Rae's app: you upload the files on the GitHub website, and GitHub hosts them for free. You don't need the terminal.

## 1. Make the repository (the project's home on GitHub)

1. Go to **github.com** and sign in.
2. Click the **+** at the top right, then **New repository**.
3. **Repository name:** `a5`
4. Choose **Public**. Free GitHub Pages needs a public repository. Nobody will find it unless they have the link, and Bobby's workouts are never uploaded. They stay on his phone.
5. Leave everything else as it is and click **Create repository**.

## 2. Upload the files

1. On the new repository's page, click **uploading an existing file**.
2. In Finder, open **Home › Claude › a5**.
3. Select these and drag them onto the GitHub page:
   - `index.html`
   - `styles.css`
   - `sw.js`
   - `manifest.webmanifest`
   - the **`js`** folder
   - the **`icons`** folder

   Dragging a folder uploads everything inside it. You can leave out the `.md` files and `tests.html`, which are notes and checks for us, not part of the app. Leave out anything starting with a dot.
4. At the bottom, click **Commit changes**. "Commit" just means save.

## 3. Turn on GitHub Pages

1. In the repository, click **Settings** (top row, far right).
2. In the left sidebar, click **Pages**.
3. Under **Branch**, pick **main** and **/ (root)**, then click **Save**.
4. Wait a minute or two and refresh. A box appears at the top saying **Your site is live at** `https://YOUR-GITHUB-NAME.github.io/a5/`. That's Bobby's link.

## 4. Check it on a phone

Open the link in Safari on an iPhone, add it to the home screen, open it from the icon and do a test workout. To test offline, open A5 once, turn on Airplane Mode, then close and reopen it from the icon. It should still open.

Then delete that test workout (History › the lift › the workout › Delete this whole workout), or just leave it.

## Updating A5 later

If a file changes:
1. In the repository, click **Add file › Upload files** and drag in the changed file. It replaces the old one.
2. Also open `sw.js` and raise the version by one (`a5-v3` becomes `a5-v4`, and so on), and upload that file too. This tells phones to fetch the new version.
3. Bobby may need to close and reopen A5 once or twice before the update shows up.
