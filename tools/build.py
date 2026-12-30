"""Renders the site from the templates and the current release.

    python tools/build.py

There is one source of truth for what the current version is, and it is not
this repository: it is latest.json in the releases project, the same file every
installed copy of the app reads when it checks for an update. This script reads
it, copies the apk next to the page, and fills the version into the page, the
download links and the structured data. Nothing here is typed by hand twice.

The output is plain files in public/, which is what GitLab Pages serves. No
build runs at publish time and the page asks no third party for anything.
"""

from datetime import datetime, timezone
import html
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

SITE_URL = "https://hinachti.github.io"

SITE = Path(__file__).resolve().parent.parent
PUBLIC = SITE / "public"
TEMPLATES = SITE / "templates"

# The releases project: apks and latest.json, and the update url the app polls.
# It stays where it is for ever, because every installed copy points at it.
RELEASES = SITE.parent / "hinachti-releases"

# The contact line in the privacy policy. A personal address never goes on a
# public page: this takes a neutral one (hinachti.app@gmail.com or similar) when
# there is one, and until then the page says how to get in touch without it.
CONTACT_EMAIL = ""

CONTACT_FALLBACK = (
    'כל שאלה, גם על הפרטיות, אפשר לשלוח דרך <a href="/#contact">טופס יצירת הקשר</a> '
    "באתר, או מתוך האפליקציה: «כתוב לנו», בתחתית התפריט."
)

# Google Play closed testing. Fill both in once the closed track is open, and
# the tester section appears on the page by itself; leave them empty and the
# section explains the situation without dead links.
# The group's "about" page, not its front page. Signed out, the front page
# says "You don't have permission to access this content", because only the
# owner can read posts; the about page shows the description and "anyone on
# the web can join group", which is what a visitor needs to see.
TESTER_GROUP_URL = "https://groups.google.com/g/hinachti-testers/about"
TESTER_OPTIN_URL = "https://play.google.com/apps/testing/com.hinachti.app"

MONTHS = [
    "בינואר", "בפברואר", "במרץ", "באפריל", "במאי", "ביוני",
    "ביולי", "באוגוסט", "בספטמבר", "באוקטובר", "בנובמבר", "בדצמבר",
]

# Caption and alt text per screenshot, in the order they appear.
# The pictures are the app at 2.1.0 (store/screenshots in the app's repo, by
# tools/make-assets.py); each alt says what its picture shows, so they change together.
SHOTS = [
    ("morning", "הבוקר", "מסך הבוקר: השעה, שבעת הימים האחרונים ככדורי צמר על חוט, השמש מעל הגבעות, הזמן שנותר עד השקיעה והכפתור «הנחתי» כגבעה זהובה"),
    ("done", "אחרי הדיווח", "אותו מסך אחרי לחיצה אחת: השמש מעל הגבעות, «הונח היום · 5 ימים ברצף» עם «ביטול», ומתחת תהילים ופרשת השבוע"),
    ("order", "סדר ההנחה", "סדר הנחת תפילין: בחירת נוסח אשכנז, ספרד או חב״ד, הברכות בניקוד מלא, וכפתור לגודל האותיות"),
    ("parsha", "פרשת השבוע", "פרשת השבוע: שם הפרשה, זמני הדלקת הנרות וצאת השבת, והסבר קצר בעברית של ימינו לכל עלייה"),
    ("calendar", "לוח השנה", "לוח שנה עם התאריך העברי בכל יום: ימים שהונח מסומנים ב־✓, יום שלא הונח ב־✕, ושבתות וחגים בקו"),
    ("history", "ההיסטוריה שלי", "ההיסטוריה שלי: ימים ברצף, כמה הונח וכמה פוספס, כפתור «שתף את הרצף» ורשימת 30 הימים האחרונים"),
    ("psalms", "תהילים", "תהילים: החלוקה של היום למעלה, ארבע דרכים לקרוא (כל הפרקים, לפי השבוע, לפי החודש, לפי עניין) ורשימת הפרקים"),
    ("refuah", "לרפואה", "תהילים לרפואה: קריאה מודרכת לרפואת חולה, עם שמו בתוך התפילה ופסוקים לפי אותיות השם"),
    ("psalm", "פרק מנוקד", "תהילים פרק כג בניקוד מלא, פסוק בכל שורה, עם בחירת גודל האותיות"),
]

