#!/usr/bin/env python3
"""Pull every product from the Shift4Shop REST API and build site/frc-index.js.

Usage: python3 build/fetch_products.py site/frc-index.js

Needs three secrets (set in GitHub: Settings > Secrets and variables > Actions):
  S4S_SECURE_URL   the store's secure URL, e.g. https://fiercercsolutions.com
  S4S_PRIVATE_KEY  the private key of the Shift4Shop API app
  S4S_TOKEN        the token Shift4Shop gives when the store approves the app

Only public storefront fields are kept. Cost and distributor data are never written out.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_index import build, write_js  # noqa: E402

API = 'https://apirest.3dcart.com/3dCartWebAPI/v2'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def headers():
    return {
        'SecureURL': os.environ['S4S_SECURE_URL'],
        'PrivateKey': os.environ['S4S_PRIVATE_KEY'],
        'Token': os.environ['S4S_TOKEN'],
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        # Shift4Shop's API (behind Cloudflare) started refusing Python's default "Python-urllib" name on Dec 9, 2026 (error 1010,
        # "access denied based on browser signature"). Say who we are instead.
        'User-Agent': 'FRC-Search/1.0 (+https://fiercercsolutions.com)',
    }


def fail(msg):
    # "::error::" lines show up as notes on the GitHub run, so the reason is visible without opening the log.
    print(f'::error title=Shift4Shop pull failed::{msg}')
    raise SystemExit(msg)


def get(path, params):
    url = API + path + '?' + urllib.parse.urlencode(params)
    last = ''
    for attempt in range(8):
        req = urllib.request.Request(url, headers=headers())
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                body = r.read().decode('utf-8', 'replace')
            return json.loads(body) if body.strip() else []
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return []  # Shift4Shop answers 404 past the last page
            detail = e.read().decode('utf-8', 'replace')[:300].replace('\n', ' ')
            last = f'HTTP {e.code} on {path} (offset {params.get("offset")}): {detail}'
            if e.code == 429:
                wait = int(e.headers.get('Retry-After') or 30)
            elif e.code >= 500 or e.code == 408:
                wait = 20 * (attempt + 1)  # Shift4Shop hiccup: wait and try again
            else:
                fail(last)  # 401/403 etc. won't fix themselves (keys revoked, app removed)
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError, ValueError) as e:
            last = f'{type(e).__name__} on {path} (offset {params.get("offset")}): {e}'
            wait = 20 * (attempt + 1)
        print(f'  {last} - retrying in {wait}s')
        time.sleep(wait + 1)
    fail(f'Gave up after 8 tries. Last error: {last}')


def get_all(path, page_size):
    out, offset = [], 0
    while True:
        batch = get(path, {'limit': page_size, 'offset': offset})
        if isinstance(batch, dict):
            batch = batch.get('Data') or batch.get('Items') or [batch]
        if not batch:
            break
        out.extend(batch)
        print(f'  {path}: {len(out)}')
        if len(batch) < page_size:
            break
        offset += page_size
    return out


# Shift4Shop's name for the long description isn't documented consistently; use whichever exist.
DESC_FIELDS = ('ExtendedDescription', 'Extended_Description', 'ExtDescription', 'LongDescription', 'Description')


def dedupe(products):
    """Shift4Shop pages overlap by one product; keep each CatalogID once."""
    seen, out = set(), []
    for p in products:
        cid = str(pick(pick(p, 'SKUInfo', default={}) or {}, 'CatalogID') or pick(p, 'CatalogID'))
        if cid in seen:
            continue
        seen.add(cid)
        out.append(p)
    return out


def field_report(products):
    """Field names and how many products fill each one (names and counts only, never values)."""
    counts = {}
    for p in products:
        for k, v in p.items():
            if isinstance(v, dict):
                for k2, v2 in v.items():
                    if not isinstance(v2, (dict, list)):
                        key = k + '.' + k2
                        counts[key] = counts.get(key, 0) + (1 if v2 not in (None, '', 0, '0') else 0)
            else:
                filled = bool(v) if isinstance(v, list) else v not in (None, '', 0, '0')
                counts[k] = counts.get(k, 0) + (1 if filled else 0)
    return dict(sorted(counts.items()))


def pick(d, *names, default=''):
    for n in names:
        if isinstance(d, dict) and n in d and d[n] is not None:
            return d[n]
    return default


def truthy(v):
    return str(v).strip().lower() in ('1', 'true', 'y', 'yes', '-1')


def category_paths(categories):
    """CategoryID -> list of names from the top level down."""
    by_id = {}
    for c in categories:
        cid = str(pick(c, 'CategoryID', 'ID'))
        by_id[cid] = (str(pick(c, 'CategoryName', 'Name')).strip(), str(pick(c, 'CategoryParent', 'ParentID', default='0')))
    cache = {}

    def path(cid, depth=0):
        if cid in cache:
            return cache[cid]
        if cid not in by_id or depth > 12:
            return []
        name, parent = by_id[cid]
        p = (path(parent, depth + 1) if parent not in ('0', '', cid) else []) + [name]
        cache[cid] = p
        return p
    return {cid: path(cid) for cid in by_id}


def option_part_numbers(parent, code, suffix):
    """Part numbers one advanced option sells under, the same way the FRC Hub works them out.

    Shift4Shop's Advanced Options page calls the part number "Code", but its API sends that as AdvancedOptionSufix, while
    AdvancedOptionCode is an internal number (like 373). A suffix that starts with the product's number, or is 6+ characters
    and begins with the same two letters (HW... on Hobbywing), is the whole part number; a short one (-6) is added to the
    product's number. Internal numbers are never used.
    """
    p = parent.lower()

    def full(x):
        x = x.lower()
        return bool(x) and (x.startswith(p) or (len(x) >= 6 and x[:2] == p[:2]))
    out = []
    if code and code.lower() != p and full(code):
        out.append(code)
    if suffix:
        out.append(suffix if full(suffix) else parent + suffix)
    seen, uniq = set(), []
    for x in out:
        if x.lower() not in seen and x.lower() != p:
            seen.add(x.lower())
            uniq.append(x)
    return uniq


def options_of(p, parent):
    """Each advanced option as {s: part number, n: name, q: stock or None}. Stock is None when Shift4Shop didn't send it."""
    out = []
    for o in pick(p, 'AdvancedOptionList', default=[]) or []:
        if not isinstance(o, dict):
            continue
        code = str(pick(o, 'AdvancedOptionCode')).strip()
        suffix = str(pick(o, 'AdvancedOptionSufix', 'AdvancedOptionSuffix')).strip()
        name = ' '.join(str(pick(o, 'AdvancedOptionName')).split())[:80]
        nums = option_part_numbers(parent, code, suffix)
        if not nums and not name:
            continue
        raw = pick(o, 'AdvancedOptionStock', default=None)
        try:
            q = int(float(raw)) if raw not in (None, '') else None
        except (TypeError, ValueError):
            q = None
        out.append({'s': nums[0] if nums else '', 'alt': nums[1:], 'n': name, 'q': q})
    return out


