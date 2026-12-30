---
'myst-cli': patch
---

Leave empty values (`description`, `date`, `thumbnail`, `banner`, `tags`...) out of the page entries of the site manifest. Every page of a site carries the list of all its pages, so these empty keys were repeated once per page on every page.