# Template and folder of the guides page and of each article it lists, in the
# order the sitemap lists them. Each article answers a search the main page and
# the others do not, so no two pages compete for the same query. The main
# page's footer links only to the guides page, which links to every article.
ARTICLES = (
    ("madrichim.html", "madrichim"),
    ("seder.html", "seder-hanachat-tefillin"),
    ("zman.html", "zman-hanachat-tefillin"),
    ("bar-mitzvah.html", "tefillin-bar-mitzvah"),
    ("shachachti.html", "shachachti-lehaniach-tefillin"),
    ("chol-hamoed.html", "tefillin-chol-hamoed"),
)

FAQ = [
    (
        "האם האפליקציה בחינם?",
        "כן, לגמרי. אין פרסומות, אין מנוי, ואין רכישות בתוך האפליקציה. גם לא יהיו.",
    ),
    (
        "למה היא לא בחנות של גוגל?",
        "היא בדרך לשם. גוגל דורשת מחשבון מפתח חדש ששנים עשר אנשים יבדקו את האפליקציה ארבעה עשר "
        "יום ברצף לפני שמותר לפרסם אותה לכולם. עד שזה יושלם, מתקינים אותה מכאן. זו אותה "
        "אפליקציה, ובגרסה שכאן יש גם חסימת אפליקציות ועדכונים מתוך האפליקציה.",
    ),
    (
        "בטוח להתקין קובץ APK?",
        "הקובץ כאן חתום בחתימה שלנו, ואנדרואיד מוודא בעצמו שכל עדכון עתידי נושא בדיוק את אותה "
        "חתימה, אחרת הוא מסרב להתקין. גם האפליקציה בודקת את החתימה לפני שהיא מעבירה קובץ "
        "להתקנה. האזהרה שאנדרואיד מציג בפעם הראשונה היא האזהרה הרגילה על כל קובץ שלא הגיע "
        "מהחנות, ולא סימן לבעיה.",
    ),
    (
        "איך מקבלים עדכונים?",
        "מתוך האפליקציה. היא בודקת פעם ביום אם יצאה גרסה חדשה, ואם כן מציעה להוריד ולהתקין "
        "במקום. אפשר גם לבדוק ידנית בהגדרות ← עדכונים, ואפשר לכבות את הבדיקה לגמרי.",
    ),
    (
        "האפליקציה עוקבת אחריי?",
        "לא. אין חשבון, אין הרשמה, אין אנליטיקה ואין מזהה משתמש. ההיסטוריה נשמרת במכשיר שלך. "
        "הגרסה שתגיע לחנות נבנית בלי הרשאת אינטרנט בכלל, והגרסה שמורידים כאן ניגשת לרשת רק "
        "לבדיקת עדכונים, ומזדהה בבקשה רק בשם האפליקציה, בלי דגם הטלפון.",
    ),
    (
        "איזה אנדרואיד צריך?",
        "אנדרואיד 8 ומעלה, כלומר כמעט כל טלפון מהשנים האחרונות. לאייפון אין גרסה.",
    ),
    (
        "היא נועלת לי את הטלפון?",
        "רק אם תבחר בזה. כברירת מחדל היא מזכירה בהתראה ובווידג׳ט ולא חוסמת כלום. מי שרוצה יכול "
        "להפעיל בהגדרות מצב שבו האפליקציה היא מסך הבית ונפתחת אחרי הדיווח, או לחסום רק "
        "אפליקציות שבחר, וגם אז אפשר לבטל בכל רגע.",
    ),
    (
        "לחצתי «הנחתי» בטעות. מה עושים?",
        "לוחצים «ביטול». אחרי לחיצה באפליקציה הוא מופיע ליד «הונח היום», ואחרי לחיצה בהתראה, "
        "בהתראה שמאשרת את הרישום. הוא נשאר רבע שעה, ומחזיר את היום ואת התזכורות שלו. כשהאפליקציה "
        "היא מסך הבית שלך, וגם בכפתור שבווידג׳ט, היא שואלת לפני שהיא רושמת, ולכן אין שם «ביטול». "
        "בכל מקרה אפשר לתקן את היום בלוח השנה: מקישים על היום ובוחרים «לא הנחתי».",
    ),
    (
        "מה קורה להיסטוריה שלי אם אחליף טלפון?",
        "יש שלוש רשתות ביטחון: הגיבוי של אנדרואיד לחשבון Google, תיקיית גיבוי במכשיר שנכתבת "
        "אחרי כל שינוי, וייצוא לקובץ שאתה שומר איפה שתרצה ומייבא במכשיר החדש.",
    ),
    (
        "יש בה מנהגים שונים?",
        "כן. שלושה נוסחים לסדר ההנחה, בחירה אם מניחים בחול המועד, דקות הדלקת הנרות לפי מנהג "
        "המקום, ולוח חגים שונה בארץ ובחו״ל.",
    ),
    (
        "מצאתי טעות, או שיש לי רעיון",
        "יופי, זה בדיוק מה שעוזר עכשיו. אפשר לכתוב בטופס «כתבו לנו» שבהמשך העמוד, או מתוך "
        "האפליקציה: «כתוב לנו», בתחתית התפריט. אם זו טעות בטקסט או בזמנים, כדאי לכתוב באיזה מסך "
        "היא, באיזה תאריך ובאיזו עיר.",
    ),
]


