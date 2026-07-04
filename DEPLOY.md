# How to publish this (one time, ~5 minutes)

This file is just for you — delete it before or after pushing if you like. It is not part of the project.

## 1. Put it on GitHub

Open a terminal in this folder and run:

    git init
    git add .
    git commit -m "VANTAGE — live markets"
    git branch -M main

Create an empty repo on github.com named **vantage** (no README, no .gitignore — this project already has them). Then connect and push:

    git remote add origin https://github.com/YOUR_USERNAME/vantage.git
    git push -u origin main

## 2. Deploy on Vercel

1. Go to vercel.com and sign in with GitHub.
2. Click **Add New → Project**.
3. Pick the **vantage** repo → **Import**.
4. Leave everything default (Vercel detects Vite automatically) → **Deploy**.
5. In under a minute you get a live URL like `vantage.vercel.app`.

No environment variables, no API keys, no settings to change.

## 3. Add the screenshot

1. Open your live Vercel URL. Wait a few seconds so the globe has streaks firing and the mood field is flowing.
2. Take a wide screenshot of the top of the page.
3. Save it into this project as `docs/screenshot.png`.
4. Push the change:

        git add docs/screenshot.png
        git commit -m "Add screenshot"
        git push

The image will appear at the top of the README automatically.

## First-open check

On the live site, glance at the top-right status. It should read **updating live**. If it says **reconnecting**, the page still runs (numbers keep moving) but a data source is being blocked — tell me and I'll adjust the source.
