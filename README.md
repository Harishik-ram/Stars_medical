# STARS Training Academy Website

A responsive, multi-page website for STARS Training Academy — hands-on emergency and life-saving skills training in Bengaluru.

## Pages

- `index.html` — Home (hero, impact stats, why STARS, programme preview, CTA)
- `about.html` — About the academy + "learn by doing"
- `programmes.html` — Full course catalogue (STARS Certified / AHA tabs)
- `team.html` — Founder + faculty
- `partners.html` — Partner institutions
- `blog.html` — Blog listing (posts rendered by Jekyll from `_posts/`)
- `faq.html` — Frequently asked questions
- `contact.html` — Enquiry form, contact details + Google map

## Shared files

- `styles.css` — full responsive design system (fonts, layout, components)
- `script.js` — mobile nav, programme tabs, scroll reveals, counters, contact email helper
- `assets/` — optimized images and logo

## Editing note (multi-page)

The header and footer are duplicated in each `.html` file (standard for a no-build static
site — keeps SEO and no-JS users working). If you change a nav link or footer detail,
update it in every page.

## Design

- Headings: **Fraunces** (loaded from Google Fonts); body/UI: **Inter**
- Brand palette: teal `#0b5366`, emergency red `#e52d38`, gold accent `#dba746`
- Each page has its own `<title>` + meta description for SEO; `LocalBusiness`,
  `EducationalOrganization` and `FAQPage` structured data are included (JSON-LD)

## How content works

Every page is a template. The words, photos and lists live in `_data/*.yml`
(one file per page, plus `site.yml` for phones, email, address, menu and footer).
GitHub Pages builds the site with Jekyll on every push to `main` (about a minute).

In headlines, words wrapped in `*stars*` are shown in red.

## Preview

Needs Jekyll 3.10 (the version GitHub Pages uses):

```bash
jekyll serve --host 127.0.0.1 --port 4000
```

Then open `http://127.0.0.1:4000`. The admin panel is at `/admin/`; on a local
address it offers "Work with Local Repository" so you can try the forms without logging in.

## Admin panel

The client edits the whole site at `<site-url>/admin/` (Sveltia CMS, forms defined in
`admin/config.yml`). Publishing commits straight to `main`, which triggers the rebuild.

- **Website Pages:** one form per page.
- **Site Settings:** contact details, menu, footer, social links.
- **Blog Posts:** markdown files in `_posts/`, shown at `/blog/<slug>/`.
- **Extra Pages:** new pages in `_custom_pages/`, shown at `/<slug>/`. Add them to the menu in Site Settings.
- Uploaded images go to `assets/uploads/`.

Login is email + password through a small Cloudflare Worker. Setup steps are in
`auth-worker/README.md`.

## Contact form

Backend-free. On submit it opens the visitor's email app with a pre-filled request to
the email address set in Site Settings. The floating WhatsApp button uses the WhatsApp
number from Site Settings.
