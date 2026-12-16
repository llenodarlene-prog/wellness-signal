# Deployment

Wellness Signal uses the same protected branch and deployment model as the other portfolio sites.

## Branch flow

1. Work on `feature/*`.
2. Open a pull request into `staging`.
3. Repository checks must pass.
4. Staging builds are noindex and deployment is refused unless the configured document root ends in `/staging`.
5. Review staging.
6. Open a release pull request from `staging` into `main`.
7. Production requires `data/site.json` to have `"launch_status": "ready"`.
8. Production preserves the top-level `staging` directory and runs a live smoke test.
9. Configure the GitHub `production` environment with a required reviewer.

## Scheduled publishing

`.github/workflows/scheduled-publish.yml` is set to run hourly, but GitHub often runs it hours late. It deploys when a post's publish moment has passed and the post is not yet on the live site.

Post dates are in the site time zone, `timezone` in `data/site.json` (Asia/Manila). `published: YYYY-MM-DD` is the day the post is scheduled and `publish_time: "HH:MM"` is the time on that day in the same zone. The date printed on a post is the day it actually went live: usually the scheduled day, or the next day if GitHub's run slipped past midnight. Production builds check recent posts on the live site, so a post keeps the date readers first saw.

Calculator pages in `content/tools` can be scheduled the same way: add `published` and `publish_time` to the front matter. A tool without them is live as soon as it deploys. Until a scheduled tool goes live, links to it render as plain text and it stays out of the calculators index, sitemap and llms.txt. The scheduled publish job deploys tools when they come due, just like posts.

The scheduler does not bypass the production release gate or environment approval.

## Required environment secrets

- `DEPLOY_HOST`
- `DEPLOY_USER`
- `DEPLOY_ROOT`
- `DEPLOY_SSH_KEY`
- `SSH_KNOWN_HOSTS`

## Required environment variables

- `DEPLOY_PORT`
- `SITE_URL`
- `SITE_NAME`

## Rollback

Use **Actions → Roll back deployment** with an exact known-good 40-character commit SHA. The selected staging or production environment supplies its own protected secrets and variables.
