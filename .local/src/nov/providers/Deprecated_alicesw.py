# Because a login is required.
"""爱丽丝书屋 (alicesw.com) Provider

实测页面：
  - 搜索：GET /search.html?q=
  - 书页：/novel/<novel_id>.html（OG 元数据；章节走 source_id）
  - 目录：/other/chapters/id/<novel_id>.html（整本一页 ul.section-list）
  - 章节：/book/<source_id>/<cid>.html（.content_txt p）
  - 契约: search / get_chapters / resolve_read
"""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

ORIGIN = "https://www.alicesw.com"

MOBILE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_7_2 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1"
)

_NOVEL_RE = re.compile(r"/novel/(\d+)\.html")
_BOOK_RE = re.compile(r"/book/(\d+)/([0-9a-fA-F]+)\.html")
_CHAPTERS_RE = re.compile(r"/other/chapters/id/(\d+)")
_WS_RE = re.compile(r"\s+")
_RANK_PREFIX_RE = re.compile(r"^\d+\.\s*")


class Provider:
    name = "alicesw"
    #name = "爱丽丝书屋"
    base = ORIGIN

    def __init__(self) -> None:
        self.session = requests.Session()
        self.session.headers.update(
            {
                "User-Agent": MOBILE_UA,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
                "Referer": f"{ORIGIN}/",
            }
        )
        self.headers = dict(self.session.headers)

    def _get_html(self, url: str) -> str:
        r = self.session.get(url, timeout=25)
        r.raise_for_status()
        r.encoding = r.apparent_encoding or "utf-8"
        return r.text

    @staticmethod
    def _norm(text: str) -> str:
        return _WS_RE.sub(" ", (text or "")).strip()

    def _novel_id(self, text: str) -> str | None:
        m = _NOVEL_RE.search(text or "")
        if m:
            return m.group(1)
        m = _CHAPTERS_RE.search(text or "")
        if m:
            return m.group(1)
        if re.fullmatch(r"\d+", text or ""):
            return text
        return None

    def _parse_meta(self, html: str, novel_id: str) -> dict[str, Any]:
        soup = BeautifulSoup(html, "html.parser")

        def og(prop: str) -> str:
            el = soup.select_one(f"meta[property='{prop}']")
            return self._norm(el.get("content") or "") if el else ""

        name = og("og:novel:book_name") or og("og:title")
        if not name:
            h1 = soup.select_one(".info h1, h1")
            name = self._norm(h1.get_text()) if h1 else "未知"
        author = og("og:novel:author")
        if not author:
            for p in soup.select(".fix p, .info p"):
                t = self._norm(p.get_text(" "))
                if "作者" in t:
                    author = re.split(r"[:：]", t, maxsplit=1)[-1].strip()
                    break
        status = og("og:novel:status")
        category = og("og:novel:category")
        desc = og("og:description")
        if not desc:
            intro = soup.select_one(".jianjie, .desc")
            desc = self._norm(intro.get_text(" ", strip=True)) if intro else ""
        if len(desc) > 120:
            desc = desc[:120] + "…"

        source_id = ""
        for a in soup.select("a[href*='/book/']"):
            m = _BOOK_RE.search(a.get("href") or "")
            if m:
                source_id = m.group(1)
                break

        remark_parts = [p for p in (author, status, category) if p]
        return {
            "id": novel_id,
            "name": name or "未知",
            "url": f"/novel/{novel_id}.html",
            "author": author,
            "remark": " · ".join(remark_parts),
            "desc": desc,
            "source_id": source_id,
        }

    def search(self, keyword: str) -> list[dict[str, Any]]:
        kw = (keyword or "").strip()
        if not kw:
            return []

        nid = self._novel_id(kw)
        if nid and (
            kw.startswith("http")
            or "/novel/" in kw
            or "/other/chapters/" in kw
            or re.fullmatch(r"\d+", kw)
        ):
            try:
                html = self._get_html(f"{ORIGIN}/novel/{nid}.html")
                return [self._parse_meta(html, nid)]
            except Exception:
                return []

        results: list[dict[str, Any]] = []
        seen: set[str] = set()
        try:
            html = self._get_html(
                f"{ORIGIN}/search.html?q={requests.utils.quote(kw)}"
            )
            soup = BeautifulSoup(html, "html.parser")
            for item in soup.select(".list-group-item"):
                a = item.select_one("h5 a[href*='/novel/']")
                if not a:
                    continue
                href = a.get("href") or ""
                novel_id = self._novel_id(href)
                if not novel_id or novel_id in seen:
                    continue
                name = self._norm(a.get_text())
                name = _RANK_PREFIX_RE.sub("", name)
                name = self._norm(name)
                if not name or len(name) > 80:
                    continue
                status_el = item.select_one("h5 small")
                status = self._norm(status_el.get_text()) if status_el else ""
                author = ""
                muted = item.select_one("p.mb-1.text-muted")
                if muted:
                    m = re.search(r"作者[：:]\s*(\S+)", muted.get_text(" "))
                    if m:
                        author = m.group(1)
                desc_el = item.select_one("p.content-txt")
                desc = self._norm(desc_el.get_text()) if desc_el else ""
                if len(desc) > 80:
                    desc = desc[:80] + "…"
                seen.add(novel_id)
                results.append(
                    {
                        "id": novel_id,
                        "name": name,
                        "url": f"/novel/{novel_id}.html",
                        "author": author,
                        "remark": " · ".join(p for p in (author, status) if p),
                        "desc": desc,
                    }
                )
                if len(results) >= 30:
                    break
        except Exception:
            pass
        return results

    def get_chapters(self, card: dict) -> list[dict[str, Any]]:
        novel_id = str(card.get("id") or "").strip()
        if not novel_id:
            novel_id = self._novel_id(card.get("url") or "") or ""
        if not novel_id:
            return []

        try:
            html = self._get_html(f"{ORIGIN}/other/chapters/id/{novel_id}.html")
        except Exception:
            return []

        soup = BeautifulSoup(html, "html.parser")
        chapters: list[dict[str, Any]] = []
        seen: set[str] = set()
        for a in soup.select("ul.section-list li a[href*='/book/']"):
            href = (a.get("href") or "").strip()
            m = _BOOK_RE.search(href)
            if not m:
                continue
            source_id, cid = m.group(1), m.group(2)
            if cid in seen:
                continue
            name = self._norm(a.get_text())
            if not name:
                continue
            seen.add(cid)
            full = href if href.startswith("http") else urljoin(ORIGIN, href)
            chapters.append(
                {
                    "id": cid,
                    "name": name,
                    "url": full,
                    "book_id": novel_id,
                    "source_id": source_id,
                }
            )
        return chapters

    def resolve_read(self, chap: dict, comic: dict | None = None) -> list[str]:
        url = chap.get("url") or ""
        if not url.startswith("http"):
            source_id = chap.get("source_id") or (comic or {}).get("source_id")
            cid = chap.get("id")
            if source_id and cid:
                url = f"{ORIGIN}/book/{source_id}/{cid}.html"
            else:
                return []

        try:
            html = self._get_html(url)
        except Exception:
            return []

        soup = BeautifulSoup(html, "html.parser")
        container = soup.select_one(".content_txt") or soup.select_one(
            "#chapterContent .content_txt"
        )
        paragraphs: list[str] = []
        if container is not None:
            for el in container.select("script, style, ins"):
                el.decompose()
            ps = container.select("p")
            if ps:
                for p in ps:
                    text = self._norm(p.get_text())
                    if text:
                        paragraphs.append(text)
            else:
                for line in container.get_text("\n").split("\n"):
                    text = self._norm(line)
                    if text:
                        paragraphs.append(text)

        title = chap.get("name") or ""
        if paragraphs and title and self._norm(paragraphs[0]) == self._norm(title):
            paragraphs = paragraphs[1:]
        return paragraphs