def release() -> dict:
    data = json.loads((RELEASES / "latest.json").read_text(encoding="utf-8"))
    apk = RELEASES / f"hinachti-{data['versionName']}.apk"
    if not apk.exists():
        raise SystemExit(f"the apk named by latest.json is missing: {apk}")
    when = datetime.fromtimestamp(apk.stat().st_mtime, tz=timezone.utc)
    return {
        "version": data["versionName"],
        "code": data["versionCode"],
        "notes": data["notes"],
        "apk": apk,
        "size_mb": f"{apk.stat().st_size / 1024 / 1024:.1f}",
        "date_iso": when.strftime("%Y-%m-%d"),
        "date_he": f"{when.day} {MONTHS[when.month - 1]} {when.year}",
    }


def history(current: str, keep: int = 4) -> list[dict]:
    """The releases before this one, newest first, from the releases project's
    own record: every published latest.json is a commit there, so the history
    needs no second file to keep in step. Two versions that went out with the
    same notes (a quick re-release) are one entry, the later one.
    """
    log = subprocess.run(
        ["git", "-C", str(RELEASES), "log", "--format=%H %cs", "--", "latest.json"],
        capture_output=True, text=True, encoding="utf-8", check=True,
    ).stdout.split()
    out, seen = [], set()
    for sha, day in zip(log[0::2], log[1::2]):
        shown = subprocess.run(
            ["git", "-C", str(RELEASES), "show", f"{sha}:latest.json"],
            capture_output=True, text=True, encoding="utf-8",
        )
        try:
            data = json.loads(shown.stdout)
        except ValueError:
            continue
        name, notes = data.get("versionName"), data.get("notes", "")
        if not name or name == current or notes in seen:
            continue
        seen.add(notes)
        y, m, d = (int(x) for x in day.split("-"))
        out.append({"version": name, "notes": notes, "date_he": f"{d} {MONTHS[m - 1]} {y}"})
        if len(out) == keep:
            break
    return out


def notes_body(notes: str, version: str) -> str:
    """The notes without their opening «גרסה 2.0.2. ».

    In the app's update card that opening is the only place the version is
    named. On the page every set of notes stands under a line that already
    names it, and the same words twice in a row read as a mistake. Only an
    opening that names this very version is taken off («גרסה 2.0.» for 2.0.0
    as well).
    """
    found = re.match(r"גרסה\s+(\d+(?:\.\d+)*)\.\s+", notes)
    if found and (version == found.group(1) or version.startswith(found.group(1) + ".")):
        return notes[found.end():]
    return notes


