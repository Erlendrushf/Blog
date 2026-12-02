---
title: "Creating a portifolio on GitHub actions for private prjects"
description: "A look at the React and Vite project catalog, its JSON content model, and how it can be published on GitHub Pages without connecting private repositories."
date: "2026-12-02T08:30:37+01:00"
categories:
  - "Projects"
tags:
  - "React"
  - "GitHub Pages"
  - "Portfolio"
#menu: main # Optional, add page to a menu. Options: main, side, footer
draft: false
type: "blog"
# Theme-Defined params
thumbnail: "img/portfolio-project-board.png" # Thumbnail image
lead: "I wanted to share the story of my projects without publishing their source code. The portfolio keeps those project records separate and turns them into a browsable static site."
comments: false # Enable Disqus comments for specific page
authorbox: false # Enable authorbox for specific page
pager: false # Enable pager navigation (prev/next) for specific page
toc: false # Enable Table of Contents for specific page
mathjax: true # Enable MathJax for specific page
sidebar: "right" # Enable sidebar (on the right side) per page
widgets: # Enable sidebar widgets in given order per page
  - "recent"
  - "taglist"
  - "social"
---

Not every project I work on can be made public, but that does not mean I cannot talk about what I learned or built. I wanted a simple way to share approved project descriptions and previews without copying source code or connecting the portfolio to private repositories.

The result is a React site built with Vite. It is a static catalog: the browser gets the project records and any approved media included in the portfolio build. There is no backend that reaches into the repositories behind the projects.

## Projects are content, not components

Each project is a JSON file in `src/content/projects/`. A record holds the project title, summary, description, and service labels. Technologies, role, status, period, highlights, links, images, and video are optional. The site loads the records as data, so adding a project does not require writing a new React component.

Media, when appropriate, lives under `public/media/` and is referenced by the record. Images need meaningful alternative text; video can include captions and a transcript. Before adding anything, I need to review descriptions, metadata, links, screenshots, and recordings for information I am allowed to share.

## Browse the catalog, then open a project

The catalog can be filtered by service and searched by project title, summary, service, or technology. Selecting a project opens a detail page with its description and, when provided, an image gallery or video preview. A sidebar presents metadata such as role, status, period, technologies, highlights, and links.

Project links use a hash route, for example `#/projects/example-service`. That keeps navigation compatible with static hosting without requiring server-side rewrites. The trade-off is that search engines and social previews generally cannot treat each hash route as a separate page with its own metadata.

## Build and publish the site

Locally, I can validate the project records, run the tests, and build the static files with the npm scripts. A GitHub Actions workflow runs tests and builds changes; it uploads and deploys the site only for a default-branch push or a manual run targeting that branch. GitHub Pages must be configured to use Actions before the site can be published.

The key boundary is that the portfolio itself is public. Keeping a project's source repository private does not make its portfolio entry private: descriptions, metadata, media, Git history, and files under `public/` can all be exposed. The site does not connect to or fetch from those private repositories, so I can choose what to present—but I still need to review every item before committing it.
