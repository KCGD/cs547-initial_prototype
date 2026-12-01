# Weekly Load Planner (Stevens Scheduling Guide)
Say goodbye to your time management worries!

A mobile-first planner for students with recurring club and fraternity
commitments. Enter exams and meetings once, tag each as fixed or can move,
see which weeks of the semester will be light, medium, or heavy, and decide
how to respond to last-minute requests with facts.

# Tasks the prototype can accomplish
1. **Get the semester into the planner and find the hardest week.**
   Add exams and recurring meetings, mark each as fixed or can move, review them in
   the commitments list, open the semester overview, and open the heaviest week to
   see why it is heavy (counts, tags, and a load-by-day chart).
2. **Lighten a heavy week.**
   From the heavy-week banner, open the week, review suggested moves, move, keep, or
   choose another week from a list that shows every week's load, apply the changes, see
   the overview update, and undo if needed. The rating can also be overruled.
3. **Decide whether to accept an unplanned extra meeting.**
   Enter a one-time meeting, check its impact (the week's load before and after and
   what is already in it), then add it anyway, move it to a lighter week, or don't add it.

See [CAPABILITIES.md](CAPABILITIES.md) for the full feature list.

# Assignment 7: heuristic evaluation and revision
- Filled report (slides): [docs/Assignment7_Heuristic_Evaluation.pptx](docs/Assignment7_Heuristic_Evaluation.pptx)
- Screen recording of the three tasks on the revised prototype: [docs/screen-recording.webm](docs/screen-recording.webm)
- Before and after screenshots: [docs/screenshots/](docs/screenshots/)

# Building & Running
## Dependencies / runtime
Have Node.js and NPM installed.
A guide is available [here](https://nodejs.org/en/download)

This project was build on Node.js `v26.13.1` and npm `v11.20.0`.
While it is reccomended to match this version exactly, any Node.js
more recent than or equal to `v22.xx.x` will suffice.

## Code
To get started clone the code from this repository.

```sh
git clone https://github.com/KCGD/cs547-initial_prototype.git
cd cs547-initial_prototype
git checkout assignment-7-heuristic-revision
```

After the code is cloned and you are in the project directory,
install the required packages with:
```sh
npm i
```

## Running the code
Once dependencies and packages are all present, you can
run the code via
```sh
npm run dev
```

And access the web-app via the link generated in your console.

Data is saved in the browser's localStorage. To start over, clear site data
for the page (or run `localStorage.clear()` in the console) and reload.

# Device Emulation
If accessing this webapp on the desktop, it is encouraged
to enable your web browser's mobile device emulation
by opening the developer tools (Ctrl+Shift+i) and clicking
the mobile phone icon in the top right (near the X).

While the UI does work on desktop, it is mainly designed for
mobile browsers (on wide screens the app is shown at phone width).

---

# Contribution
**Benicio Hernandez**: Heuristic evaluation (status feedback, undo and remove); recurring-occurrence logic and Undo support; earlier: app page transition implementation / database interaction / element management.

**Kevin Doshi**: Heuristic evaluation (navigation, visual design, wording); visual theme and form styling; earlier: styling / CSS, form design.

**Tanmay Pawar**: Heuristic evaluation (Back button, dates, impact preview); navigation fix and impact-preview flow; earlier: directed app flow / page transition.

**Kieran Corson**: Heuristic evaluation (week choice, daily view, help text, buttons); week picker and day-by-day chart; checked everybody's violations; earlier: designed UI components, general layout.

**Brayden Abo**: Heuristic evaluation (recurring meetings, rating balance, labels); tested the revised prototype on all three tasks, recorded the screen, wrote the README; earlier: testing / implementation feedback.
