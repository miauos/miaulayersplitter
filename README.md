# Miau Layer Splitter website

The official page of Miau Layer Splitter, a Windows app that separates a character illustration into individual transparent PNG layers. Static HTML, CSS and JavaScript, no dependencies, made for GitHub Pages.

## Publish it

1. Push this folder to the `main` branch of the repository.
2. On GitHub open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. The **Deploy site** workflow builds and publishes on every push. You can also start it from the **Actions** tab.

## Configure it

Everything lives in [`site.config.json`](site.config.json):

| Key | Meaning |
| --- | --- |
| `owner` | GitHub user or organization |
| `repo` | Repository that holds the Releases |
| `siteUrl` | Address of the site. Empty means `https://<owner>.github.io/<repo>/`. Set it when you use your own domain |
| `releasesUrl` | Address of the releases page. Empty means the one of the repository |
| `requirements` | Disk space and model size shown in the requirements list, in GB |

Repository links, the download lookup, canonical address, social tags, sitemap and robots.txt are generated from it. The file ends up in public code: never put tokens or passwords in it. None are needed.

## Release a new version of the app

The download button asks the public GitHub API for the newest published release and shows its version, date and size. No page change is needed.

1. Build the installer in the app project: `node tools/build.mjs all`.
2. On GitHub open **Releases > Draft a new release** and create a tag such as `v1.0.0`.
3. Attach **every** file from `dist/installer`: the `.exe` and all `.bin` files. GitHub limits each file to 2 GB, so the installer is split. The names must stay as they are.
4. Publish it. Drafts and pre-releases are ignored.

Until a release with an `.exe` or `.msi` exists, the page says that the download is not available yet. When GitHub cannot be reached it links to the releases page. Answers are kept for 10 minutes per browser tab.

## Work on it

Needs Node.js 20 or newer.

```
node tools/serve.mjs    # preview at http://localhost:4173, reload to see changes
node tools/build.mjs    # write the finished site to dist/
```

The build stops when the page points to a file or section that does not exist.

```
site/               page, styles, scripts, font, pictures
  js/stage.js       draws the layers in 3D (WebGL 2)
  js/release.js     reads GitHub Releases
  js/main.js        navigation, sections and cards
  demo/             the real layers shown on the page
art/character.png   the illustration that was separated
tools/              build, preview and demo packer
```

## The demo character

The layers on the page are an unedited result of the app. To use another character, separate it, extract the exported ZIP and run (needs Python with Pillow and NumPy):

```
python tools/build_demo.py <extracted folder> <original image>
```

Counts and folder names on the page follow the new data. `site/demo/poster.webp` (shown before the 3D view starts), `site/img/social.jpg` and the app screenshots in `site/img` are pictures of that result and have to be replaced by hand.

## Credits

The character is original and was generated with Animagine XL 4.0. The font is [Host Grotesk](https://github.com/Element-Type/HostGrotesk), under the SIL Open Font License (`site/fonts/OFL.txt`).
