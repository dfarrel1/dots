# Hops

| Hop | Opened by | Client certificate | Issuer | Crypto | Configuration | Status |
|---|---|---|---|---|---|---|
| 4 Program to router | zenohd | required, chained to the site root, on every listener that the role renders for this site | own authority | rustls | [`goat_zenoh_extra_ca_paths`](https://example.org/repo/blob/main/defaults/main.yml) | built |
| 5 Router to router | listening router | required | own authority | same as hop 4 | [defaults/main.yml](defaults/main.yml) | built |
