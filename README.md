# Crawler IP ranges, checked every day

IP ranges of the web crawlers whose operators publish a list (Googlebot, GPTBot, ClaudeBot, PerplexityBot, Bingbot, Applebot and others), refreshed once a day.

One file per crawler, in the formats people actually paste:

| Folder | Format | Use |
|---|---|---|
| `txt/` | one CIDR per line | firewalls, HAProxy `acl ... src -f`, scripts |
| `json/` | ranges plus operator, source URL and user agents | code |
| `nginx/` | `geo` block | `include` in the `http` block |
| `caddy/` | `remote_ip` matcher | `import` in a site block |
| `cloudflare/` | rule expression | paste in a WAF custom rule |
| `ipset/` | `ipset restore` file | iptables, nftables |

`all.txt` holds every range of every crawler. `all.json` lists the crawlers with their source and range count.

## Why a copy made once goes wrong

Operators change these lists without notice. Between May and August 2026, ChatGPT-User removed 105 of its 247 ranges and added 84. A firewall that kept the May copy was rejecting real ChatGPT-User requests as spoofed.

The commit history of this repository is the history of those changes: one commit per day in which at least one list moved.

## Checking a request

A user agent is a claim. Check both:

1. the user agent names the crawler;
2. the address sits in that crawler's ranges.

Some operators share addresses between crawlers (GPTBot and OAI-SearchBot do), so the address alone does not tell them apart.

```nginx
# nginx: refuse requests that claim to be GPTBot from anywhere else
include /etc/nginx/crawlers/gptbot.conf;

map $http_user_agent $claims_gptbot { default 0; ~*GPTBot 1; }

server {
    if ($claims_gptbot$is_gptbot = "10") { return 403; }
}
```

```bash
# is this address a real Googlebot?
grepcidr -f txt/googlebot.txt <<< "66.249.66.1"
```

To check one address without downloading anything: https://bots.crawlgenius.com/

## Keeping your copy current

Pull this repository on a schedule, or read a raw file:

```bash
curl -fsS https://raw.githubusercontent.com/CrawlGenius/bot-ip-ranges/main/nginx/gptbot.conf \
  -o /etc/nginx/crawlers/gptbot.conf.new \
  && mv /etc/nginx/crawlers/gptbot.conf.new /etc/nginx/crawlers/gptbot.conf \
  && nginx -t && nginx -s reload
```

The same data is served as a JSON API, with the dated history of every change, at https://bots.crawlgenius.com/ (`/v1/bots`, `/v1/ranges`, `/v1/changes`). No key, no sign-up.

## What is not here

A crawler whose operator publishes no list cannot be verified by address and has no file here. The registry lists those crawlers with what is known.

## Where the data comes from

Each file names its source: the operator's own published list (for example `https://openai.com/gptbot.json`). A list that the registry could not read on a given day is left as it was the day before, never emptied.

Maintained by [CrawlGenius](https://www.crawlgenius.com/), a technical SEO platform that reads server logs and checks every crawler hit against these ranges.

## Corrections

Open an issue with the crawler, the operator's source and what differs.

## License

Code: MIT (see `LICENSE`).

Data: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (see `LICENSE-DATA`). Free to use, including commercially, with this credit:

> Data: [CrawlGenius Bot Registry](https://bots.crawlgenius.com/), CC BY 4.0

The ranges themselves are published by each operator; the registry collects, checks and dates them.
