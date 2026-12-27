"""Apply the blog theme to a separate copy of the original Hexo output.
Usage: python _theme/render.py <hexo-public-folder>   (Python 3.10+, no packages)
Keep this repository's assets and scripts. Never writes to the source directory.
"""
from collections import defaultdict
from html import escape, unescape
from pathlib import Path
from urllib.parse import unquote
import json
import re
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SRC = Path(sys.argv[1]).resolve()
if SRC == ROOT or not (SRC / "index.html").is_file():
    sys.exit("Use a separate directory containing the original Hexo export.")
layout = (HERE / "layout.html").read_text("utf-8")
source = (SRC / "index.html").read_text("utf-8")
index = json.loads((SRC / "search.json").read_text("utf-8"))
posts = {unquote(item["url"]): escape(item["title"], quote=False) for item in index}
order = list(posts)
tags = defaultdict(list)
pages = {}
cards = {}
counts = defaultdict(int)
nav = [("/", "首页"), ("/archives/", "归档"), ("/tags/", "标签"), ("/essay-archive/", "月档"), ("/about/", "自述")]


def icon(name):
    return f'<svg class="icon i-{name}" aria-hidden="true"><use href="/art/icons.svg#{name}"/></svg>'


def get(regex, text):
    match = re.search(regex, text, re.S)
    if not match:
        raise ValueError(f"Unexpected Hexo structure in {path}: {regex}")
    return match[1]


def section(url):
    return re.sub(r"page/\d+/$", "", url)


def prepare():
    # Only blog documents have this shell. Independent GitHub Pages apps stay untouched.
    for p in sorted(SRC.rglob("index.html")):
        file = p.relative_to(SRC).as_posix()
        url = "/" + file.removesuffix("index.html")
        if url not in posts and not (section(url) in dict(nav) or url == "/comments/"
                                     or url.startswith(("/archives/", "/tags/"))):
            continue
        raw = p.read_text("utf-8")
        body = get(r'<main class="main-content">(.*?)</main>', raw).strip()
        pages[url] = (file, body)
        if 'class="post-list"' not in body:
            continue
        cards[url] = []
        for block in re.findall(r'<article class="ak-card[^"]*">(.*?)</article>', body, re.S):
            href = get(r'<h3 [^>]*>\s*<a href="(.*?)"', block)
            post = unquote(unescape(href))
            if post not in posts:
                raise ValueError(f"Missing search index entry: {post}")
            group = section(url)
            counts[group] += 1
            if group.startswith("/tags/"):
                tags[post].append(group)
            cards[url].append((post, block))
    if set(posts) - set(pages):
        raise ValueError("Incomplete export: some articles are missing.")


def tag_links(post):
    if not tags[post]:
        return ""
    links = "".join(f'<a href="{t}">{escape(t.split("/")[2])}</a>' for t in tags[post])
    return f'<span class="topics">{icon("tag")}{links}</span>'


def heading(label, right=""):
    return (f'<header class="chapter">{icon("compass")}<h1>{label}</h1>'
            f'<span class="thread" aria-hidden="true"></span>{right}</header>')


def date_of(url):
    return "-".join(url.split("/")[1:4])


def summary(block):
    if "ak-card-excerpt--locked" in block:
        return "输入密码后可阅读此文。"
    match = re.search(r'<div class="ak-card-excerpt">(.*?)</div>', block, re.S)
    if not match:
        return ""
    # Original excerpts occasionally end inside a TeX expression.
    line = " ".join(unescape(match[1]).split())
    line = re.sub(r'\$\$(.+?)\$\$', r'$\1$', line)
    marks = [m.start() for m in re.finditer(r'(?<!\\)\$', line)]
    if len(marks) % 2:
        line = line[:marks[-1]].rstrip() + "…"
    return escape(line.removesuffix("...") + ("…" if line.endswith("...") else ""), quote=False)


def row(url, block):
    date = date_of(url)
    lock = icon("lock") if "ak-card-excerpt--locked" in block else ""
    title = posts[url]
    return f"""<article class="entry">
  <time datetime="{date}"><span>{date[5:].replace('-', '.')}</span><small>{date[:4]}</small></time>
  <div class="entry-body">
    <div class="entry-line"><h2><a href="{escape(url)}">{lock}{title}</a></h2>{tag_links(url)}</div>
    <p class="excerpt">{summary(block)}</p>
  </div>
</article>"""


def listing(url, body):
    base = section(url)
    if base == "/":
        label = "文章列表"
    elif base.startswith("/tags/"):
        label = f'<a href="/tags/">标签</a><span class="slash">/</span>{escape(base.split("/")[2])}'
    else:
        parts = base.strip("/").split("/")[1:]
        label = "归档"
        if parts:
            label = '<a href="/archives/">归档</a><span class="slash">/</span>' + " 年 ".join(parts)
            label += " 月" if len(parts) == 2 else " 年"
    info = f'<span class="total">{counts[base]} 篇</span>'
    controls = ('<div class="modes" role="group" aria-label="显示方式">'
                f'<button data-mode="full" title="显示摘要" aria-label="显示摘要">{icon("summary")}</button>'
                f'<button data-mode="compact" title="精简列表" aria-label="精简列表">{icon("list")}</button></div>')
    result = heading(label, info + controls) + '\n<div class="entries">\n'
    result += "\n".join(row(*card) for card in cards[url]) + '\n</div>'
    pager = re.search(r'<nav class="pagination".*?</nav>', body, re.S)
    if pager:
        result += "\n" + re.sub(r"\s+", " ", pager[0]).replace('class="page-num current"', 'class="page-num current" aria-current="page"')
    return result