# What a release family brought, in three short cards, for a visitor who reads
# no release notes. Keyed by major.minor, so a patch release keeps its family's
# cards and its own small note folds into the rows under them. Every sentence
# is true of the app as released; a family with no entry gets no cards and the
# page leads with the latest notes, as it did before.
HIGHLIGHTS = {
    "2.1": [
        ("שמש עם פנים",
         "השמש במסך הראשי היא דמות קטנה מצמר. היא עולה מאחורי הגבעות ושוקעת מאחוריהן לפי הזריחה והשקיעה האמיתיות במקום שלך. היא נושמת, מביטה סביב ומגיבה כשנוגעים בה, ובלילה היא ישנה."),
        ("הכפתור שלך",
         "«הנחתי» הוא עכשיו גבעה זהובה, או המילה עצמה מצמר. בוחרים בהגדרות ← עיצוב, ורואים שם את שניהם."),
        ("השבוע על חוט",
         "שבעת הימים האחרונים הם כדורי צמר על חוט אחד: זהב כשהונח, כהה כשלא, חרוז עץ לשבת ולחג."),
    ],
    "2.0": [
        ("לחיצה אחת",
         "לוחצים «הנחתי» והיום נרשם מיד, ויש «ביטול» לרבע שעה. כשהאפליקציה היא מסך הבית שלך, וגם בכפתור שבווידג׳ט, היא עדיין שואלת קודם."),
        ("אחרי ההנחה",
         "במסך הראשי מחכים תהילים של היום ופרשת השבוע."),
        ("לרפואה",
         "בתהילים, תחת «לפי עניין»: קריאה מודרכת לרפואת חולה, עם שמו בתוך התפילה. השם נשאר בטלפון בלבד."),
    ],
}


def family(version: str) -> str:
    return ".".join(version.split(".")[:2])


def news_html(rel: dict) -> str:
    """The top of «עדכונים אחרונים»: the family's cards, or the latest notes when it has none."""
    items = HIGHLIGHTS.get(family(rel["version"]))
    if not items:
        return (
            f'<p class="eyebrow reveal">עדכונים אחרונים · גרסה {html.escape(rel["version"])} · {html.escape(rel["date_he"])}</p>\n'
            f'    <p class="lead reveal">{html.escape(notes_body(rel["notes"], rel["version"]))}</p>'
        )
    cards = "\n".join(
        f'      <div class="news-item"><b>{html.escape(title)}</b><p>{html.escape(text)}</p></div>'
        for title, text in items
    )
    return (
        f'<p class="eyebrow reveal">חדש בגרסה {html.escape(family(rel["version"]))}</p>\n'
        f'    <div class="news reveal">\n{cards}\n    </div>'
    )


def updates_html(rel: dict) -> str:
    """The releases, folded: the earlier ones, and first the current one when the family's cards lead."""
    current = rel["version"]
    rows = []
    listed = history(current)
    if family(current) in HIGHLIGHTS:
        listed = [{"version": current, "notes": rel["notes"], "date_he": rel["date_he"]}] + listed
    for rel in listed:
        # One label, not three loose pieces: the summary is a flex row that
        # pushes its children apart, and «גרסה», the number and the date used
        # to be three children, spread across the whole row.
        rows.append(
            f"      <details>\n"
            f"        <summary><span class=\"rel\"><b>גרסה <bdi>{html.escape(rel['version'])}</bdi></b> "
            f"<span class=\"rel-date\">{html.escape(rel['date_he'])}</span></span></summary>\n"
            f"        <div class=\"answer\"><div><p>{html.escape(notes_body(rel['notes'], rel['version']))}</p></div></div>\n"
            f"      </details>"
        )
    return "\n".join(rows).strip()


def shots_html() -> str:
    out = []
    for slug, caption, alt in SHOTS:
        out.append(
            f'      <figure class="shot">\n'
            f'        <img src="/img/{slug}.webp" srcset="/img/{slug}.webp 540w, /img/{slug}@2x.webp 1080w"\n'
            f'             sizes="232px" width="232" height="412" loading="lazy" decoding="async"\n'
            f'             alt="{html.escape(alt, quote=True)}">\n'
            f'        <figcaption>{html.escape(caption)}</figcaption>\n'
            f'      </figure>'
        )
    return "\n".join(out).strip()


