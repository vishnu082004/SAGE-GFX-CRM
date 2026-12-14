# UI design system inventory

The UI is code-defined in `frontend/src/styles/theme.css` and `frontend/src/styles/ui.css`, with component-level inline styles and chart options in `frontend/src/components/charts/chartTheme.js`. ThemeContext and ThemeToggle select theme variables; the design uses the SageGFX logo assets under `frontend/src/assets/brand/`.

## Extraction map

| Property | Source of truth |
|---|---|
| Light/dark colors, surfaces, text, borders, shadows | CSS custom properties in `styles/theme.css` |
| Buttons, fields, cards, table, modal, badges, layout utilities | `styles/ui.css` |
| Page grids, dashboards, feature layouts and breakpoints | feature sections in `styles/ui.css` |
| Chart colors/grid/tooltip defaults | `components/charts/chartTheme.js` |
| Theme switch behavior | `context/ThemeContext.jsx`, `components/ThemeToggle.jsx` |
| Sidebar/header dimensions and responsive navigation | `layouts/AppLayout.jsx` and corresponding layout CSS selectors |

## Extracted design values

Values below are defined in `styles/theme.css` (root and dark-theme blocks) and `styles/ui.css`:

| Token/property | Light/default | Dark |
|---|---|---|
| Brand blue / purple / black | `#3f7ed1` / `#c07df4` / `#0b0b0f` | same brand identity |
| Page background | `#f4f6fa` | `#0e0f13` |
| Surface / secondary / hover | `#ffffff` / `#f8f9fc` / `#f1f4fa` | `#15171d` / `#1a1d24` / `#1f232b` |
| Border / strong border | `#e2e6ee` / `#c9cfdb` | `#272b35` / `#3a3f4b` |
| Text / muted / subtle | `#0b0b0f` / `#5b6272` / `#687080` | `#eceef3` / `#a1a8b5` / `#838a98` |
| Sidebar background | `#0b0b0f` | `#08080b` |
| Radius small/default/medium/large | 6 / 8 / 12 / 16 px | same |
| Sans font | `'Inter Variable', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` | same |
| Type tokens | 12 / 13 / 14 / 16 px (`xs` through `lg`) | same |
| Sidebar width | 248 px | same |
| Page horizontal padding | 32 px; 24 px at max-width 1023; 16 px at max-width 480 | same |

The theme also defines gradient `linear-gradient(135deg, #3f7ed1 0%, #c07df4 100%)`, shadows, focus rings, status colors, sidebar active/hover colors and dark-theme variants. `ui.css` uses shared classes for the app shell, cards, controls, tables, dialogs and responsive layouts. The desktop sidebar becomes a menu/drawer on smaller screens (`AppLayout.jsx` documents the ≥1024px behavior); UI CSS has further breakpoints, including 1023px and 560px. Feature-specific styles include the spreadsheet-like content grid. Exact modal sizing and page-specific grids are in the corresponding selectors rather than one global token.
