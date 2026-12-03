# Cache rollout

The **cache** sits in front of the **orders database** and cuts **read latency** for the **checkout page**. It
keeps **hot rows** in **memory** for **five minutes** and falls back to the **database** on a **miss**. The
**platform team** owns it, and the **on-call engineer** gets paged when the **hit rate** drops below **80%**.
Writes go to the **database first** and then **invalidate** the **cache entry**.