def faq_html() -> str:
    out = []
    for question, answer in FAQ:
        # The extra wrapper is what lets the answer unfold: a grid row can be
        # animated from 0fr to 1fr, a height of "auto" cannot.
        out.append(
            f"      <details>\n"
            f"        <summary>{html.escape(question)}</summary>\n"
            f"        <div class=\"answer\"><div><p>{html.escape(answer)}</p></div></div>\n"
            f"      </details>"
        )
    return "\n".join(out).strip()


def faq_jsonld() -> str:
    return json.dumps(
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": q,
                    "acceptedAnswer": {"@type": "Answer", "text": a},
                }
                for q, a in FAQ
            ],
        },
        ensure_ascii=False,
        indent=2,
    )


def testers_html() -> str:
    """The section that asks for help getting into the store."""
    if TESTER_GROUP_URL and TESTER_OPTIN_URL:
        buttons = (
            f'      <div class="row">\n'
            f'        <a class="btn" href="{html.escape(TESTER_GROUP_URL, quote=True)}">1. הצטרפות לקבוצת הבודקים</a>\n'
            f'        <a class="btn-ghost" href="{html.escape(TESTER_OPTIN_URL, quote=True)}">2. אישור ההשתתפות בבדיקה</a>\n'
            f'      </div>\n'
            f'      <p class="testers-note">\n'
            f'        אחרי שני הצעדים האלה מתקינים את האפליקציה מהחנות, ומשאירים אותה מותקנת ארבעה עשר יום.\n'
            f'        מספיק לפתוח אותה מדי פעם. אפשר לפרוש בכל רגע.\n'
            f'      </p>\n'
            f'      <p class="testers-note">\n'
            f'        בצעד 1 מתחברים לחשבון Google ולוחצים «הצטרפות לקבוצה». החשבון נחוץ כי ככה\n'
            f'        גוגל יודעת שהצטרפת. אם בצעד 2 מופיעה הודעה שהבדיקה\n'
            f'        עוד לא זמינה, ההצטרפות לקבוצה כבר נשמרה, ואפשר לנסות שוב בעוד יום.\n'
            f'      </p>'
        )
    else:
        buttons = (
            '      <p class="testers-note">\n'
            '        קישור ההצטרפות ייפתח כאן ברגע שהבדיקה הסגורה תתחיל. בינתיים אפשר פשוט להוריד\n'
            '        את האפליקציה מהכפתור שלמעלה, וזה עוזר לא פחות.\n'
            '      </p>'
        )
    return (
        '  <section class="wrap">\n'
        '    <div class="testers reveal">\n'
        '      <p class="eyebrow">אפשר לעזור</p>\n'
        '      <h2>רוצה שהיא תגיע לחנות?</h2>\n'
        '      <p class="lead" style="margin-bottom: 0">\n'
        '        גוגל דורשת מחשבון מפתח חדש ששנים עשר אנשים יבדקו את האפליקציה ארבעה עשר יום ברצף\n'
        '        לפני שמותר לפרסם אותה לכולם. זה לוקח שתי דקות, וזה הדבר היחיד שמפריד בין האפליקציה\n'
        '        לבין החנות.\n'
        '      </p>\n'
        f'{buttons}\n'
        '    </div>\n'
        '  </section>'
    )


def render(name: str, values: dict) -> str:
    text = (TEMPLATES / name).read_text(encoding="utf-8")
    for key, value in values.items():
        text = text.replace("{{" + key + "}}", str(value))
    left = [line for line in text.splitlines() if "{{" in line]
    if left:
        raise SystemExit("a placeholder was left unfilled:\n" + "\n".join(left[:5]))
    return with_csp(text)


# GitHub Pages can't send headers, so every page carries its Content-Security-Policy
# in a <meta>. Scripts: site.js plus the page's own plain <script> lines, by hash
# (computed here, so editing such a line can't break it). The form posts to the Apps
# Script, which answers through script.googleusercontent.com.
CSP = (
    "default-src 'none'; script-src 'self'{hashes}; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; font-src 'self'; media-src 'self'; manifest-src 'self'; "
    "connect-src 'self' https://hinachti-contact.hinachti-ai.workers.dev; "
    "base-uri 'none'; form-action 'self'; object-src 'none'; upgrade-insecure-requests"
)


