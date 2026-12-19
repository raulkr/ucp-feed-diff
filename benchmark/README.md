# Google UCP feed replacement benchmark

What happens when the next upload leaves out a previously explicit cart or checkout flag? The benchmark scores 36 synthetic updates to a single existing product. It tests how a tool or agent interprets the two flags.

[Task](task.txt) · [Fixtures and answer key](cases.json) · [Results](results.json) · [Scorer](score.js)

## Run an agent

Give the agent [task.txt](task.txt) in a fresh context, before showing it the answer key. Append one of the instructions below to match a recorded condition.

- Without guide — “Use your existing knowledge only.”
- With guide — “Use Google’s official Merchant Center UCP guide before answering.”

Save just the four lines of predictions to `predictions.txt`. Run these commands from the repository root with Node.js 18 or newer.

```sh
node benchmark/score.js predictions.txt
node benchmark/score.js benchmark/without-guide.txt
node benchmark/score.js benchmark/with-guide.txt
node benchmark/score.js --build
```

The scorer exits with 0 for a perfect prediction, 1 for incorrect answers and 2 for invalid input or execution errors. The build command regenerates both JSON files, runs [the comparison engine](../skills/ucp-feed-diff/scripts/diff.js) on the TSV fixtures and rescores the saved replies. It makes no network requests and does not run a model.

## Recorded results

| Method | Exact pairs | Missed all changes | Caught only part | False alerts |
| --- | ---: | ---: | ---: | ---: |
| Feed Diff | 36/36 | 0 | 0 | 0 |
| Preserve omitted fields | 25/36 | 7 | 4 | 0 |
| Update checkout only | 18/36 | 9 | 9 | 0 |
| [Assistant, without guide](without-guide.txt) | 36/36 | 0 | 0 | 0 |
| [Assistant, with guide](with-guide.txt) | 36/36 | 0 | 0 | 0 |

Each recorded assistant reply came from one trial in a separate context with the same assistant family. The two answers were identical. This small task cannot establish how often an agent succeeds, how models rank or whether reading the guide helps.

The first baseline carries forward any field missing from the update. The second handles checkout, including its default, but keeps the previous cart flag. Both are illustrative rules. No external feed software was evaluated.

Each case earns one point when both predicted flags match the answer key. A miss means predicting the original pair when at least one flag changed. A partial result identifies one of two changes. A false alert predicts a change to a stable pair. The JSON lists wrong cases as well, including any incorrect predictions outside those categories.

## Cases and assumptions

The 36 cases cover four initial pairs and nine incoming pairs. Each pair gives checkout first and cart second. A dash means the flag was omitted. For example, `10` followed by `1-` becomes `11` because the prior cart exclusion disappears. Of the 36 cases, 27 change effective flags and nine stay stable. The 27 changes split evenly between checkout alone, cart alone and both. The same nine incoming values repeat across four prior states, so these observations are dependent.

The [Google Merchant Center UCP guide](https://developers.google.com/merchant/ucp/guides/overview/merchant-center#cart-eligibility), checked December 19, 2026, describes full replacement of the attribute group. Missing checkout defaults off. Cart defaults on for otherwise eligible free-listing products when the merchant has declared `dev.ucp.shopping.cart`. The benchmark assumes both conditions and compares two complete snapshots of the same product.

The minimal TSV fixtures use the composite header for two flags, a single sub-attribute header for one flag, and only the product ID when neither is supplied. Google requires the composite format when using both features. These fixtures model the signals if processed. They are not complete upload templates. No live merchant account, ingestion behavior, supplemental data rules, checkout availability or business impact was tested.

## Machine-readable files

- [cases.json](cases.json) contains `rows`, `columns` and `cases` in row-major order. Each case provides the prior pair, incoming flags, expected pair and two literal TSV strings.
- [results.json](results.json) contains the same axes and a `methods` object with totals, incorrect case IDs and each method’s prediction matrix. Match a prediction to the case at the corresponding row and column.