def directory(url, body):
    if url == "/tags/":
        items = re.findall(r'<a class="tag-pill" href="(.*?)">\s*<span[^>]*>(.*?)</span>\s*<span[^>]*>(\d+)</span>', body)
        head = heading("标签", f'<span class="total">{len(items)} 个标签</span>')
        rows = [f'<a href="{href}">{icon("tag")}{name}<small>{count} 篇</small>{icon("arrow")}</a>' for href, name, count in items]
        return head + '\n<div class="catalog">\n' + "\n".join(rows) + '\n</div>'
    items = re.findall(r'<li><a href="(.*?)"><span[^>]*>(.*?)</span><span[^>]*>(.*?)</span>', body)
    years = defaultdict(list)
    for href, name, count in items:
        year, month = name.split("年")
        years[year].append(f'<a href="{href}">{month}<small>{count}</small>{icon("arrow")}</a>')
    result = heading("月档", '<a class="all" href="/archives/">全部文章</a>')
    for year, months in years.items():
        result += f'\n<section class="by-year"><h2><a href="/archives/{year}/">{year}</a></h2><div class="catalog">{"".join(months)}</div></section>'
    return result


def neighbors(url):
    pos = order.index(url)
    prev = order[pos-1] if pos else None
    nxt = order[pos+1] if pos+1 < len(order) else None
    refs = []
    for link, caption in [(prev, "上一篇"), (nxt, "下一篇")]:
        if link:
            refs.append(f'<a href="{escape(link)}"><small>{caption}</small>{posts[link]}</a>')
        else:
            refs.append("<span></span>")
    return '<nav class="nearby" aria-label="相邻文章">' + "".join(refs) + '</nav>'


def article(url, body):
    # Do not parse or re-serialize article HTML, encrypted data, code, or comment settings.
    content = body[body.index('<div class="post-content">'):body.rindex('</article>')].strip()
    text, marker, comments = content.partition('<section class="post-comments"')
    if url == "/comments/":
        return heading("留言") + "\n" + content
    if url == "/about/":
        games = []
        for game in source.split('<div class="game-id-card">')[1:]:
            logo = get(r'<img src="(.*?)"', game)
            name = get(r'class="game-id-title">(.*?)</div>', game)
            nick = get(r'class="game-id-nick">(.*?)</div>', game)
            uid = get(r'data-copy="(\d+)"', game)
            server = get(r'class="game-id-server">(.*?)</span>', game)
            games.append(f"""<div class="game">
  <img src="{logo}" alt="" width="46" height="46">
  <div><h3>{name}<small>{server}</small></h3>{nick}</div>
  <button data-copy="{uid}" aria-label="复制{name} UID">UID {uid} {icon("copy")}</button>
</div>""")
        return (heading("自述") + '\n<div class="bio"><img width="78" height="78" src="/avatar.jpg" alt="">'
                f'<div><h2>snowsant</h2>{content}</div></div>\n' + "\n".join(games))
    # The original CF1305G export uses a bare bitwise ampersand in inline TeX.
    # MathJax otherwise renders this formula as a "Misplaced &" error.
    text = text.replace('$a_u&amp; a_v&#x3D;0$', r'$a_u\&amp; a_v&#x3D;0$')
    date = date_of(url)
    label = get(r'<h1 class="post-detail-title">(.*?)</h1>', body)
    return f"""<article class="reading">
<header class="byline">
  <h1>{label}</h1>
  <div><time datetime="{date}">{date.replace("-", ".")}</time>{tag_links(url)}</div>
</header>
{text.rstrip()}
{neighbors(url)}
{marker}{comments}
</article>"""


def render(url, body):
    base = section(url)
    if url in cards:
        content = listing(url, body)
        view = "home" if base == "/" else "archive"
    elif url in ("/tags/", "/essay-archive/"):
        content, view = directory(url, body), "index"
    else:
        content, view = article(url, body), "post"
    menu = []
    for href, name in nav:
        on = base == href or (href not in ("/", "/about/") and base.startswith(href))
        active = ' aria-current="page"' if on else ""
        menu.append(f'<a href="{href}"{active}>{name}</a>')
    label = re.sub("<[^>]*>", "", get(r"<h1>(.*?)</h1>", content))
    number = re.search(r"/page/(\d+)/$", url)
    if number:
        label += f" · 第 {number[1]} 页"
    title = "QAQ" if url == "/" else label + " | QAQ"
    math = ""
    if url in cards or url in posts:
        math = get(r'(<script>\s*window.MathJax.*?MathJax-script.*?</script>)', source)
    contacts = (f'<a href="{get(r"sidebar-bili-link. href=.(.*?). target", source)}" target="_blank" rel="noopener noreferrer">哔哩哔哩</a>'
                f'<a href="{get(r"sidebar-mail-link. href=.(.*?). title", source)}">邮箱</a>')
    props = dict(title=title, view=view, nav="".join(menu), content=content, math=math, contacts=contacts)
    frame = re.sub(r'@i-([a-z]+)', lambda m: icon(m[1]), layout)
    if view == "archive":
        frame = frame.replace('<html lang="zh-CN"', '<html lang="zh-CN" class="compact"')
    return re.sub(r'@(\w+)', lambda m: props[m[1]], frame)


if __name__ == "__main__":
    path = SRC
    prepare()
    docs = {file: render(url, body) for url, (file, body) in pages.items()}
    for path, html in docs.items():
        dest = ROOT / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(html, encoding="utf-8", newline="\n")
    (ROOT / "search.json").write_bytes((SRC / "search.json").read_bytes())
    print(f"{len(docs)} blog pages, {len(posts)} posts")
