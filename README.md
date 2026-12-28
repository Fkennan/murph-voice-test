# Day Planner

The screens of a personal day planner. They hold no personal data and no keys. The page stays empty until its owner opens a private link on their own phone; that link is kept only in that phone's browser.

- `index.html`: every screen, and Murph, the assistant
- `link.js`: the private connection to the owner's own planner
- `sw.js`: keeps a copy of these files on the phone, so the app opens with no internet, and shows its alerts
- `manifest.json`: the name and icon of the home screen app, and of its alerts
- `live.js`: talking to Murph out loud
