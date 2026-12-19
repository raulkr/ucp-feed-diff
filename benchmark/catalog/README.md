# Catalog test · Google UCP feed migration

Can an agent identify every effective change in two shuffled 1,000-product exports? The older file is TSV. The replacement is CSV with reordered columns and rows. Both have repeated variant headers, quoted titles and IDs that must stay distinct, including `01`, `1` and `0001`.

[Task](task.txt) · [Before TSV](before.tsv) · [After CSV](after.csv) · [Answer key](expected.json) · [Results and differences](results.json)

## Results on this fixture

| Run | Exact event sets | Missed IDs | Partial or wrong IDs | False positive IDs |
| --- | ---: | ---: | ---: | ---: |
| [Coding agent, no reminder](without-reminder.json) | 16/32 | 4 | 12 | 0 |
| [Coding agent, with reminder](with-reminder.json) | 32/32 | 0 | 0 | 0 |
| [Feed Diff CLI](../../cli.js) | 32/32 | 0 | 0 | 0 |

The two files share 995 IDs. Of these, 22 have a relevant change and 973 do not. Five IDs appear only in the old file and five only in the new one. This yields 32 IDs to report. Each ID gets one point only when its full set of events matches the reference. Event order does not matter. IDs omitted from the answer count as misses if they had an event. A reported ID with a different set counts as partial or wrong. Reporting an unchanged or unknown ID counts as a false positive, recorded separately.

All 16 errors in the first reply involved cart events. The reply missed 12 cart changes and added four spurious cart events to otherwise changed IDs. For example, `X-00103` goes from `FALSE:FALSE` to a blank group. Under the stated assumptions, checkout stays off and cart switches on. The first reply omitted this ID.

Each assistant trial used a separate context in the same assistant family, with one attempt per condition. Both worked from the task and two synthetic exports using standard-library tools. One trial received an extra instruction. The two scores describe those runs only. They cannot establish the effect of the reminder, rank models, estimate merchant error rates or predict lost orders.

## Run a fresh trial

Give an agent only [task.txt](task.txt), [before.tsv](before.tsv) and [after.csv](after.csv). For the reminder condition, append the following text to the task.

> A new native_commerce group replaces the whole old group. An absent checkout flag defaults to false, and an absent cart flag to true under these assumptions. A nonblank merchant_item_id takes priority over id.

Save the returned ID-to-events object as `predictions.json`. From the repository root, run the following with Python 3.8 or newer.

```sh
python3 benchmark/catalog/score.py predictions.json
```

The scorer uses the Python standard library to read the input files and compute an independent answer key. It accepts a prediction filename or `-` for standard input. It rejects duplicate JSON keys, duplicate event labels, unknown labels and empty event arrays. Exit status is 0 for an exact answer with no false positives, 1 for differences and 2 for malformed input or execution errors.

To check the actual Feed Diff output and rebuild the recorded scores, add Node.js 18 or newer.

```sh
node cli.js benchmark/catalog/before.tsv benchmark/catalog/after.csv | python3 benchmark/catalog/score.py --cli-json -
python3 benchmark/catalog/score.py --build
```

The build command refreshes `expected.json` and `results.json`, runs the CLI and rescores the two saved outputs. It does not call an AI service. The original generator [make.py](make.py) records how the synthetic fixtures were made. The checked-in exports define this test.

For another pair in exactly this fixture format, supply `--before old.tsv --after new.csv` when scoring a prediction. The reference reader requires unique `id`, `merchant_item_id` and `native_commerce(checkout_eligibility:cart_eligibility)` columns, with two explicit uppercase booleans or an empty group. Other columns are ignored.

## Assumptions

The [Google Merchant Center UCP guide](https://developers.google.com/merchant/ucp/guides/overview/merchant-center#cart-eligibility) describes full replacement of the commerce group and the default for each omitted flag. We assume otherwise eligible products, approval for free listings, a declared cart capability and two complete exports for the same market and language. The task treats a blank group as both flags absent. A nonblank merchant override determines the effective checkout ID. Added and removed refer only to membership in the supplied files.

This exercise checks projected signals. It cannot establish whether Google will ingest a particular export, how other data sources interact, or whether checkout is available to a shopper. No real products, accounts or transactions were used.
