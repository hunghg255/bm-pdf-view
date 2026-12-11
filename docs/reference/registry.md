# Registry items

The React UI is a [shadcn registry](https://ui.shadcn.com/docs/registry) hosted with these docs at `https://hunghg255.github.io/bm-pdf-view/r/`. Add any item with:

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/<item>.json
```

The CLI copies the files into `components/bm-pdf-view/`, `hooks/bm-pdf-view/` and `lib/bm-pdf-view/`, adds the registry dependencies, and installs the npm dependencies. Your app needs shadcn set up (`components.json`) and Tailwind CSS v4.

- **Blocks** — `pdf-viewer` (complete), `pdf-thumbnails-viewer`, `pdf-viewer-minimal`.
- **Styled components** — toolbars, zoom, page navigation, search bar, thumbnails, sidebar, outline, annotation toolbar, print, download, fullscreen.
- **Headless components** — the React layer over the kernel, one item per feature (`pdf-stage`, `pdf-render`, `pdf-search`, ...): plugins, page layers and hooks.
- **Hooks** — small hooks the styled components are built on.

This list is generated from the registry's `registry.json` when the site is built.

<RegistryTable />
