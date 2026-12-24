# Code City Roadmap

Next steps, in the order they should be built. Steps 1 and 2 change only the
look. Steps 3 to 7 need more GitHub data. Step 8 adds AI.

## 0. Groundwork: GitHub token

Every step below except 1 and 2 needs many more GitHub API calls. Without a
login, GitHub allows 60 requests per hour.

- Add an optional "GitHub token" field. A token (a personal access key from
  GitHub settings) raises the limit to 5,000 requests per hour.
- Keep the token only in the browser (localStorage). Never send it anywhere
  except api.github.com.
- Cache API answers by repo and commit, so reloading a repo costs nothing.

## 1. Streets between blocks

Today folders sit right next to each other with a small gap. Make the gaps
real streets.

- In `src/layout.js`, raise the gap between sibling folders (not files) to a
  street width, for example 2 units.
- Draw the street as a dark strip with a dashed center line, using one
  instanced mesh for the strips and one for the dashes.
- Streets are also the paths that the cars in step 6 drive on, so keep a list
  of street segments in the layout output.

## 2. Wider buildings

Towers are 1 unit wide, so tall files look like thin sticks.

- Raise the base footprint from 1 to about 1.6 units, and make width grow a
  little with file size (for example 1.4 to 2.4 units), so big files look
  heavy and not only tall.
- Height keeps the log scale. Check that the packer still has no overlaps
  (the overlap script from the first build can be reused as a test).

## 3. Glowing buildings for busy files

A "busy" file is one that changes often (many commits touch it).

- Data: page through `GET /repos/{owner}/{repo}/commits` for the last 90 days,
  then read the changed files of each commit. Count changes per path.
- This is the expensive step: one request per commit. Cap it (for example the
  last 300 commits) and show progress.
- Look: set the emissive color (light the material gives off by itself) per
  instance, stronger for busier files, and add a bloom pass (a glow effect
  around bright pixels) with `@react-three/postprocessing`.
- Add a toggle, because glow hides the file type colors.

**Done 2026-12-24.** Different from the plan above:

- It is off until asked for. Without a token one click reads at most 30
  commits, and "Read more" continues from there.
- Merges, bot commits and commits with over 300 files do not count, and
  lockfiles never glow.
- The bloom pass was already there, so only the tower shader changed. Quiet
  towers dim while the glow is on.
- For step 6: the saved history has no authors yet. Add them in
  `src/activity.js` and raise its `VERSION`.

## 4. Time travel slider

A slider under the city that moves through the repo's history.

- Data: pick about 30 commits spread evenly over the history. For each one,
  fetch its file tree (`/git/trees/{sha}?recursive=1`). That is one request
  per point on the slider.
- Hard part: the layout must not jump around between commits. Lay out the
  union of all paths once, then show, hide or resize towers per commit.
  New files grow up from the ground, deleted files sink.
- Show the commit date and message above the slider.

## 5. Open bugs as fires on roofs

- Data: `GET /repos/{owner}/{repo}/issues?labels=bug&state=open`. Find file
  paths named in each issue's title and body, and in linked pull requests.
- Put a small animated fire (particles or a flickering cone) on the roof of
  each file with an open bug. More bugs, bigger fire.
- Hovering the fire shows the issue titles, and clicking opens the issue.
- Limit: many bugs never name a file, so these will not show up. Say so in
  the legend.

## 6. Contributors as cars

- Data: reuse the commits from step 3. Each author becomes one car, in a
  color made from their username. Show their avatar on hover.
- Cars drive along the streets from step 1 to the folders of files they
  changed, in commit order. With the time slider from step 4, cars move with
  the selected date.
- Limit the number of cars (for example the top 20 contributors) so the
  scene stays fast.

## 7. Clean up the code first

Before steps 3 to 6, split `City.jsx` into layers (ground, streets, towers,
glow, fires, cars), each its own component reading from one shared data
store. Otherwise every feature will touch the same file.

## 8. AI tour guide

The user types a question like "where is the login code?" or "show me the
test setup". The guide answers in a short note and flies the camera to the
right file.

- Send the model the file list (paths and sizes, cut down for big repos),
  the README, and the question. Ask it to answer with a list of paths and one
  sentence about each. Use a tool call (structured output), so the app gets
  paths it can trust instead of free text.
- Check that each returned path exists in the tree before flying there.
- For better answers, let the model ask for the content of a few files
  before it answers.
- Camera: move position and target smoothly over about 1.5 seconds, then
  highlight the tower. A guided tour is a list of stops with Next and Back
  buttons.
- The model API key must not be in the browser. This needs a small server
  (a proxy that holds the key and forwards requests), so this is the first
  step that needs a backend.
- Cost: one question on a large repo can mean many input tokens (the units
  models charge by). Cache the file list and limit questions per visit.

## Open questions

- Should steps 3 to 6 work on private repos? That needs GitHub login (OAuth),
  not only a pasted token.
- Is the target audience people exploring new repos, or teams watching their
  own repo? Teams would want saved views and a daily refresh.