def option_set_names(p):
    """Choice names from the product's option sets (what shows in the drop-down), e.g. '13.5T'. Names only."""
    def as_list(v):
        if isinstance(v, str):  # the storefront sends this as JSON text; the API may too
            try:
                v = json.loads(v)
            except ValueError:
                return []
        return v if isinstance(v, list) else []
    names = []
    for s in as_list(pick(p, 'OptionSetList', default=[])):
        if not isinstance(s, dict):
            continue
        for o in as_list(pick(s, 'OptionList', 'Options', default=[])):
            if isinstance(o, dict):
                n = ' '.join(str(pick(o, 'OptionName', 'Name')).split())[:60]
                if n and n.lower() not in ('please choose one', 'none'):
                    names.append(n)
    return names


def to_row(p, cat_paths, links):
    sku = pick(p, 'SKUInfo', default={}) or {}
    cid = str(pick(sku, 'CatalogID') or pick(p, 'CatalogID'))
    cats = []
    for c in pick(p, 'CategoryList', default=[]) or []:
        levels = cat_paths.get(str(pick(c, 'CategoryID')))
        if levels:
            cats.append('/'.join(x.replace('/', '\\/') for x in levels))
    link = str(pick(p, 'ProductLink', 'Link', 'FileName')).strip()
    if link.startswith('http'):
        link = urllib.parse.urlparse(link).path.lstrip('/')
    if not link:
        link = links.get(cid, '')
    parent = str(pick(sku, 'SKU') or pick(p, 'SKU'))
    return {
        'options': options_of(p, parent),
        'option_names': option_set_names(p),
        'catalogid': cid,
        'id': str(pick(sku, 'SKU') or pick(p, 'SKU')),
        'name': str(pick(sku, 'Name') or pick(p, 'Name')),
        'categories': '@'.join(cats),
        'mfgid': str(pick(p, 'MFGID')),
        'manufacturer': str(pick(p, 'ManufacturerName')),
        'price': pick(sku, 'Price', default=0),
        'price2': pick(sku, 'RetailPrice', default=0),
        'saleprice': pick(sku, 'SalePrice', default=0),
        'onsale': '1' if truthy(pick(sku, 'OnSale', default=0)) else '0',
        'stock': pick(sku, 'Stock', default=0),
        'thumbnail': str(pick(p, 'ThumbnailFile')),
        'image1': str(pick(p, 'MainImageFile')),
        'hide': '1' if truthy(pick(p, 'Hide', default=0)) else '0',
        'notforsale': '1' if truthy(pick(p, 'NotForSale', default=0)) else '0',
        'nonsearchable': '1' if truthy(pick(p, 'NonSearchable', default=0)) else '0',
        'filename': link,
        'keywords': str(pick(p, 'Keywords')),
        'extended_description': ' '.join(str(pick(p, n)) for n in DESC_FIELDS if pick(p, n)),
        'free_shipping': '1' if truthy(pick(p, 'FreeShipping', default=0)) else '0',
        'date_created': str(pick(p, 'DateCreated'))[:10],
        'review_avg': pick(p, 'ReviewAverage', default=0),
        'review_count': pick(p, 'ReviewCount', default=0),
    }


