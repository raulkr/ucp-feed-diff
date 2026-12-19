# UCP Feed Diff

[Compare feeds in your browser](https://raulkr.github.io/ucp-feed-diff/) · [Catalog challenge](benchmark/catalog/) · [36-case benchmark](benchmark/) · [Agent skill](skills/ucp-feed-diff/SKILL.md) · [Agent index](llms.txt)

A local checker for Google Merchant Center product feed migrations. Compare two complete CSV or TSV exports to see which products would change direct checkout, cart transfer or checkout identifiers under the Universal Commerce Protocol (UCP).

A product can have checkout off and cart transfer on. Under [Google’s documented feed rules](https://developers.google.com/merchant/ucp/guides/overview/merchant-center#cart-eligibility), each update replaces the flag group. If an export drops a cart exclusion, the old value does not carry forward. Missing checkout defaults to off, while a missing cart flag defaults to on for an otherwise eligible product approved for free listings when the merchant declares `dev.ucp.shopping.cart`.

## Run it locally

Use Node.js 18 or newer. The checker requires no dependencies or account. The browser version compares files in the active tab. For sensitive exports, review the source and run the CLI offline.

```sh
git clone https://github.com/raulkr/ucp-feed-diff.git
cd ucp-feed-diff
node cli.js examples/before.tsv examples/after.tsv
```

The [example report](examples/report.json) shows three matched IDs changing, one new ID and one missing ID. The command writes JSON to stdout. With `--check` it exits 1 for any change. Invalid inputs exit 2. A successful comparison otherwise exits 0. Check warnings even on exit 0.

```sh
node cli.js --check before.csv after.tsv > report.json
```

To add the self-contained skill to a compatible agent, copy the [ucp-feed-diff folder](skills/ucp-feed-diff/) with its two scripts into the agent's skill directory. No external service is needed to run it.

## Benchmarks with reproducible results

Measured 19 December 2026 using synthetic exports.

| Task | First agent trial | Second agent trial | Feed Diff |
|---|---:|---:|---:|
| [Predict both flags in 36 transitions](benchmark/README.md) | 36/36 without guide | 36/36 with guide | 36/36 |
| [Identify the complete event set for each affected ID across two 1,000-product exports](benchmark/catalog/README.md) | 16/32 without rule reminder | 32/32 with reminder | 32/32 |

The trial without the reminder missed four IDs entirely and got 12 event sets partly or wholly wrong. All 16 differences involved cart transfer. Neither trial flagged any unchanged product. On the smaller grid, a rule that carries omitted flags forward got 25/36 correct. The two trials per task were isolated sessions in the same assistant family. A single run per condition is insufficient to attribute an effect to the instructions, rank models or estimate a merchant error rate.

To reproduce the scores from the saved replies and run the independent catalog check, use Node.js and Python 3.8 or newer.

```sh
node --test test.js
node benchmark/score.js --build
python3 benchmark/catalog/score.py --build
```

For a fresh trial, supply only the [catalog task](benchmark/catalog/task.txt) and its [before](benchmark/catalog/before.tsv) and [after](benchmark/catalog/after.csv) exports. Keep reference answers out of the agent's context. See the [scoring instructions](benchmark/catalog/README.md). The [catalog results](benchmark/catalog/results.json) and [flag results](benchmark/results.json) are also available as JSON.

## Input and interpretation

- Use complete UTF-8 snapshots from the same product source, market and language. Keep a single row per exact `id`, including case and leading zeros. The parser trims surrounding whitespace. Repeated variant fields are allowed.
- The combined header is `native_commerce(checkout_eligibility:cart_eligibility)`. Provide both booleans explicitly when using both features. Single-field headers for checkout or cart, and the legacy `native_commerce` checkout alias, are supported. Missing and blank positions use the defaults above. Partial pairs are test cases, with no assertion that upload syntax will be accepted.
- A nonblank `merchant_item_id` overrides `id` in agentic requests. An ID marked added or removed appears in only one file. This alone cannot show whether a product was deleted or relisted.
- This tool projects feed differences. It cannot verify account eligibility, actual purchase availability, policy restrictions, active rules, supplemental data sources, live Google processing or price parity.
- Never attach private catalogs or reports to public issues. To report a problem, use a minimal fictional example.

This independent project has no affiliation with Google.