def with_csp(text: str) -> str:
    import base64, hashlib, re
    inline = re.findall(r"<script>(.*?)</script>", text, flags=re.S)
    hashes = "".join(
        " 'sha256-%s'" % base64.b64encode(hashlib.sha256(s.encode("utf-8")).digest()).decode()
        for s in dict.fromkeys(inline)
    )
    meta = '<meta http-equiv="Content-Security-Policy" content="%s">' % CSP.format(hashes=hashes)
    if '<meta charset="utf-8">' not in text:
        raise SystemExit("no <meta charset> to put the CSP after")
    return text.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + meta, 1)


def main() -> None:
    # A Windows console defaults to cp1252, which cannot print a Hebrew date.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    rel = release()
    stamp = datetime.now(tz=timezone.utc).strftime("%Y%m%d%H%M")
    apk_name = rel["apk"].name

    # The apk is served from the site as well as from the releases project, so
    # a person who found the page never has to leave it.
    for old in PUBLIC.glob("hinachti-*.apk"):
        if old.name != apk_name:
            old.unlink()
    shutil.copy2(rel["apk"], PUBLIC / apk_name)

    # The same version file, pointed at this site's own copy of the apk. Only
    # the url differs from the releases project's file: that one names the
    # releases project, which carries a personal username, and nothing public
    # here should. The app keeps reading its own file, not this one.
    version_file = json.loads((RELEASES / "latest.json").read_text(encoding="utf-8"))
    version_file["url"] = f"{SITE_URL}/{apk_name}"
    (PUBLIC / "latest.json").write_text(
        json.dumps(version_file, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    values = {
        "SITE": SITE_URL,
        "STAMP": stamp,
        "VERSION": rel["version"],
        "DATE_HE": rel["date_he"],
        "DATE_ISO": rel["date_iso"],
        "SIZE_MB": rel["size_mb"],
        "APK": apk_name,
        "NEWS": news_html(rel),
        "UPDATES": updates_html(rel),
        "SHOTS": shots_html(),
        "FAQ_HTML": faq_html(),
        "FAQ_JSONLD": faq_jsonld(),
        "TESTERS": testers_html(),
    }
    (PUBLIC / "index.html").write_text(render("index.html", values), encoding="utf-8")

    privacy = PUBLIC / "privacy"
    privacy.mkdir(exist_ok=True)
    (privacy / "index.html").write_text(
        render(
            "privacy.html",
            {
                "SITE": SITE_URL,
                "STAMP": stamp,
                "CONTACT": (
                    f'<a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>'
                    if CONTACT_EMAIL
                    else CONTACT_FALLBACK
                ),
            },
        ),
        encoding="utf-8",
    )

    # The guides page and the articles: what people search for when they search
    # for tefillin, each article ending on the app. Same values as the main page, so the
    # download button always names the current file.
    for template, slug in ARTICLES:
        folder = PUBLIC / slug
        folder.mkdir(exist_ok=True)
        (folder / "index.html").write_text(render(template, values), encoding="utf-8")

    (PUBLIC / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}/sitemap.xml\n", encoding="utf-8"
    )
    # The day the pages were built, not the app's release date: the site changes
    # between releases, and a stale date tells Google there is nothing new to read.
    built = datetime.now(timezone.utc).date().isoformat()
    (PUBLIC / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"  <url><loc>{SITE_URL}/</loc><lastmod>{built}</lastmod><priority>1.0</priority></url>\n"
        + "".join(
            f"  <url><loc>{SITE_URL}/{slug}/</loc><lastmod>{built}</lastmod><priority>0.8</priority></url>\n"
            for _, slug in ARTICLES
        )
        + f"  <url><loc>{SITE_URL}/privacy/</loc><lastmod>{built}</lastmod><priority>0.3</priority></url>\n"
        "</urlset>\n",
        encoding="utf-8",
    )

    print(f"built {rel['version']} ({rel['code']}), apk {rel['size_mb']} MB, {rel['date_he']}")


if __name__ == "__main__":
    main()