def main():
    dst = sys.argv[1]
    print('Reading categories...')
    cats = get_all('/Categories', 500)
    cat_paths = category_paths(cats)
    print('Reading products...')
    raw = get_all('/Products', 200)
    products = dedupe(raw)
    print(f'  {len(raw) - len(products)} repeated products skipped')
    if len(products) < 500:
        fail(f'Only {len(products)} products came back; refusing to publish a short list.')
    try:
        links = json.load(open(os.path.join(ROOT, 'data', 'links.json')))
    except (OSError, ValueError):
        links = {}
    rows = [to_row(p, cat_paths, links) for p in products]
    data = build(rows)
    write_js(data, dst)
    with_opts = [i for i in data['items'] if i.get('op')]
    info = {'built': data.get('built'), 'products': len(products), 'repeats_skipped': len(raw) - len(products),
            'fields': field_report(products),
            # Field names inside the option lists (names only, never values), so a change on Shift4Shop's side shows up here.
            'option_fields': sorted({k for p in products for o in (pick(p, 'AdvancedOptionList', default=[]) or []) if isinstance(o, dict) for k in o}),
            'option_set_fields': sorted({k for p in products for s in (pick(p, 'OptionSetList', default=[]) if isinstance(pick(p, 'OptionSetList', default=[]), list) else []) if isinstance(s, dict) for k in s}),
            'products_with_options': len(with_opts),
            'options_indexed': sum(len(i['op']) for i in with_opts)}
    print(f"Options: {info['options_indexed']} on {info['products_with_options']} products")
    with open(os.path.join(os.path.dirname(os.path.abspath(dst)), 'frc-build-info.json'), 'w') as f:
        json.dump(info, f, indent=1)
    print(f"Built {data['count']} products ({len(data['brands'])} brands, {len(data['cats'])} categories, {len(data['veh'])} vehicles)")


if __name__ == '__main__':
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # anything unexpected: label it on the run, keep the live site as is
        fail(f'{type(e).__name__}: {e}')
