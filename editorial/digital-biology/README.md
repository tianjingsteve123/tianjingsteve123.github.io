# Digital Biology Weekly

The workspace publishes one English issue per week. The source directory in `sources.json` lists three editorial websites and a selection of discovery channels for each beat. X, Google News and LinkedIn lead to stories. Cite the dated publication or primary record that supports each claim.

Each Monday-based issue in `issues/YYYY-MM-DD.json` has a `week` key and a monitoring interval from `coverage_from` to `through` (Shanghai time). Start on the previous cutoff date, check for late announcements and weekend news, and deduplicate across editions by event and source URL. It also has a one-sentence `dek`, and arrays of stories under `items.aidd`, `items.pipeline` and `items.investment`. Each story stores the publisher name and catalog source ID, gives its publication date, headline, short summary and labeled references. Put the lead story first. Identify company-reported or interim findings, and distinguish financing received from potential future payments. If no relevant item can be verified during the week, keep the beat empty.

Run `python3 tools/render_biology_weekly.py` from the repository root. It validates dates and references and builds the public homepage, dated editions and edition index. Keep past issue files. If a monitored publisher changes, preserve attribution for previously published stories. The independently maintained course is under `site/digital-biology/course/`.

After updating the feature screenshots on the personal homepage, regenerate their AVIF companions, refresh the four homepage image fingerprints, and run the renderer again to refresh the sharing image URL. Verify the normal public URLs after Pages deploys.
