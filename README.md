# Snapbooth

A free photo booth that runs in your browser. Pick a strip layout and color, take 3 or 4 photos with a countdown, add an effect, decorate with stickers, and download the finished strip as a PNG.

- No accounts, no uploads, no tracking. Photos stay on the device.
- Works on phones and computers (Chrome, Edge, Firefox, Safari).
- Plain HTML, CSS and JavaScript. No build step.

## Run it on your computer

Camera access needs either `https://` or `localhost`, so double-clicking `index.html` may not ask for the camera in every browser. Use a tiny local server instead:

```bash
cd snapbooth
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Publish it on GitHub Pages (free)

1. Create a new repository on GitHub, for example `snapbooth`.
2. Upload these files to the root of the repository: `index.html`, `style.css`, `app.js` and `README.md`.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose the `main` branch and the `/ (root)` folder, then save.
5. Wait a minute. Your site appears at `https://YOUR-USERNAME.github.io/snapbooth/`.

GitHub Pages uses https, so the camera works there.

## Make it yours

- **Name and colors:** change the text in `index.html` and the color variables at the top of `style.css`.
- **Frame colors:** edit the `COLORS` list near the top of `app.js`.
- **Effects:** edit the `EFFECTS` list in `app.js`. Each effect is a CSS-style filter plus optional overlays (grain, vignette, light leak, sparkles).
- **Stickers:** edit the `STICKERS` list in `app.js`. Any emoji works.
- **Layouts:** edit `LAYOUTS` in `app.js` to change the number of photos or their size.

## Notes

- Effects are drawn on a canvas, so the live preview and the saved photo look the same.
- Safari versions without canvas filter support fall back to a built-in pixel filter, so effects still work there (the blur in Dreamy is skipped).
- If the camera is blocked, people can upload photos instead.
