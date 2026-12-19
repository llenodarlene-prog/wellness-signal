# Wellness Signal Repository Rules

- Work on a feature branch.
- Never push directly to `staging` or `main`.
- Run `npm run verify` before opening a pull request.
- Run `npm run release:check` before production.
- Staging must remain noindex.
- Production builds must never deploy into the staging document root.
- Do not commit credentials, SSH keys, tokens, or private source exports.
- Do not mark `launch_status` ready until the site, content, legal pages, and production configuration have been reviewed.

## Final QA and Fact-Check for Incoming Drafts (see docs/SEO-AEO-GEO-SOP.md, Step 3)

The editor researches and fact-checks every draft before sending it. The agent
still runs one final QA layer on every draft before it is scheduled; nothing is
scheduled until this pass is complete and reported.

1. **Fact-check:** check every specific claim (prices, figures, percentages,
   dates, study sizes, named features and limits) against the cited source.
   Use the publisher's own page or the PubMed/NCBI record. Record each as
   confirmed, contradicted, or unverifiable (page blocked or changed).
2. **Arithmetic:** recalculate every total, percentage and worked example.
3. **Links:** every external link resolves; internal links point to live or
   scheduled posts only (no references to articles that do not exist).
4. **Claims language:** no health promises, no claims beyond what the source
   says, product status (approved, compounded, experimental) stated exactly.
5. **Draft leftovers:** remove internal notes (CMS, "suggested internal
   links", affiliate placement, "verify before publishing") and replace them
   with reader-facing disclosures where needed.
6. **Product screenshots:** listicles, roundups and comparisons of tools or apps include a real, credited
   screenshot of each product (see `docs/EDITORIAL-QA-SOP.md`, section 12). Missing screenshots are
   flagged to the editor, never replaced with mockups or AI images.
7. **SEO checks:** `npm run verify` for every publish date in the batch.
8. **Report:** tell the editor what was confirmed, what was fixed, and what
   could not be verified, before asking them to merge. Contradicted claims are
   fixed or removed; unverifiable claims are flagged for the editor to decide.

## Editorial QA SOP

Every draft is also reviewed against `docs/EDITORIAL-QA-SOP.md` (direct
answers, title promise, verified evidence, added value, no invented
information, natural internal links without wrappers such as "our guide
explains", keyword counts, US English). Fix failures before scheduling. The
editor does not need the QA summary unless something is HOLD or unverifiable.

## Search and sponsorship review for 2027 and beyond

Use this checklist for new pages, refreshes and template changes. Keep existing tracker, brand, evidence, link, testing and release requirements in force. Apply relevant checks to the changed material. Record unresolved conflicts for the owner.

### Site-specific review

Separate subscription trials from free tiers and limited offers from standard pricing. Verify country, app store, device and release status. Document whether media came from a vendor or a staff test. Check sponsorship visibility in watch and device shortlists as well as tables. For health claims, check clinical evidence and route sensitive claims to qualified review. A product demo cannot establish a health outcome.

### Editorial and search checks

1. Identify the reader's decision, market, intended URL and next action. Check existing coverage before adding a URL. Answer the main question early, include the decisive conditions, and address genuine follow-ups in context. Reserve separate guides for distinct tasks.
2. Use Search Console when available. Filter Search results by question phrases, select a query and inspect Pages. Include fragments and local variants. Search queries do not reveal exact AI prompts. Use positions 11–20 as a research shortlist only. Add descriptive links from relevant pages within existing site rules.
3. Provide an original example, reproducible calculation, documented observation or attributed expert explanation. Keep key evidence readable outside images. Record sources, limitations and verification dates. Avoid generic city substitutions, repetitive location blocks and scaled pages with no added value.
4. Check volatile facts before release. Review pricing and promotions monthly, changing rules when announced, and evergreen examples quarterly as starting intervals. Preserve publication dates. Change visible revision dates, dateModified and sitemap lastmod only for meaningful changes. Date individual additions separately when the rest was not rechecked.
5. Keep useful FAQs accessible. Google retired FAQ rich results. Preserve required schema parity with visible text and existing tests. Avoid unnecessary markup or promises of search features or AI citations.

### Paid placement checks

- Confirm scope, position, term, destination and media against authorized records. Keep contracts, fees, private correspondence and renewal reminders outside source control.
- Disclose payment clearly before the first paid recommendation. Mark paid entries in the comparison table, shortlists and individual listing. A media caption alone is insufficient under this editorial standard. Explain when payment determined position. Remove conflicting independence claims and keep editorial assessments evidence-based.
- Set `rel="sponsored"` on compensated links, including paid images and buttons. Preserve other appropriate tokens. Google also accepts `nofollow` for paid links. Assess independently selected references separately. Decline paid ranking-credit promises, unrelated third-party pages designed to exploit site reputation, and hidden placements.
- Inspect rendered links and destinations. Reconcile order and counts in titles, metadata, navigation, diagrams, comparison rows, headings and structured data. Test anchors, media, disclosure visibility and next actions on desktop and mobile. Verify again after authorized deployment. Record actual go-live and agreed review or expiry dates privately.

### Technical review and measurement

- Check response status, rendered text, canonical, robots directives and headers, preview controls, internal links and sitemap eligibility by environment. Preserve staging exclusions. Distinguish search access, AI answer use and model training. Check Google Search controls, Google-Extended, OAI-SearchBot and GPTBot separately. For legacy Microsoft noarchive or nocache preferences, check the February–March 2027 transition guidance. Obtain owner approval before changing access.
- Verify announcements and actual rollout dates. Correct urgent errors promptly. For core update analysis, wait at least a full week after completion and compare with a pre-rollout week. For edits, use matched 28-day periods excluding release day where data permits. Flag seasonality, concurrent releases and unavailable data.
- Track clicks, impressions, total clicks divided by total impressions and qualified actions. Google AI results overlap Web totals. Report them separately. Use Insights query groups where available. Distinguish AI mentions, linked citations, accurate support, referrals and conversions. Log sampled prompts and denominators.
- Report checks performed, evidence, unresolved issues and next review date. Never report untested behavior as verified.

References: [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies), [paid links](https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links), [core updates](https://developers.google.com/search/docs/ranking/core-updates), [AI search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [AI reporting](https://support.google.com/webmasters/answer/16984139), [Microsoft controls](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/), [OpenAI crawlers](https://developers.openai.com/api/docs/bots).

## Search publishing procedure

For content, template, sponsorship and search reviews, follow the [site-specific SEO, AEO and GEO procedure](docs/SEARCH-PUBLISHING-SOP.md). Keep existing site approvals and tests in force.
