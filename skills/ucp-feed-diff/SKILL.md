---
name: ucp-feed-diff
description: Compare two complete Google Merchant Center CSV or TSV product exports locally for UCP checkout, cart transfer and merchant_item_id changes. Use before a feed migration or to investigate an unexpected cart or checkout change.
---

# Google UCP feed comparison

Check that the files represent the same product source, market and language. Preserve IDs exactly, including case and leading zeros. Supplemental feeds, delta files and live account rules require separate evidence. If the context is unclear, describe those assumptions.

Use Node.js 18 or later. Resolve the script relative to this skill directory. The script needs no network, API key or third-party modules.

```sh
node scripts/cli.js "before.tsv" "after.csv"
```

Read the JSON including warnings. Exit 2 means invalid input. With `--check`, exit 1 means changes were found. Keep the source exports and report private.

- The incoming native_commerce group replaces the old one. An absent direct checkout flag defaults to off. For an otherwise eligible product with free listing approval and declared dev.ucp.shopping.cart capability, absent cart defaults to on. A cart transfer can be enabled even when direct checkout is off.
- Where both features apply, use the composite native_commerce(checkout_eligibility:cart_eligibility) header with both flags explicit. Blank positions are modeled as missing. The comparison cannot establish whether a particular encoding will be accepted.
- A nonblank merchant_item_id overrides id for agentic requests. Separate changed mappings from changed flags. Added and removed refer only to file membership.
- Report the matched count, affected IDs, event counts and representative before/after evidence. Call out any previous exclusions that appear to have reset. Explain that these are projected signals, with live approval, product restrictions and processing rules outside the comparison.

[Google's Merchant Center guide](https://developers.google.com/merchant/ucp/guides/overview/merchant-center#cart-eligibility) · [Examples and test data](https://github.com/raulkr/ucp-feed-diff)
