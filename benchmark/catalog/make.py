"""Create a fictional full-feed migration. Python 3, no external packages."""
import csv
import random
from pathlib import Path
root = Path(__file__).resolve().parent
rng = random.Random(81273)
key = "native_commerce(checkout_eligibility:cart_eligibility)"
fields = ["id", "title", "merchant_item_id", key, "variant_option", "variant_option"]
products = ["Woven tote", '8" frame, oak', "Écru towel", "Jacket", "Storage bin", "Desk tray", "Candle", "Socks"]
rows = []
for i in range(1000):
    pid = {1:"01",2:"1",3:"shop-B",4:"SHOP-B",5:"0001"}.get(i, f"X-{i:05}")
    name = products[i%len(products)]
    if i % 133 == 0:
        name += "\nLimited collection"
    flags = ("TRUE:FALSE","TRUE:TRUE","FALSE:TRUE","FALSE:FALSE")[i%4]
    rows.append([pid,name,f"SKU-{i:05}" if i%3 else "",flags,f"size:{i%5}",f"color:{i%9}"])
new = {r[0]:r[:] for r in rows}
for i in range(0,1000,7):
    new[rows[i][0]][1] += " 2027"
for i in [1,4,16,103,214,275,340,565,808,927]:
    new[rows[i][0]][3] = ""
for i in [2,3,66,140,213,342,402,587,910]:
    later = new[rows[i][0]]
    later[3] = rng.choice([v for v in ["TRUE:TRUE","FALSE:TRUE","TRUE:FALSE","FALSE:FALSE"] if v!=later[3]])
for i in [1,3,5,90,342,710,812]:
    later = new[rows[i][0]]
    later[2] = f"replace-{i}" if i%2 else ""
for i in [6,99,321,982]:
    later = new[rows[i][0]]
    later[2] = later[0]
for i in [101,218,333,452,790]:
    del new[rows[i][0]]
for i in range(5):
    new[f"Z-{i}"]=[f"Z-{i}","Table linen","","TRUE:TRUE","size:M","color:ecru"]
later = list(new.values())
rng.shuffle(later)
for fn,sep,data,order in [("before.tsv","\t",rows,[0,1,2,3,4,5]),("after.csv",",",later,[1,3,4,0,5,2])]:
    with (root/fn).open("w",encoding="utf-8-sig" if fn.endswith(".csv") else "utf-8",newline="") as out:
        w = csv.writer(out,delimiter=sep,lineterminator="\n")
        w.writerows([[r[j] for j in order] for r in [fields]+data])
